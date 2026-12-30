import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMarkdown, highlightCode, linkDestination, renderMath, renderToc, slugify } from '../src/markdown';
import { applyTableOp, cellEdit, parseTable, serializeTable, splitRow } from '../src/table';
import { attachmentFolder, attachmentLink, safeFileName, withSuffix } from '../src/attachments';
import { htmlToMarkdown } from '../src/htmlToMarkdown';
import { DEFAULT_CONFIG, isLocale, isViewMode, sanitizeConfig } from '../src/protocol';

test('markdown handles mixed inline formatting inside links', () => {
  const md = createMarkdown();
  const html = md.render('[**bold *italic* ~~deleted~~ `code`**](https://example.test/a_(b)?x=1&y=2)');
  assert.match(html, /<a href="https:\/\/example\.test\/a_\(b\)\?x=1&amp;y=2"><strong>bold <em>italic<\/em> <s>deleted<\/s> <code>code<\/code><\/strong><\/a>/);
});

test('markdown edge syntax and source line metadata', () => {
  const md = createMarkdown({ tocMaxDepth: 2 });
  const html = md.render('# Same\n\n# Same\n\n### Deep\n\n- [X] done\n- [x] also done\n- [ ] open\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n[^n]: note\n\nReference[^n].\n');
  assert.match(html, /id="same"/);
  assert.match(html, /id="same-1"/);
  assert.match(html, /<input type="checkbox" class="md-task" disabled checked>/g);
  assert.match(html, /class="md-task-item"/);
  assert.match(html, /<table data-line="10">/);
  assert.match(html, /class="footnote-ref"/);
  assert.match(html, /note/);
  assert.doesNotMatch(html, /Deep<\/a>/);
});

