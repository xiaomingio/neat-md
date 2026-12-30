<img src="assets/icon.png" width="96" height="96" alt="Neat MD logo">

# Neat MD - Markdown Editor

English | [简体中文](MARKETPLACE.zh-CN.md)

Edit and read Markdown in VS Code and Orca. Write with live rendering, edit source, or compare both side by side. Files stay plain Markdown.

## Switch between five modes

Click the mode button in the top-right corner. Your choice is remembered and applies to all open Neat MD editors.

| Mode | Use it to |
| --- | --- |
| Live | Edit with Markdown rendered as you type |
| Preview | Read the rendered document without editing |
| Source | Edit Markdown source with syntax highlighting |
| Source \| Preview | Edit on the left and preview on the right |
| Preview \| Source | Preview on the left and edit on the right |

![The view menu with all five modes](assets/screenshots/modes.png)

## Write in Live mode

Formatting appears as you type, including nested inline formatting inside links such as `[**bold**](url)`, italic, strikethrough, and inline code. Move the cursor into text to reveal its Markdown syntax. Check off tasks directly in the document.

![Live editing with rendered Markdown](assets/screenshots/live.png)

## Edit source beside the preview

Use either split layout to see source and rendered output together. The preview updates as you edit, and scrolling stays synchronized.

![Markdown source and rendered preview side by side](assets/screenshots/split.png)

## Work with tables

Edit cells in place. **Tab** moves across cells; **Enter** moves down. At the end, they add a column or row. Drag the handles to reorder rows and columns, or right-click a cell for insert, delete, and alignment actions. Choose **Edit as Markdown** to edit the table source.

![An interactive Markdown table](assets/screenshots/tables.png)

## Add diagrams and math

Render Mermaid diagrams and KaTeX formulas (`$…$` inline or `$$…$$` blocks). In Live mode, double-click a diagram or formula to edit its source while keeping the rendered result visible below.

![Rendered Mermaid diagram and KaTeX math](assets/screenshots/diagrams-math.png)

## Paste images, files, and rich text

Paste or drop images and files to save them beside your document in an `assets` folder and insert relative links. Change the folder or embed images as Base64 in **Settings**. Pasted rich text becomes Markdown; copied content preserves Markdown syntax.

## Also included

- Headings, links, images, lists, blockquotes, and syntax-highlighted code.
- Footnotes, a table of contents (`[toc]`), and note/tip/info/warning/danger containers.
- Formatting shortcuts: **Cmd/Ctrl+B** for bold, **Cmd/Ctrl+I** for italic, **Cmd/Ctrl+E** for inline code, and **Cmd/Ctrl+K** for links.
- Floating top-right find/replace bar (**Cmd/Ctrl+F** or **Cmd/Ctrl+R**) with live match count, `Aa` (case sensitivity), whole-word, and regex toggles, auto-jump as you type, centered scrolling, and a pulse highlight on the active match.
- Host Undo/Redo, Save, Save As, and recovery of unsaved changes.
- Theme colors from VS Code and Orca; font size, line height, content width, diagram theme, and English/Simplified Chinese in the top-right **Settings**.

## Getting started

Install the extension in VS Code or load the plugin in Orca, then open a `.md`, `.markdown`, or `.mdown` file. In VS Code, choose **Neat MD** from **Reopen Editor With** if needed, and use **Reopen as Text** in the editor title bar to return to the text editor. Requires desktop VS Code 1.95+ or Orca 1.4.248+.

## License

Licensed under [AGPL-3.0-only](LICENSE). [Source code](https://github.com/xiaomingio/neat-md).

The code license does not grant trademark rights to the Neat MD name or logo. Use your own branding for a separately distributed product.
