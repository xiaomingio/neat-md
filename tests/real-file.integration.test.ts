import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMarkdown } from '../src/markdown';
import { cellEdit, parseTable } from '../src/table';
import { htmlToMarkdown } from '../src/htmlToMarkdown';
import { diffText } from '../src/textDiff';

const fixture = join(import.meta.dirname, 'fixtures/complete.md');

test('renders a complete real Markdown fixture read from disk', async () => {
  const source = await readFile(fixture, 'utf8');
  const md = createMarkdown({ resolveImage: (src) => `file:///workspace/${src}` });
  const html = md.render(source);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<em>italic<\/em>/);
  assert.match(html, /<code>code<\/code>/);
  assert.match(html, /<table data-line=/);
  assert.match(html, /md-task-item/);
  assert.match(html, /footnote-ref/);
  assert.match(html, /katex/);
  assert.match(html, /md-mermaid/);
  assert.match(html, /md-code-lang">typescript/);
  assert.match(html, /Final paragraph after all rich blocks/);
});

test('parses and edits the fixture table, applies diff, and persists a real file round trip', async () => {
  const source = await readFile(fixture, 'utf8');
  const tableStart = source.indexOf('| Name | Value |');
  const tableEnd = source.indexOf('\n\n', tableStart);
  const tableText = source.slice(tableStart, tableEnd);
  const model = parseTable(tableText);
  assert.ok(model);
  assert.deepEqual(model.rows, [['Name', 'Value'], ['alpha', '1'], ['beta', '2']]);
  const change = cellEdit(tableText, 1, 1, '10');
  assert.ok(change);
  const editedTable = tableText.slice(0, change.from) + change.insert + tableText.slice(change.to);
  const editedSource = source.slice(0, tableStart) + editedTable + source.slice(tableEnd);
  const diff = diffText(source, editedSource);
  assert.ok(diff);
  const applied = source.slice(0, diff.from) + diff.insert + source.slice(diff.to);
  const dir = await mkdtemp(join(tmpdir(), 'neat-md-fixture-'));
  const output = join(dir, 'round-trip.md');
  await writeFile(output, applied, 'utf8');
  assert.equal(await readFile(output, 'utf8'), editedSource);
  assert.match(await readFile(output, 'utf8'), /\| alpha \| 10 \|/);
});

test('converts rich HTML paste and confirms real fixture/build assets exist', async () => {
  const pasted = htmlToMarkdown('<h2>Added</h2><p><strong>bold</strong> and <a href="https://example.com">link</a></p><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>');
  assert.match(pasted, /## Added/);
  assert.match(pasted, /\*\*bold\*\*/);
  assert.match(pasted, /\[link\]\(https:\/\/example\.com\)/);
  assert.match(pasted, /\| A +\| B/);
  for (const rel of [
    'build/vscode/package.json', 'build/vscode/dist/extension.js', 'build/vscode/dist/webview.js',
    'build/vscode/dist/mermaid.min.js', 'build/vscode/dist/katex/katex.min.css',
    'build/orca/orca-plugin.json', 'build/orca/dist/index.html', 'build/orca/dist/webview.js',
    'build/orca/dist/mermaid.min.js', 'build/orca/dist/katex/katex.min.css',
  ]) assert.ok((await stat(join(import.meta.dirname, '..', rel))).size > 0, rel);
});