test('math and fenced code handle inline, one-line, invalid and unknown languages', () => {
  const md = createMarkdown();
  assert.match(md.render('Inline $x+y$ and \\$escaped$ plus $ trailing'), /class="katex"/);
  assert.match(md.render('$$x^2$$'), /class="katex-display"/);
  assert.match(md.render('```latex\nx^2\n```'), /class="katex-display"/);
  assert.match(md.render('```unknown\n<script>alert(1)<\/script>\n```'), /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(md.render('```js\nconst a = 1\n```'), /hljs-keyword/);
  assert.match(renderMath('\\frac{', false), /md-error/);
  assert.match(highlightCode('<b>', 'no-such-language'), /&lt;b&gt;/);
});

test('renderer preserves explicit HTML for the sanitizer boundary and escapes unsafe generated text', () => {
  const md = createMarkdown({ resolveImage: (src) => src });
  assert.match(md.render('<span onclick="evil()">raw</span>'), /onclick="evil\(\)"/);
  assert.match(md.render('![x](javascript:alert(1))'), /!\[x\]\(javascript:alert\(1\)\)/);
  assert.match(md.render('```\n<script>&\n```'), /&lt;script&gt;&amp;/);
  assert.equal(linkDestination('a <b> c'), '<a %3Cb%3E c>');
  assert.equal(slugify('<em>A & B</em>'), 'a--b');
});

test('table parser and edits reject malformed or out of range input', () => {
  assert.equal(parseTable(''), null);
  assert.equal(parseTable('| a |\n| x |'), null);
  assert.deepEqual(splitRow('  a | b\\|c | d\\\\| e  ').map((c) => c.text), ['a', 'b\\|c', 'd\\\\', 'e']);
  const text = '| a | b |\n| --- | --- |\n| 1 | 2 |';
  assert.equal(cellEdit(text, 99, 0, 'x'), null);
  assert.equal(cellEdit(text, 1, 99, ''), null);
  assert.equal(cellEdit(text, 1, 2, 'x')?.insert, '| 1 | 2 | x |');
  const model = parseTable(text)!;
  for (const op of [
    { kind: 'insertRow', at: -1 }, { kind: 'deleteRow', at: 99 }, { kind: 'moveRow', from: 0, to: 1 },
    { kind: 'insertCol', at: 99 }, { kind: 'deleteCol', at: -1 }, { kind: 'moveCol', from: -1, to: 0 },
  ] as const) assert.equal(applyTableOp(model, op), model);
  assert.equal(serializeTable({ rows: [['']], aligns: [null] }), '|     |\n| --- |');
});

test('attachments handle truncation, empty names, absolute relative paths and suffixes', () => {
  assert.equal(safeFileName('...'), 'file');
  assert.equal(safeFileName('a'.repeat(130) + '.txt').length, 120);
  assert.equal(safeFileName('a'.repeat(130) + '.verylongextension'), 'a'.repeat(120));
  assert.equal(withSuffix('.env', 3), '.env-3');
  assert.equal(withSuffix('README', 2), 'README-2');
  const abs = attachmentFolder('/tmp/assets', 'doc.md');
  assert.equal(attachmentLink(abs, 'x.png', '/tmp'), 'assets/x.png');
  assert.equal(attachmentLink(abs, 'x.png'), '/tmp/assets/x.png');
  assert.deepEqual(attachmentFolder('a\\b', 'x.md').segments, ['a', 'b']);
});

test('HTML conversion covers code fences, ordered lists, toc, footnotes and fragments', () => {
  const html = '<!--StartFragment--><ol start="3"><li>first</li><li>second</li></ol>'
    + '<pre class="language-js"><code>````\ntext\n````</code></pre>'
    + '<div class="md-toc"><ul><li>x</li></ul></div><!--EndFragment-->';
  const md = htmlToMarkdown(html);
  assert.match(md, /3\. first\n4\. second/);
  assert.match(md, /`````js\n````\ntext\n````\n`````/);
  assert.match(md, /\[toc\]/);
  assert.doesNotMatch(md, /StartFragment|EndFragment|backref/);
});

test('HTML conversion handles unlabeled pre blocks and language class fallbacks', () => {
  assert.match(htmlToMarkdown('<pre>plain\ntext</pre>'), /```\nplain\ntext\n```/);
  assert.match(htmlToMarkdown('<pre><code class="highlight-source-python">print(1)</code></pre>'), /```python\nprint\(1\)\n```/);
  assert.match(htmlToMarkdown('<pre><span class="md-code-lang">ts</span>const x = 1</pre>'), /```ts\nconst x = 1\n```/);
  assert.equal(htmlToMarkdown('<div class="md-container md-container-note"><p class="md-container-title">Note</p><p>body</p></div>'), ':::note\nbody\n:::');
});

test('renderToc filters depth and escapes labels', () => {
  assert.equal(renderToc([{ level: 1, text: '<x>', slug: 'x&y' }, { level: 3, text: 'deep', slug: 'deep' }], 2), '<nav class="md-toc"><ul><li class="md-toc-l1"><a href="#x&amp;y">&lt;x&gt;</a></li></ul></nav>');
});

test('markdown defensive parser branches and image resolution', () => {
  const seen: string[] = [];
  const md = createMarkdown({ resolveImage: (src) => { seen.push(src); return `resolved:${src}`; } });
  assert.match(md.render('![x](pic.png)'), /src="resolved:pic.png"/);
  assert.match(md.render('![x]()'), /alt="x"/);
  assert.doesNotMatch(md.render('$'), /katex/);
  assert.doesNotMatch(md.render('$ x$'), /katex/);
  assert.doesNotMatch(md.render('$x $'), /katex/);
  assert.match(md.render(':::tip\nbody\n'), /md-container-tip/);
  assert.match(md.render(':::unknown\nbody\n:::'), /:::unknown/);
  assert.match(md.render('- [maybe] text\n- [x]ok'), /\[maybe\]/);
  assert.match(md.render('    $x$\n\n$x\\$y$'), /x\\\$y/);
  assert.match(md.render('- [x]\n- [ ]\n- [x] valid'), /valid/);
  assert.deepEqual(seen, ['pic.png']);
});

test('protocol validators and config coercion cover invalid and valid values', () => {
  assert.equal(isViewMode('live'), true);
  assert.equal(isViewMode('bogus'), false);
  assert.equal(isViewMode(1), false);
  assert.equal(isLocale('en'), true);
  assert.equal(isLocale('zh-CN'), true);
  assert.equal(isLocale('fr'), false);
  assert.deepEqual(sanitizeConfig({ lineHeight: 2, maxWidth: 12.7, embedImages: true, mermaidTheme: 'dark', blockEdit: 'click', attachmentFolder: ' custom ' }), { ...DEFAULT_CONFIG, lineHeight: 2, maxWidth: 13, embedImages: true, mermaidTheme: 'dark', blockEdit: 'click', attachmentFolder: 'custom' });
});
