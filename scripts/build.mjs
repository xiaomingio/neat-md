import * as esbuild from 'esbuild';
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const vscodeOut = join(root, 'build', 'vscode');
const vscodeDist = join(vscodeOut, 'dist');
const orcaOut = join(root, 'build', 'orca');
const orcaDist = join(orcaOut, 'dist');
const watch = process.argv.includes('--watch');

const targetArg = process.argv.find((arg) => arg.startsWith('--target='));
const target = targetArg ? targetArg.slice('--target='.length) : 'all';
if (target !== 'all' && target !== 'vscode' && target !== 'orca') {
  console.error(`Unknown build target: ${target}. Expected vscode, orca, or all.`);
  process.exit(1);
}

const buildVscode = target === 'all' || target === 'vscode';
const buildOrca = target === 'all' || target === 'orca';

const rootPkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const common = { bundle: true, sourcemap: watch, minify: !watch, logLevel: 'info', legalComments: 'none' };

const extension = {
  ...common,
  entryPoints: [join(root, 'src/extension.ts')],
  outfile: join(vscodeDist, 'extension.js'),
  external: ['vscode'],
  format: 'cjs',
  platform: 'node',
  target: 'node20',
};

const webview = {
  ...common,
  entryPoints: [join(root, 'src/webview/main.ts')],
  outfile: join(vscodeDist, 'webview.js'),
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  // KaTeX fonts are served from build/vscode/dist/katex; the CSS only refers to them.
  loader: { '.woff2': 'empty', '.woff': 'empty', '.ttf': 'empty' },
};

const orcaCssRenamePlugin = {
  name: 'orca-css-rename',
  setup(build) {
    build.onEnd((result) => {
      if (result.errors.length > 0) return;
      const emitted = join(orcaDist, 'webview.css');
      const cssTarget = join(orcaDist, 'style.css');
      if (existsSync(emitted)) {
        renameSync(emitted, cssTarget);
      }
      const emittedMap = join(orcaDist, 'webview.css.map');
      const cssMapTarget = join(orcaDist, 'style.css.map');
      if (existsSync(emittedMap)) {
        renameSync(emittedMap, cssMapTarget);
      }
    });
  },
};

const orcaWebview = {
  ...common,
  entryPoints: [join(root, 'src/orca/orcaEntry.ts')],
  outfile: join(orcaDist, 'webview.js'),
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  // KaTeX fonts are served from build/orca/dist/katex; the CSS only refers to them.
  loader: { '.woff2': 'empty', '.woff': 'empty', '.ttf': 'empty' },
  plugins: [orcaCssRenamePlugin],
};

function copyAssets(outDir, distDir) {
  if (!watch) rmSync(outDir, { recursive: true, force: true });
  mkdirSync(join(distDir, 'katex'), { recursive: true });
  cpSync(join(root, 'node_modules/katex/dist/katex.min.css'), join(distDir, 'katex/katex.min.css'));
  // Every supported browser loads woff2, so the woff/ttf fallbacks are not shipped.
  cpSync(join(root, 'node_modules/katex/dist/fonts'), join(distDir, 'katex/fonts'), {
    recursive: true,
    filter: (src) => !/\.(woff|ttf)$/.test(src),
  });
  // Mermaid is large, so it is loaded on demand the first time a diagram is shown.
  cpSync(join(root, 'node_modules/mermaid/dist/mermaid.min.js'), join(distDir, 'mermaid.min.js'));
}

function writeVscodePackage() {
  const vscodeSpecific = JSON.parse(readFileSync(join(root, 'src/vscode/manifest.json'), 'utf8'));
  const merged = {
    name: rootPkg.name,
    version: rootPkg.version,
    description: rootPkg.description,
    license: rootPkg.license,
    homepage: rootPkg.homepage,
    repository: rootPkg.repository,
    bugs: rootPkg.bugs,
    ...vscodeSpecific,
  };
  writeFileSync(join(vscodeOut, 'package.json'), `${JSON.stringify(merged, null, 2)}\n`, 'utf8');

  cpSync(join(root, 'src/vscode/.vscodeignore'), join(vscodeOut, '.vscodeignore'));
  for (const rel of ['LICENSE', 'MARKETPLACE.md', 'README.md', 'CHANGELOG.md', 'assets/icon.png']) {
    const src = join(root, rel);
    if (existsSync(src)) {
      const dest = join(vscodeOut, rel);
      mkdirSync(dirname(dest), { recursive: true });
      cpSync(src, dest);
    }
  }
}

function writeOrcaManifest() {
  const orcaSpecific = JSON.parse(readFileSync(join(root, 'src/orca/manifest.json'), 'utf8'));
  const repoUrl = typeof rootPkg.repository === 'string'
    ? rootPkg.repository
    : rootPkg.repository?.url;
  const merged = {
    ...orcaSpecific,
    version: rootPkg.version,
    description: rootPkg.description,
    license: rootPkg.license,
    ...(repoUrl ? { repository: repoUrl } : {}),
  };
  writeFileSync(join(orcaOut, 'orca-plugin.json'), `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
  const iconSrc = join(root, 'assets/icon.png');
  if (existsSync(iconSrc)) {
    mkdirSync(join(orcaOut, 'assets'), { recursive: true });
    cpSync(iconSrc, join(orcaOut, 'assets/icon.png'));
  }
}

function writeOrcaHtml() {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="stylesheet" href="./katex/katex.min.css">
  <link rel="stylesheet" href="./style.css">
  <title>Neat MD</title>
</head>
<body class="neat-root" data-orca-plugin="neat-md" data-mermaid="./mermaid.min.js">
  <div id="root"></div>
  <script src="./webview.js"></script>
</body>
</html>
`;
  writeFileSync(join(orcaDist, 'index.html'), html, 'utf8');
}

try {
  const builds = [];
  if (buildVscode) {
    copyAssets(vscodeOut, vscodeDist);
    writeVscodePackage();
    builds.push(extension, webview);
  }
  if (buildOrca) {
    copyAssets(orcaOut, orcaDist);
    writeOrcaManifest();
    writeOrcaHtml();
    builds.push(orcaWebview);
  }
  if (watch) {
    const contexts = await Promise.all(builds.map((config) => esbuild.context(config)));
    await Promise.all(contexts.map((c) => c.watch()));
  } else {
    await Promise.all(builds.map((config) => esbuild.build(config)));
  }
} catch (error) {
  console.error(error);
  process.exit(1);
}
