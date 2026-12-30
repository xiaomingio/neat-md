import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const webviewDir = join(root, 'src/webview');

function parseZhDictionary(source: string): Map<string, string> {
  const match = source.match(/const zh: Record<string, string> = \{([\s\S]*?)\n\};/);
  assert.ok(match, 'Could not locate zh dictionary in src/webview/i18n.ts');
  const map = new Map<string, string>();
  const entryRe = /^\s*(?:'((?:\\'|[^'])*)'|([A-Za-z_][A-Za-z0-9_]*))\s*:\s*'((?:\\'|[^'])*)'/gm;
  for (const entry of match[1].matchAll(entryRe)) {
    const key = (entry[1] ?? entry[2]).replace(/\\'/g, "'");
    const value = entry[3].replace(/\\'/g, "'");
    map.set(key, value);
  }
  return map;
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

test('all webview t() literal keys have non-empty Simplified Chinese translations with matching placeholders', () => {
  const i18nSource = readFileSync(join(webviewDir, 'i18n.ts'), 'utf8');
  const zh = parseZhDictionary(i18nSource);
  assert.ok(zh.size > 0, 'zh dictionary should not be empty');

  const missing: string[] = [];
  const placeholderMismatches: string[] = [];
  const files = readdirSync(webviewDir).filter((file) => file.endsWith('.ts') && file !== 'i18n.ts');
  const callRe = /\bt\(\s*('(?:\\'|[^'])*'|"(?:\\"|[^"])*")\s*\)/g;

  for (const file of files) {
    const source = readFileSync(join(webviewDir, file), 'utf8');
    for (const match of source.matchAll(callRe)) {
      const raw = match[1];
      const key = raw.slice(1, -1).replace(/\\(['"])/g, '$1');
      const translated = zh.get(key);
      if (translated === undefined || translated.trim().length === 0) {
        missing.push(`${file}: ${JSON.stringify(key)}`);
      }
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
