<img src="assets/icon.png" width="96" height="96" alt="Neat MD logo">

# Neat MD - Markdown Editor

[English](README.md) | 简体中文

在 VS Code 和 Orca 中编辑和阅读 Markdown。边写边预览、直接编辑源码，或将源码与预览并排显示。

## 功能

- 五种视图模式：Live、Preview、Source、Source | Preview 和 Preview | Source。
- Live 模式支持链接内嵌套行内格式（如 `[**bold**](url)`、斜体、删除线和行内代码）。
- 表格内直接编辑单元格，支持行列操作和拖动排序。
- Mermaid 图表、KaTeX 公式、代码高亮、任务列表、脚注和目录。
- 粘贴或拖入图片与文件，将富文本转为 Markdown，复制时保留 Markdown 语法。
- 格式快捷键、右上角浮动查找替换条（实时匹配计数、`Aa` 区分大小写 / 全字匹配 / 正则按钮、输入自动定位、居中滚动与命中文字脉冲）、撤销重做、另存为和未保存内容恢复。
- 跟随宿主主题（VS Code 与 Orca），支持英文和简体中文界面。

查看[功能指南及截图](MARKETPLACE.zh-CN.md)。

## 安装与打开

**VS Code**：需要桌面版 VS Code 1.95 或更新版本。从 [Marketplace 安装 Neat MD](https://marketplace.visualstudio.com/items?itemName=xiaomingio.neat-md)，然后打开 `.md`、`.markdown` 或 `.mdown` 文件。也可通过 **Extensions → Install from VSIX…** 安装 VSIX。必要时使用 **Reopen Editor With → Neat MD**。

**Orca**：需要 Orca 1.4.248 或更新版本。运行 `npm run build:orca` 后将 `build/orca/` 目录作为插件加载，然后打开任意 `.md`、`.markdown` 或 `.mdown` 文件。

点击右上角按钮选择模式。在 VS Code 中，编辑器标题栏的 **Reopen as Text** 可返回文本编辑器。

## 已知限制（Orca）

- **相对路径本地图片无法加载（截至 Orca 1.4.326 / Plugin API 1.10）**：Orca 的 `sandboxed-ui` 自定义编辑器沙箱不向插件暴露当前文档的磁盘路径，也没有同目录本地资源映射 API，因此形如 `![图](./assets/demo.png)` 的相对路径本地图片在 Orca 下无法加载。在线图片链接（`https://...`）和 Base64 Data URL 可正常显示；在 Orca 下粘贴或拖拽图片会自动转为 Base64 嵌入。即使未来 Orca 开放同目录资源解析 API，也不会自动生效，需要在 `src/orca/orcaEntry.ts` 中接入该 API 适配。VS Code 端支持相对路径本地图片。

## 本地开发

需要 Node.js 和 npm。

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run package:vscode
```

`src/extension.ts` 注册 VS Code 自定义编辑器；`src/orca/` 提供 Orca 插件入口与主题适配；`src/markdown.ts` 渲染 Markdown；`src/webview/` 实现编辑和预览（其中 `searchPanel.ts` 实现浮动查找替换条）。测试位于 `tests/`，示例文档位于 `examples/`。

截图位于 `assets/screenshots/`，运行 `npm run build && node scripts/screenshots.mjs` 更新。构建输出到 `build/vscode/` 和 `build/orca/`，VSIX 输出到 `release/`。打包使用 [MARKETPLACE.md](MARKETPLACE.md) 作为插件市场介绍。

通过环境变量注入 `VSCE_PAT`，运行 `npm run publish:marketplace` 发布当前已打包版本。命令会发布 `release/` 中对应版本的 VSIX，不修改版本号。

## 许可证

代码采用 [GNU Affero General Public License v3.0](LICENSE)（仅第 3 版，`AGPL-3.0-only`）。

代码许可不授予 Neat MD 名称或 Logo 的商标权。另行发布自己的产品时，请使用自己的品牌。
