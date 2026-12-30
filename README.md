<img src="assets/icon.png" width="96" height="96" alt="Neat MD logo">

# Neat MD - Markdown Editor

English | [简体中文](README.zh-CN.md)

Edit and read Markdown in VS Code and Orca. Write with live rendering, work directly in source, or keep source and preview side by side.

## Features

- Five view modes: Live, Preview, Source, Source | Preview, and Preview | Source.
- Live Preview with nested inline formatting inside links (such as `[**bold**](url)`, italic, strikethrough, and inline code).
- Interactive tables with cell editing, row/column actions, and drag reordering.
- Mermaid diagrams, KaTeX math, syntax-highlighted code, task lists, footnotes, and a table of contents.
- Image and file paste/drop, rich-text conversion, and Markdown copying.
- Formatting shortcuts, a floating top-right find/replace bar (live match count, `Aa` / whole-word / regex toggles, auto-jump as you type, centered scrolling, and active-match pulse), Undo/Redo, Save As, and unsaved-change recovery.
- Host themes (VS Code and Orca) and an English/Simplified Chinese interface.

See the [feature guide and screenshots](MARKETPLACE.md).

## Install and open

**VS Code**: Requires desktop VS Code 1.95 or newer. Install [Neat MD from the Marketplace](https://marketplace.visualstudio.com/items?itemName=xiaomingio.neat-md), then open a `.md`, `.markdown`, or `.mdown` file. You can also install a VSIX using **Extensions → Install from VSIX…**. Use **Reopen Editor With → Neat MD** if needed.

**Orca**: Requires Orca 1.4.248 or newer. Build with `npm run build:orca` and load the `build/orca/` folder as a plugin, then open any `.md`, `.markdown`, or `.mdown` file.

Choose a mode from the top-right button. In VS Code, **Reopen as Text** in the editor title bar returns to the text editor.

## Known Limitations (Orca)

- **Relative local images (as of Orca 1.4.326 / Plugin API 1.10)**: Orca's `sandboxed-ui` custom editor frame does not expose the opened document's filesystem path or a sibling-asset URI resolver, so relative local image paths (such as `![alt](./assets/demo.png)`) cannot be loaded in Orca. Online URLs (`https://...`) and embedded Base64 data URLs work normally, and pasting/dropping images in Orca automatically embeds them as Base64. Even if a future Orca release adds a document-asset resolver API, Neat MD's Orca entry (`src/orca/orcaEntry.ts`) will need a small adapter update to use it. Relative local images work normally in VS Code.

## Development

Requires Node.js and npm.

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run package:vscode
```

`src/extension.ts` registers the VS Code custom editor; `src/orca/` hosts the Orca plugin entry and theme; `src/markdown.ts` renders Markdown; `src/webview/` implements editing and preview (including `searchPanel.ts` for the floating find/replace bar). Tests are in `tests/`, and a sample document is in `examples/`.

Screenshots are in `assets/screenshots/`; refresh them with `npm run build && node scripts/screenshots.mjs`. Target builds output to `build/vscode/` and `build/orca/`, and VSIX packages go to `release/`. Packaging uses [MARKETPLACE.md](MARKETPLACE.md) as the extension overview.

To publish the current packaged version, inject `VSCE_PAT` through the environment and run `npm run publish:marketplace`. This publishes the matching VSIX in `release/` without changing the version.

## License

Licensed under the [GNU Affero General Public License v3.0 only](LICENSE) (`AGPL-3.0-only`).

The code license does not grant trademark rights to the Neat MD name or logo. Use your own branding for a separately distributed product.
