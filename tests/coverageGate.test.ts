import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_THRESHOLDS,
  evaluateCoverageGate,
  parseCoverageSummary,
} from '../scripts/coverage-gate.mjs';

const SAMPLE_REPORT = `
✔ sample passing test (1.23ms)
ℹ tests 1
ℹ pass 1
ℹ fail 0
ℹ start of coverage report
ℹ ----------------------------------------------------------------------
ℹ file               | line % | branch % | funcs % | uncovered lines
ℹ ----------------------------------------------------------------------
ℹ src                |        |          |         |
ℹ  attachments.ts    | 100.00 |    88.24 |   94.12 |
ℹ  htmlToMarkdown.ts |  92.91 |    86.36 |   87.50 | 60-61 113-119
ℹ  table.ts          |  98.92 |    94.70 |   93.18 | 126 149
ℹ ----------------------------------------------------------------------
ℹ all files          |  97.55 |    90.44 |   92.86 |
ℹ ----------------------------------------------------------------------
ℹ end of coverage report
`;

test('parseCoverageSummary parses Node coverage table totals and nested file rows', () => {
  const summary = parseCoverageSummary(SAMPLE_REPORT);
  assert.ok(summary);
  assert.equal(summary.lines, 97.55);
  assert.equal(summary.branches, 90.44);
  assert.equal(summary.funcs, 92.86);
  assert.deepEqual(summary.files, [
    { file: 'src/attachments.ts', lines: 100, branches: 88.24, funcs: 94.12 },
    { file: 'src/htmlToMarkdown.ts', lines: 92.91, branches: 86.36, funcs: 87.5 },
    { file: 'src/table.ts', lines: 98.92, branches: 94.7, funcs: 93.18 },
  ]);
});

test('parseCoverageSummary ignores non-report rows, ANSI codes, and handles TAP prefix', () => {
  const tapReport = [
    '# ignored | 10.00 | 10.00 | 10.00 |',
    '# start of coverage report',
    '\x1b[32m# file       | line % | branch % | funcs % | uncovered lines\x1b[0m',
    '# ----------------------------------------------------------------',
    '# partial.ts |  90.00 |    85.00 |         |',
    '# \x1b[36msrc\x1b[0m        |        |          |         |',
    '#  nested    |        |          |         |',
    '#   core.ts  |  95.00 |    88.00 |  100.00 |',
    '# other.ts   |  91.00 |    86.00 |   90.00 |',
    '# all files  |  93.00 |    87.00 |   95.00 |',
    '# end of coverage report',
    '# trailing | 1.00 | 1.00 | 1.00 |',
  ].join('\n');

  const summary = parseCoverageSummary(tapReport);
  assert.ok(summary);
  assert.equal(summary.lines, 93);
  assert.equal(summary.branches, 87);
  assert.equal(summary.funcs, 95);
  assert.deepEqual(summary.files, [
    { file: 'src/nested/core.ts', lines: 95, branches: 88, funcs: 100 },
    { file: 'other.ts', lines: 91, branches: 86, funcs: 90 },
  ]);
});

test('parseCoverageSummary supports markerless tables and returns null for missing totals', () => {
  const markerless = [
    'file      | line % | branch % | funcs % | uncovered lines',
    'all files |  90.50 |    85.25 |   88.00 |',
  ].join('\n');

  const parsed = parseCoverageSummary(markerless);
  assert.ok(parsed);
  assert.equal(parsed.lines, 90.5);
  assert.equal(parsed.branches, 85.25);
  assert.equal(parsed.funcs, 88);

  assert.equal(parseCoverageSummary(''), null);
  assert.equal(parseCoverageSummary('no coverage table here'), null);
  assert.equal(
    parseCoverageSummary('ℹ start of coverage report\nℹ src | | | |\nℹ end of coverage report'),
    null,
  );
  assert.equal(parseCoverageSummary('all files | 90.00 | n/a | 80.00 |'), null);
});

test('evaluateCoverageGate enforces default thresholds with inclusive boundary', () => {
  assert.deepEqual(DEFAULT_THRESHOLDS, { lines: 90, branches: 85 });

  const exactPass = evaluateCoverageGate({ lines: 90, branches: 85, funcs: 80, files: [] });
  assert.equal(exactPass.passed, true);
  assert.deepEqual(exactPass.failures, []);

  const lineFail = evaluateCoverageGate({ lines: 89.99, branches: 85, funcs: 80, files: [] });
  assert.equal(lineFail.passed, false);
  assert.equal(lineFail.failures.length, 1);
  assert.match(lineFail.failures[0], /line coverage 89\.99% is below required 90%/);

  const branchFail = evaluateCoverageGate({ lines: 95, branches: 84.5, funcs: 80, files: [] });
  assert.equal(branchFail.passed, false);
  assert.equal(branchFail.failures.length, 1);
  assert.match(branchFail.failures[0], /branch coverage 84\.50% is below required 85%/);

  const bothFail = evaluateCoverageGate(
    { lines: 80, branches: 70, funcs: 60, files: [] },
    { lines: 92, branches: 88 },
  );
  assert.equal(bothFail.passed, false);
  assert.equal(bothFail.failures.length, 2);
  assert.match(bothFail.failures[0], /92%/);
  assert.match(bothFail.failures[1], /88%/);

  const invalidSummary = evaluateCoverageGate(null);
  assert.equal(invalidSummary.passed, false);
  assert.deepEqual(invalidSummary.failures, ['Missing or invalid coverage summary.']);
});
