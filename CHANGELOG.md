# Changelog

## 0.2.1

- Include plugin icon (`assets/icon.png`) in Orca plugin manifest and release bundle.
- Add unified `deploy`, `deploy:vscode`, and `deploy:orca` release scripts.

## 0.2.0

- Add dual-host Orca plugin support (`build/orca/`) alongside VS Code (`build/vscode/`), with persistent preferences via `orca.storage` (`storage:own`).
- Support nested inline formatting inside links in Live Preview (such as `[**bold**](url)`, italic, strikethrough, and inline code).
- Align Live and Preview rendering across headings, completed task items, bracketed `[1]` footnotes, lists, blockquotes, code blocks, dark syntax highlighting, and horizontal rules.
- Add unified top-right floating find/replace bar with live match count, `Aa` / whole-word / regex toggle buttons, auto-locate on type, centered scrolling, and active-match text pulse.
- Add strict TypeScript `TranslationKey` checks, automated real-file integration tests, and coverage/i18n/CSS guardrails.

## 0.1.0

Initial public release with VS Code and Orca support.

- Five view modes: Live, Preview, Source, Source | Preview, and Preview | Source.
- Live Preview with nested inline formatting inside links, interactive tables, task lists, footnotes, and a table of contents.
- Mermaid diagrams, KaTeX math, syntax-highlighted code, and callout containers.
- Image and file paste/drop, rich-text to Markdown conversion, and Markdown-preserving copy.
- Formatting shortcuts, floating find/replace bar, host Undo/Redo, Save As, and unsaved-change recovery.
- Dual-host support for VS Code (`build/vscode/`) and Orca (`build/orca/`) with host themes and English/Simplified Chinese interfaces.
