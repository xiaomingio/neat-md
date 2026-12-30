import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_THRESHOLDS = Object.freeze({
  lines: 90,
  branches: 85,
});

const ANSI_ESCAPE_RE = /\x1b\[[0-9;]*m/g;
const REPORTER_PREFIX_RE = /^(?:[ℹ#] ?)/;
const REPORT_START_RE = /^start of coverage report$/i;
const REPORT_END_RE = /^end of coverage report$/i;
const SEPARATOR_RE = /^-+$/;

function stripAnsi(text) {
  return text.replace(ANSI_ESCAPE_RE, '');
}

function parsePercent(raw) {
  const value = Number.parseFloat(raw.trim());
  return Number.isFinite(value) ? value : null;
}

/**
 * Parse Node.js `--experimental-test-coverage` table output into a structured summary.
 * Returns `null` when no valid `all files` summary row is found.
 */
export function parseCoverageSummary(output) {
  if (typeof output !== 'string' || output.length === 0) {
    return null;
  }

  const lines = stripAnsi(output).split(/\r?\n/);
  const hasMarkers = lines.some((line) => REPORT_START_RE.test(line.replace(REPORTER_PREFIX_RE, '').trim()));
  let inReport = !hasMarkers;

  /** @type {Array<{ indent: number, name: string }>} */
  const dirStack = [];
  /** @type {Array<{ file: string, lines: number, branches: number, funcs: number }>} */
  const files = [];
  let totals = null;

  for (const rawLine of lines) {
    const withoutPrefix = rawLine.replace(REPORTER_PREFIX_RE, '');
    const trimmed = withoutPrefix.trim();

    if (REPORT_START_RE.test(trimmed)) {
      inReport = true;
      dirStack.length = 0;
      files.length = 0;
      totals = null;
      continue;
    }

    if (REPORT_END_RE.test(trimmed)) {
      inReport = false;
      continue;
    }

    if (!inReport || !trimmed || SEPARATOR_RE.test(trimmed)) {
      continue;
    }

    if (!withoutPrefix.includes('|')) {
      continue;
    }

    const columns = withoutPrefix.split('|');
    if (columns.length < 4) {
      continue;
    }

    const rawLabel = columns[0];
    const label = rawLabel.trim();
    if (!label || /^file$/i.test(label)) {
      continue;
    }

    const linePct = parsePercent(columns[1]);
    const branchPct = parsePercent(columns[2]);
    const funcPct = parsePercent(columns[3]);

    // Directory header rows in Node's coverage table leave numeric columns blank.
    if (linePct === null && branchPct === null && funcPct === null) {
      const indent = rawLabel.length - rawLabel.trimStart().length;
      while (dirStack.length > 0 && dirStack[dirStack.length - 1].indent >= indent) {
        dirStack.pop();
      }
      dirStack.push({ indent, name: label.replace(/\/+$/, '') });
      continue;
    }

    if (linePct === null || branchPct === null || funcPct === null) {
      continue;
    }

    if (/^all files$/i.test(label)) {
      totals = {
        lines: linePct,
        branches: branchPct,
        funcs: funcPct,
      };
      continue;
    }

    const indent = rawLabel.length - rawLabel.trimStart().length;
    while (dirStack.length > 0 && dirStack[dirStack.length - 1].indent >= indent) {
      dirStack.pop();
    }
    const prefix = dirStack.map((entry) => entry.name).join('/');
    const file = prefix ? `${prefix}/${label}` : label;
    files.push({
      file,
      lines: linePct,
      branches: branchPct,
      funcs: funcPct,
    });
  }

  if (!totals) {
    return null;
  }

  return {
    lines: totals.lines,
    branches: totals.branches,
    funcs: totals.funcs,
    files,
  };
}

/**
 * Evaluate a parsed coverage summary against minimum percentage thresholds.
 */
export function evaluateCoverageGate(summary, thresholds = DEFAULT_THRESHOLDS) {
  const required = {
    lines: thresholds?.lines ?? DEFAULT_THRESHOLDS.lines,
    branches: thresholds?.branches ?? DEFAULT_THRESHOLDS.branches,
  };

  if (
    !summary ||
    typeof summary.lines !== 'number' ||
    !Number.isFinite(summary.lines) ||
    typeof summary.branches !== 'number' ||
    !Number.isFinite(summary.branches)
  ) {
    return {
      passed: false,
      failures: ['Missing or invalid coverage summary.'],
      summary: summary ?? null,
      thresholds: required,
    };
  }

  const failures = [];
  if (summary.lines < required.lines) {
    failures.push(`line coverage ${summary.lines.toFixed(2)}% is below required ${required.lines}%`);
  }
  if (summary.branches < required.branches) {
    failures.push(`branch coverage ${summary.branches.toFixed(2)}% is below required ${required.branches}%`);
  }

  return {
    passed: failures.length === 0,
    failures,
    summary,
    thresholds: required,
  };
}

function runCli() {
  const scriptPath = fileURLToPath(import.meta.url);
  const rootDir = path.resolve(path.dirname(scriptPath), '..');
  const testsDir = path.join(rootDir, 'tests');
  const testFiles = readdirSync(testsDir)
    .filter((entry) => entry.endsWith('.test.ts'))
    .sort()
    .map((entry) => path.join('tests', entry));

  if (testFiles.length === 0) {
    console.error('Coverage gate failed: no tests/*.test.ts files found.');
    process.exit(1);
  }

  const result = spawnSync(
    process.execPath,
    ['--experimental-test-coverage', '--import', 'tsx', '--test', ...testFiles],
    {
      cwd: rootDir,
      encoding: 'utf8',
      maxBuffer: 20 * 1024 * 1024,
    },
  );

  if (result.stdout) {
    process.stdout.write(result.stdout);
  }
  if (result.stderr) {
    process.stderr.write(result.stderr);
  }

  if (result.error) {
    console.error(`Coverage gate failed to run tests: ${result.error.message}`);
    process.exit(1);
  }

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }

  const summary = parseCoverageSummary(`${result.stdout ?? ''}\n${result.stderr ?? ''}`);
  const evaluation = evaluateCoverageGate(summary, DEFAULT_THRESHOLDS);

  if (!evaluation.passed) {
    for (const failure of evaluation.failures) {
      console.error(`Coverage gate failed: ${failure}`);
    }
    process.exit(1);
  }

  console.log(
    `Coverage gate passed: lines ${summary.lines.toFixed(2)}% (>= ${DEFAULT_THRESHOLDS.lines}%), branches ${summary.branches.toFixed(2)}% (>= ${DEFAULT_THRESHOLDS.branches}%).`,
  );
}

const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  runCli();
}
