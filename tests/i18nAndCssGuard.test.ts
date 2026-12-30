import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const webviewDir = join(root, 'src/webview');

function parseZhDictionary(source: string): { map: Map<string, string>; duplicates: string[] } {
  const match = source.match(/const zh\s*(?::\s*Record<string,\s*string>)?\s*=\s*\{([\s\S]*?)\n\}\s*(?:as const\s*)?(?:satisfies Record<string,\s*string>)?;/);
  assert.ok(match, 'Could not locate zh dictionary in src/webview/i18n.ts');
  const map = new Map<string, string>();
  const duplicates: string[] = [];
  const entryRe = /^\s*(?:'((?:\\'|[^'])*)'|([A-Za-z_][A-Za-z0-9_]*))\s*:\s*'((?:\\'|[^'])*)'/gm;
  for (const entry of match[1].matchAll(entryRe)) {
    const key = (entry[1] ?? entry[2]).replace(/\\'/g, "'");
    const value = entry[3].replace(/\\'/g, "'");
    if (map.has(key)) {
      duplicates.push(key);
    }
    map.set(key, value);
  }
  return { map, duplicates };
}

function unquoteStringLiteral(raw: string): string {
  return raw.slice(1, -1).replace(/\\(['"])/g, '$1');
}

function extractIndirectKeysFromControls(source: string): string[] {
  const keys: string[] = [];

  const modeInfoBlock = source.match(/export const MODE_INFO[\s\S]*?=\s*\[([\s\S]*?)\n\];/);
  assert.ok(modeInfoBlock, 'Could not locate MODE_INFO in src/webview/controls.ts');
  for (const match of modeInfoBlock[1].matchAll(/\b(?:label|title)\s*:\s*('(?:\\'|[^'])*'|"(?:\\"|[^"])*")/g)) {
    keys.push(unquoteStringLiteral(match[1]));
  }

  const relativeHint = source.match(/const RELATIVE_HINT(?:\s*:\s*TranslationKey)?\s*=\s*('(?:\\'|[^'])*'|"(?:\\"|[^"])*")\s*;/);
  assert.ok(relativeHint, 'Could not locate RELATIVE_HINT literal in src/webview/controls.ts');
  keys.push(unquoteStringLiteral(relativeHint[1]));

  return keys;
}

function extractPlaceholders(text: string): string[] {
  const tokens = text.match(/\$\{[^}]+\}|\{\{[^}]+\}\}|\$/g) ?? [];
  return tokens.sort();
}

function extractCssClasses(css: string): Set<string> {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const classes = new Set<string>();
  const blockRe = /([^{};]+)\{/g;
  for (const match of stripped.matchAll(blockRe)) {
    const selector = match[1].trim();
    if (!selector || selector.startsWith('@') || /^(?:\d+%|from|to)$/.test(selector)) continue;
    for (const clsMatch of selector.matchAll(/\.([a-zA-Z_-][a-zA-Z0-9_-]*)/g)) {
      classes.add(clsMatch[1]);
    }
  }
  return classes;
}

const ALLOWED_CLASS_PREFIXES = [
  'neat-',
  'md-',
  'cm-',
  'katex',
  'hljs',
  'vscode-',
];

const ALLOWED_EXACT_CLASSES = new Set([
  // Existing app shell layout classes
  'pane',
  'panes',
  'preview-body',
  'preview-pane',
  'source-pane',
  // Generic UI state classes
  'active',
  'expanded',
  'is-visible',
  // Host theme classes
  'dark',
  'light',
  // CodeMirror / lezer syntax token classes
  'tok-code',
  'tok-heading',
  'tok-link',
  'tok-mark',
  'tok-quote',
  // markdown-it & Mermaid generated classes
  'footnotes',
  'footnote-ref',
  'edgeLabel',
]);

test('all webview and orca t() keys (direct and indirect) have non-empty Simplified Chinese translations with matching placeholders', () => {
  const i18nSource = readFileSync(join(webviewDir, 'i18n.ts'), 'utf8');
  assert.match(i18nSource, /export type TranslationKey\s*=\s*keyof typeof zh\s*;/, 'i18n.ts must export TranslationKey = keyof typeof zh');
  assert.match(i18nSource, /export const t\s*=\s*\(\s*text\s*:\s*TranslationKey\s*\)/, 't() must constrain its key parameter to TranslationKey');

  const { map: zh, duplicates } = parseZhDictionary(i18nSource);
  assert.ok(zh.size > 0, 'zh dictionary should not be empty');
  assert.deepEqual(duplicates, [], `Duplicate keys in zh dictionary:\n${duplicates.join('\n')}`);

  const missing: string[] = [];
  const placeholderMismatches: string[] = [];
  const unexpectedDynamicCalls: string[] = [];

  const allowedDynamicCalls = new Set([
    'src/webview/controls.ts: t(info.label)',
    'src/webview/controls.ts: t(info.title)',
    'src/webview/controls.ts: t(RELATIVE_HINT)',
  ]);

  const dirs = [
    { dir: webviewDir, prefix: 'src/webview', skip: new Set(['i18n.ts']) },
    { dir: join(root, 'src/orca'), prefix: 'src/orca', skip: new Set<string>() },
  ];

  const literalCallRe = /\bt\(\s*('(?:\\'|[^'])*'|"(?:\\"|[^"])*")\s*\)/g;
  const anyCallRe = /\bt\(\s*('(?:\\'|[^'])*'|"(?:\\"|[^"])*"|[^)]+?)\s*\)/g;

  for (const { dir, prefix, skip } of dirs) {
    const files = readdirSync(dir).filter((file) => file.endsWith('.ts') && !skip.has(file));
    for (const file of files) {
      const source = readFileSync(join(dir, file), 'utf8');
      const rel = `${prefix}/${file}`;

      for (const match of source.matchAll(literalCallRe)) {
        const key = unquoteStringLiteral(match[1]);
        const translated = zh.get(key);
        if (translated === undefined || translated.trim().length === 0) {
          missing.push(`${rel}: ${JSON.stringify(key)}`);
        }
      }

      for (const match of source.matchAll(anyCallRe)) {
        const arg = match[1].trim();
        if (
          (arg.startsWith("'") && arg.endsWith("'")) ||
          (arg.startsWith('"') && arg.endsWith('"'))
        ) {
          continue;
        }
        const signature = `${rel}: t(${arg})`;
        if (!allowedDynamicCalls.has(signature)) {
          unexpectedDynamicCalls.push(signature);
        }
      }
    }
  }

  const controlsSource = readFileSync(join(webviewDir, 'controls.ts'), 'utf8');
  for (const key of extractIndirectKeysFromControls(controlsSource)) {
    const translated = zh.get(key);
    if (translated === undefined || translated.trim().length === 0) {
      missing.push(`src/webview/controls.ts (indirect): ${JSON.stringify(key)}`);
    }
  }

  for (const [key, value] of zh.entries()) {
    const keyPlaceholders = extractPlaceholders(key);
    const valuePlaceholders = extractPlaceholders(value);
    assert.ok(value.trim().length > 0, `Empty Chinese translation for key ${JSON.stringify(key)}`);
    if (JSON.stringify(keyPlaceholders) !== JSON.stringify(valuePlaceholders)) {
      placeholderMismatches.push(
        `${JSON.stringify(key)}: expected ${JSON.stringify(keyPlaceholders)}, got ${JSON.stringify(valuePlaceholders)}`,
      );
    }
  }

  assert.deepEqual(
    unexpectedDynamicCalls,
    [],
    `Unexpected non-literal t() calls (type as TranslationKey and cover them in this guard):\n${unexpectedDynamicCalls.join('\n')}`,
  );
  assert.deepEqual(missing, [], `Missing Chinese translations:\n${missing.join('\n')}`);
  assert.deepEqual(placeholderMismatches, [], `Placeholder mismatches:\n${placeholderMismatches.join('\n')}`);
});

test('CSS classes follow the neat- prefix or explicit allowlist', () => {
  const cssFiles = [
    join(webviewDir, 'style.css'),
    join(root, 'src/orca/orca-theme.css'),
  ];
  const violations: string[] = [];

  for (const file of cssFiles) {
    const css = readFileSync(file, 'utf8');
    for (const cls of extractCssClasses(css)) {
      const hasAllowedPrefix = ALLOWED_CLASS_PREFIXES.some((prefix) => cls.startsWith(prefix));
      if (!hasAllowedPrefix && !ALLOWED_EXACT_CLASSES.has(cls)) {
        violations.push(`${file.slice(root.length + 1)}: .${cls}`);
      }
    }
  }

  assert.deepEqual(
    violations.sort(),
    [],
    `New CSS classes must start with "neat-" (or be added to the explicit allowlist):\n${violations.join('\n')}`,
  );
});
