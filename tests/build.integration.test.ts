import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const rootPackage = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as Record<string, unknown>;

test('VS Code build manifest inherits root metadata and has required bundles', () => {
  const manifest = JSON.parse(readFileSync(join(root, 'build/vscode/package.json'), 'utf8')) as Record<string, unknown>;
  for (const key of ['name', 'version', 'description', 'license', 'homepage', 'repository', 'bugs']) assert.deepEqual(manifest[key], rootPackage[key], key);
  for (const rel of ['dist/extension.js', 'dist/webview.js', 'dist/webview.css', 'dist/mermaid.min.js', 'dist/katex/katex.min.css', 'dist/katex/fonts/KaTeX_Main-Regular.woff2', 'LICENSE']) {
    const path = join(root, 'build/vscode', rel);
    assert.ok(existsSync(path), `missing VS Code artifact ${rel}`);
    assert.ok(statSync(path).size > 0, `empty VS Code artifact ${rel}`);
  }
});

test('Orca build manifest and HTML are complete and aligned with root metadata', () => {
  const manifest = JSON.parse(readFileSync(join(root, 'build/orca/orca-plugin.json'), 'utf8')) as Record<string, unknown>;
  assert.equal(manifest.version, rootPackage.version);
  assert.equal(manifest.description, rootPackage.description);
  assert.equal(manifest.license, rootPackage.license);
  assert.equal(manifest.repository, (rootPackage.repository as { url: string }).url);
  const html = readFileSync(join(root, 'build/orca/dist/index.html'), 'utf8');
  assert.match(html, /href="\.\/katex\/katex\.min\.css"/);
  assert.match(html, /data-mermaid="\.\/mermaid\.min\.js"/);
  for (const rel of ['dist/index.html', 'dist/webview.js', 'dist/style.css', 'dist/mermaid.min.js', 'dist/katex/katex.min.css', 'dist/katex/fonts/KaTeX_Main-Regular.woff2']) {
    const path = join(root, 'build/orca', rel);
    assert.ok(existsSync(path), `missing Orca artifact ${rel}`);
    assert.ok(statSync(path).size > 0, `empty Orca artifact ${rel}`);
  }
});
