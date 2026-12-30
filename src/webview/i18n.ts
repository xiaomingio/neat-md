import type { Locale } from '../protocol';

const zh = {
  Live: '实时',
  Source: '源码',
  'Source | Preview': '源码 | 预览',
  'Preview | Source': '预览 | 源码',
  'View mode': '视图模式',
  'Markdown renders as you type': '输入时即时渲染 Markdown',
  'Edit the Markdown source': '编辑 Markdown 源码',
  Settings: '设置',
  Preview: '预览',
  'Read-only, rendered like Live': '只读，渲染效果与实时模式相同',
  Undo: '撤销',
  Redo: '重做',
  Saving: '保存',
  'Edit formulas and diagrams': '编辑公式和图表',
  'Double-click': '双击',
  'Single click': '单击',
  'Double-click to edit': '双击编辑',
  'Double-click to edit in Live': '双击在实时模式中编辑',
  'Ask to save when closing unsaved Markdown files': '关闭未保存的 Markdown 文件时询问是否保存',
  'Turns off VS Code auto save for Markdown files only. Clear it to auto save Markdown like other files.': '仅对 Markdown 文件关闭 VS Code 自动保存。取消勾选则与其他文件一样自动保存。',
  'Pasted images and files': '粘贴的图片和文件',
  'Save to folder': '保存到文件夹',
  'Relative to the Markdown file. ${filename} is the file name, e.g. ${filename}.assets': '相对于 Markdown 文件。${filename} 表示文件名，例如 ${filename}.assets',
  'Embed images in the Markdown as Base64 instead': '改为以 Base64 嵌入图片',
  Appearance: '外观',
  'Font size': '字号',
  'Line height': '行高',
  'Content width (0 = full)': '内容宽度（0 为不限）',
  'Table of contents depth': '目录层级',
  'Diagram theme': '图表主题',
  'Follow VS Code': '跟随 VS Code',
  'All settings…': '全部设置…',
  Cancel: '取消',
  Save: '保存',
  'Files larger than 50 MB are not pasted.': '超过 50 MB 的文件不会粘贴。',
  'Edit as Markdown': '以 Markdown 编辑',
  'Table actions': '表格操作',
  'Drag to move row': '拖动以移动行',
  'Drag to move column': '拖动以移动列',
  'Insert row above': '在上方插入行',
  'Insert row below': '在下方插入行',
  'Move row up': '上移行',
  'Move row down': '下移行',
  'Delete row': '删除行',
  'Insert column left': '在左侧插入列',
  'Insert column right': '在右侧插入列',
  'Move column left': '左移列',
  'Move column right': '右移列',
  'Delete column': '删除列',
  'Align left': '左对齐',
  'Align center': '居中',
  'Align right': '右对齐',
  'Delete table': '删除表格',
  'Live editing: Markdown renders as you type': '实时编辑：输入时即时渲染 Markdown',
  'Edit Markdown source': '编辑 Markdown 源码',
  'Source on the left, preview on the right': '左侧源码，右侧预览',
  'Preview on the left, source on the right': '左侧预览，右侧源码',
  Language: '语言',
  'Rendering diagram…': '正在渲染图表…',
  'Empty document. Start typing…': '空文档，开始输入…',
  // CodeMirror search panel
  Find: '查找',
  'Find and replace': '查找和替换',
  Replace: '替换',
  'Replace All': '全部替换',
  'Toggle Replace': '展开/收起替换',
  'Match case': '区分大小写',
  'Match whole word': '全词匹配',
  'Regular expression': '正则',
  'Previous match (Shift+Enter)': '上一个匹配 (Shift+Enter)',
  'Next match (Enter)': '下一个匹配 (Enter)',
  'Close (Esc)': '关闭 (Esc)',
  'No results': '0 匹配',
  'Invalid regular expression': '无效的正则表达式',
  next: '下一个',
  previous: '上一个',
  all: '全部',
  'match case': '区分大小写',
  'by word': '全词匹配',
  regexp: '正则',
  replace: '替换',
  'replace all': '全部替换',
  close: '关闭',
  'current match': '当前匹配',
  'on line': '位于行',
  'replaced match on line $': '已替换第 $ 行的匹配',
  'replaced $ matches': '已替换 $ 处匹配',
  'Go to line': '跳转到行',
  go: '跳转',
} satisfies Record<string, string>;

export type TranslationKey = keyof typeof zh;

let locale: Locale = 'en';

export function setLocale(value: Locale): void {
  locale = value;
  document.documentElement.lang = value;
}

export const getLocale = (): Locale => locale;

export const t = (text: TranslationKey): string => (locale === 'zh-CN' ? zh[text] ?? text : text);

/** Phrases for CodeMirror's built-in panels. */
export const phrases = (): Record<string, string> => (locale === 'zh-CN' ? zh : {});
