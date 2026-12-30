import '../webview/style.css';
import './orca-theme.css';

import type { MarkdownIt } from 'markdown-it';
import type { EditorSession } from 'orca/frame';
import { EditorView, placeholder, ViewUpdate } from '@codemirror/view';
import { EditorState } from '@codemirror/state';
import { redo, redoDepth, undo, undoDepth } from '@codemirror/commands';
import {
  DEFAULT_CONFIG,
  EditorConfig,
  isLocale,
  isViewMode,
  Locale,
  sanitizeConfig,
  ViewMode,
} from '../protocol';
import { createMarkdown, resolveAgainst } from '../markdown';
import { diffText } from '../textDiff';
import {
  createEditor,
  editHistory,
  historyCompartment,
  liveCompartment,
  ownedShortcut,
  ownStep,
  phrasesCompartment,
  placeholderCompartment,
  readOnlyCompartment,
  remote,
} from '../webview/editor';
import { livePreview, refreshLive, syncFocus } from '../webview/livePreview';
import { Preview } from '../webview/preview';
import { isDarkTheme, mermaidTheme, setMermaidSetting } from '../webview/rich';
import { HISTORY_ICONS, ModeMenu, SETTINGS_ICON, SettingsDialog } from '../webview/controls';
import { phrases, setLocale, t } from '../webview/i18n';

const MAX_FILE_BYTES = 50 * 1024 * 1024;
const PREFS_KEY = 'neat-md.orca.prefs.v1';

interface StoredPrefs {
  mode?: ViewMode;
  locale?: Locale;
  config?: Partial<EditorConfig>;
}

interface ViewState {
  mode?: ViewMode;
  scrollTop?: number;
}

function loadPrefs(): StoredPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? (JSON.parse(raw) as StoredPrefs) : {};
  } catch {
    return {};
  }
}

function savePrefs(prefs: StoredPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors inside restricted sandboxed frames.
  }
}

function detectLocale(): Locale {
  const hostLocale = typeof orca !== 'undefined' && typeof orca.locale === 'string' ? orca.locale : navigator.language;
  return hostLocale.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en';
}

function readOrcaDark(): boolean {
  const html = document.documentElement;
  if (html.classList.contains('dark')) return true;
  if (html.classList.contains('light')) return false;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}

function fileName(file: File): string {
  if (file.name && !/^image\.\w+$/i.test(file.name)) return file.name;
  const ext = (/^image\/(png|jpe?g|gif|webp|svg|bmp|avif)/.exec(file.type)?.[1] ?? 'png').replace('jpeg', 'jpg');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  return `image-${stamp}.${ext}`;
}

interface PendingFile {
  pos: number;
  label: string;
  leading: string;
}

class OrcaNeatMdApp {
  private config: EditorConfig;
  private locale: Locale;
  private mode: ViewMode;
  private md: MarkdownIt;
  private readonly view: EditorView;
  private readonly preview: Preview;
  private readonly main: HTMLElement;
  private readonly modeMenu: ModeMenu;
  private readonly settings: SettingsDialog;
  private readonly settingsButton: HTMLButtonElement;
  private readonly undoButton: HTMLButtonElement;
  private readonly redoButton: HTMLButtonElement;
  private readonly toastEl: HTMLElement;
  private toastTimer: number | undefined;
  private readonly live: ReturnType<typeof livePreview>;
  private previewTimer: number | undefined;
  private scrollOwner: 'source' | 'preview' | null = null;
  private scrollRelease: number | undefined;
  private fileId = 0;
  private readonly pendingFiles = new Map<number, PendingFile>();
  private lastTheme = '';
  private session: EditorSession<string> | undefined;
  private hostReadOnly = false;
  private viewStateSaved = '';

  constructor(root: HTMLElement) {
    const prefs = loadPrefs();
    this.config = sanitizeConfig({ ...DEFAULT_CONFIG, ...prefs.config, embedImages: true });
    this.locale = isLocale(prefs.locale) ? prefs.locale : detectLocale();
    this.mode = isViewMode(prefs.mode) ? prefs.mode : 'live';

    root.innerHTML = `
      <div class="md-corner"></div>
      <main class="panes">
        <section class="pane source-pane"></section>
        <section class="pane preview-pane"><article class="md-body preview-body"></article></section>
      </main>`;
    this.main = root.querySelector('.panes')!;
    const previewPane = root.querySelector<HTMLElement>('.preview-pane')!;

    this.toastEl = document.createElement('div');
    this.toastEl.className = 'md-toast';
    this.toastEl.setAttribute('role', 'status');
    document.body.append(this.toastEl);

    this.md = this.createMd();

    this.modeMenu = new ModeMenu((mode) => this.setMode(mode, true));
    this.settings = new SettingsDialog(
      (values) => this.saveSettings(values),
      () => undefined
    );
    const cornerButton = (cls: string, icon: string, run: () => void) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `md-corner-button ${cls}`;
      button.innerHTML = icon;
      button.addEventListener('mousedown', (event) => event.preventDefault());
      button.addEventListener('click', run);
      return button;
    };
    this.undoButton = cornerButton('md-undo-button', HISTORY_ICONS.undo, () => this.runCommand('undo'));
    this.redoButton = cornerButton('md-redo-button', HISTORY_ICONS.redo, () => this.runCommand('redo'));
    this.settingsButton = cornerButton('md-settings-button', SETTINGS_ICON, () =>
      this.settings.open({ config: this.config, locale: this.locale, autoSaveOff: true })
    );
    root.querySelector('.md-corner')!.append(this.undoButton, this.redoButton, this.modeMenu.button, this.settingsButton);

    this.live = livePreview({
      renderHtml: (text) => this.md.render(text),
      renderInline: (text) => this.md.renderInline(text),
      openLink: (href) => this.openLink(href),
      resolveImage: (src) => resolveAgainst('', src),
      tocMaxDepth: () => this.config.tocMaxDepth,
      theme: () => mermaidTheme(),
      blockEdit: () => this.config.blockEdit,
    });

    this.view = createEditor(
      root.querySelector('.source-pane')!,
      {
        onUpdate: (update) => this.onUpdate(update),
        onFiles: (files, view, pos) => this.insertFiles(files, view, pos),
        onOpenLink: (href) => this.openLink(href),
      },
      []
    );
    this.preview = new Preview(previewPane, previewPane.querySelector('.preview-body')!, (href) => this.openLink(href));

    this.view.scrollDOM.addEventListener('scroll', () => {
      this.syncScroll('source');
      this.persistViewState();
    }, { passive: true });
    this.view.contentDOM.addEventListener('dblclick', (event) => this.editFromPreview(event));
    previewPane.addEventListener('scroll', () => this.syncScroll('preview'), { passive: true });

    // Prevent links inside rendered widgets from navigating the isolated frame.
    document.addEventListener('click', (event) => {
      if ((event.target as HTMLElement).closest('a')) event.preventDefault();
    });

    window.addEventListener('keydown', (event) => this.onGlobalKey(event), true);
    window.addEventListener('beforeinput', (event) => {
      if (event.inputType !== 'historyUndo' && event.inputType !== 'historyRedo') return;
      event.preventDefault();
      event.stopPropagation();
      this.runCommand(event.inputType === 'historyUndo' ? 'undo' : 'redo');
    }, true);
    document.documentElement.addEventListener('keydown', (event) => {
      if (event.defaultPrevented && ownedShortcut(event)) event.stopPropagation();
    });

    // Sync Orca's <html> light/dark class to neat-md's expected body class & data-theme.
    new MutationObserver(() => this.syncTheme()).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    if (typeof orca !== 'undefined') {
      orca.on('theme', (theme) => this.syncTheme(theme?.colorScheme));
      orca.on('editor.flush', () => {
        if (this.hostReadOnly) return;
        return this.session?.flush();
      });
    }
    window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => this.syncTheme());

    this.syncTheme();
    this.applyConfig(this.config, true);
    this.setLanguage(this.locale, false);
    void this.connectDocument();
  }

  private createMd(): MarkdownIt {
    return createMarkdown({ resolveImage: (src) => resolveAgainst('', src), tocMaxDepth: this.config.tocMaxDepth });
  }

  private async connectDocument(): Promise<void> {
    if (typeof orca === 'undefined' || !orca.document) {
      this.setMode(this.mode, false, true);
      return;
    }

    const session = await orca.document.session<string>({ debounceMs: 200 });
    this.session = session;
    this.hostReadOnly = session.readOnly;

    const savedView = this.readViewState();
    const initialMode = savedView?.mode && isViewMode(savedView.mode) ? savedView.mode : this.mode;

    this.resetText(session.value);
    this.setMode(this.hostReadOnly ? 'preview' : initialMode, false, true);
    if (savedView?.scrollTop && Number.isFinite(savedView.scrollTop)) {
      requestAnimationFrame(() => {
        this.view.scrollDOM.scrollTop = savedView.scrollTop!;
      });
    }
    if (!this.hostReadOnly && initialMode !== 'split-preview-source') {
      this.view.focus();
    }

    session.onReplace((nextText) => {
      this.hostReadOnly = session.readOnly;
      this.resetText(nextText);
      if (this.hostReadOnly && this.mode !== 'preview') {
        this.setMode('preview', false);
      } else {
        this.view.contentDOM.title = this.mode === 'preview' && !this.hostReadOnly ? t('Double-click to edit in Live') : '';
        this.updateHistoryButtons();
      }
    });
  }

  private readViewState(): ViewState | null {
    if (typeof orca === 'undefined' || !orca.document || !('getViewState' in orca.document)) return null;
    try {
      const raw = orca.document.getViewState();
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as ViewState) : null;
    } catch {
      return null;
    }
  }

  private persistViewState(): void {
    if (typeof orca === 'undefined' || !orca.document || !('setViewState' in orca.document)) return;
    const state: ViewState = {
      mode: this.mode,
      scrollTop: Math.round(this.view.scrollDOM.scrollTop),
    };
    const serialized = JSON.stringify(state);
    if (serialized === this.viewStateSaved) return;
    this.viewStateSaved = serialized;
    try {
      orca.document.setViewState(state as unknown as Record<string, string | number>);
    } catch {
      // Ignore if host rejects view state on older builds.
    }
  }

  private persistPrefs(): void {
    savePrefs({ mode: this.mode, locale: this.locale, config: this.config });
  }

  private syncTheme(hostScheme?: 'light' | 'dark'): void {
    const dark = hostScheme ? hostScheme === 'dark' : readOrcaDark();
    document.body.classList.toggle('vscode-dark', dark);
    document.body.classList.toggle('vscode-light', !dark);
    document.documentElement.dataset.theme = isDarkTheme() ? 'dark' : 'light';
    const theme = mermaidTheme();
    if (theme === this.lastTheme) return;
    this.lastTheme = theme;
    this.preview?.refreshDiagrams();
    this.view?.dispatch({ effects: refreshLive.of(null) });
  }

  private applyConfig(config: EditorConfig, first: boolean): void {
    const tocChanged = config.tocMaxDepth !== this.config.tocMaxDepth;
    this.config = sanitizeConfig({ ...config, embedImages: true });
    const style = document.documentElement.style;
    style.setProperty('--md-font-size', `${this.config.fontSize}px`);
    style.setProperty('--md-line-height', String(this.config.lineHeight));
    style.setProperty('--md-max-width', this.config.maxWidth > 0 ? `${this.config.maxWidth}px` : 'none');
    const themeChanged = setMermaidSetting(this.config.mermaidTheme);
    if (first || tocChanged) this.md = this.createMd();
    if (!first) {
      if (themeChanged) this.preview.refreshDiagrams();
      this.view.dispatch({ effects: refreshLive.of(null) });
      this.renderPreview();
    }
    this.lastTheme = mermaidTheme();
  }

  private saveSettings(values: { config: EditorConfig; locale: Locale; autoSaveOff: boolean }): void {
    if (values.locale !== this.locale) this.setLanguage(values.locale, false);
    this.applyConfig({ ...values.config, embedImages: true }, false);
    this.persistPrefs();
  }

  private setLanguage(locale: Locale, persist: boolean): void {
    this.locale = locale;
    setLocale(locale);
    for (const [button, label] of [
      [this.settingsButton, t('Settings')],
      [this.undoButton, t('Undo')],
      [this.redoButton, t('Redo')],
    ] as const) {
      button.title = label;
      button.setAttribute('aria-label', label);
    }
    this.modeMenu.render(this.mode);
    if (this.view) {
      this.view.dispatch({
        effects: [
          phrasesCompartment.reconfigure(EditorState.phrases.of(phrases())),
          placeholderCompartment.reconfigure(placeholder(t('Empty document. Start typing…'))),
          refreshLive.of(null),
        ],
      });
    }
    if (persist) this.persistPrefs();
  }

  private setMode(mode: ViewMode, persist: boolean, initial = false): void {
    if (this.hostReadOnly && mode !== 'preview') mode = 'preview';
    if (mode === this.mode && !initial) return;
    const topLine = this.topLine();
    const rendered = (m: ViewMode) => m === 'live' || m === 'preview';
    const liveChanged = initial || rendered(this.mode) !== rendered(mode);
    const readOnlyChanged = initial || (this.mode === 'preview') !== (mode === 'preview');
    this.mode = mode;
    this.main.dataset.mode = mode;
    this.modeMenu.render(mode);
    this.view.contentDOM.title = mode === 'preview' && !this.hostReadOnly ? t('Double-click to edit in Live') : '';
    const effects = [];
    if (liveChanged) effects.push(liveCompartment.reconfigure(rendered(mode) ? this.live : []));
    if (readOnlyChanged) {
      const ro = mode === 'preview' || this.hostReadOnly;
      effects.push(readOnlyCompartment.reconfigure(ro ? [EditorState.readOnly.of(true), EditorView.editable.of(false)] : []));
      effects.push(refreshLive.of(null));
    }
    if (effects.length) this.view.dispatch({ effects });
    if (liveChanged && rendered(mode)) syncFocus(this.view);
    if (mode.startsWith('split')) this.renderPreview();
    requestAnimationFrame(() => {
      if (!initial) this.scrollToLine(topLine);
      if (mode.startsWith('split')) this.syncScroll('source');
    });
    if (persist) {
      this.persistPrefs();
      this.persistViewState();
      if (mode !== 'preview') this.view.focus();
    }
    this.updateHistoryButtons();
  }

  private editFromPreview(event: MouseEvent): void {
    if (this.hostReadOnly || this.mode !== 'preview' || (event.target as HTMLElement).closest('a, input')) return;
    const pos = this.view.posAtCoords({ x: event.clientX, y: event.clientY });
    getSelection()?.removeAllRanges();
    this.setMode('live', false);
    this.persistViewState();
    if (pos === null) return;
    this.view.focus();
    this.view.dispatch({ selection: { anchor: pos }, userEvent: 'select.pointer' });
    requestAnimationFrame(() =>
      this.view.dispatch({ effects: EditorView.scrollIntoView(this.view.state.selection.main.head, { y: 'nearest', yMargin: 48 }) })
    );
  }

  private onGlobalKey(event: KeyboardEvent): void {
    if (event.isComposing) return;
    if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
    if (event.target instanceof Element && event.target.closest('dialog')) return;
    const key = event.key.toLowerCase();
    let command: 'undo' | 'redo' | 'save' | undefined;
    if (key === 'z') command = event.shiftKey ? 'redo' : 'undo';
    else if (key === 'y' && !event.shiftKey) command = 'redo';
    else if (key === 's' && !event.shiftKey) command = 'save';
    if (!command) return;
    event.preventDefault();
    event.stopPropagation();
    this.runCommand(command);
  }

  private runCommand(command: 'undo' | 'redo' | 'save'): void {
    if (command === 'save') {
      if (this.hostReadOnly || !this.session) return;
      void this.session.flush().catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error ?? '');
        this.showToast(
          this.locale === 'zh-CN'
            ? `保存失败${message ? `：${message}` : ''}`
            : `Save failed${message ? `: ${message}` : ''}`
        );
      });
      return;
    }
    if (this.hostReadOnly || this.mode === 'preview') return;
    const before = this.view.state.doc;
    (command === 'undo' ? undo : redo)(this.view);
    if (this.view.state.doc !== before) {
      this.session?.change(this.view.state.doc.toString());
    }
    this.updateHistoryButtons();
  }

  private resetText(text: string): void {
    const doc = this.view.state.doc;
    if (doc.toString() !== text) {
      const change = diffText(doc.toString(), text) ?? { from: 0, to: doc.length, insert: text };
      this.view.dispatch({ changes: change, annotations: remote.of(true) });
    }
    this.view.dispatch({ effects: historyCompartment.reconfigure([]) });
    this.view.dispatch({ effects: historyCompartment.reconfigure(editHistory()) });
    this.schedulePreview();
    this.updateHistoryButtons();
  }

  private updateHistoryButtons(): void {
    this.undoButton.disabled = this.hostReadOnly || undoDepth(this.view.state) === 0;
    this.redoButton.disabled = this.hostReadOnly || redoDepth(this.view.state) === 0;
  }

  private onUpdate(update: ViewUpdate): void {
    if (!update.docChanged) return;
    for (const file of this.pendingFiles.values()) {
      file.pos = update.changes.mapPos(file.pos, 1);
    }
    if (update.transactions.every((tr) => tr.annotation(remote))) return;
    this.schedulePreview();
    this.updateHistoryButtons();
    if (!this.hostReadOnly) {
      this.session?.change(update.state.doc.toString());
    }
  }

  private schedulePreview(): void {
    if (!this.mode.startsWith('split')) return;
    window.clearTimeout(this.previewTimer);
    this.previewTimer = window.setTimeout(() => this.renderPreview(), 150);
  }

  private renderPreview(): void {
    window.clearTimeout(this.previewTimer);
    if (!this.mode.startsWith('split')) return;
    this.preview.update(this.md, this.view.state.doc.toString());
  }

  private topLine(): number {
    const block = this.view.lineBlockAtHeight(this.view.scrollDOM.scrollTop);
    return this.view.state.doc.lineAt(block.from).number - 1;
  }

  private scrollToLine(line: number): void {
    const doc = this.view.state.doc;
    const pos = doc.line(Math.min(doc.lines, Math.max(1, Math.floor(line) + 1))).from;
    this.view.dispatch({ effects: EditorView.scrollIntoView(pos, { y: 'start' }) });
  }

  private syncScroll(from: 'source' | 'preview'): void {
    if (!this.mode.startsWith('split') || (this.scrollOwner && this.scrollOwner !== from)) return;
    this.scrollOwner = from;
    window.clearTimeout(this.scrollRelease);
    this.scrollRelease = window.setTimeout(() => {
      this.scrollOwner = null;
    }, 120);

    const scroller = this.view.scrollDOM;
    const previewPane = this.preview.scroller;
    if (from === 'source') {
      if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2) {
        previewPane.scrollTop = previewPane.scrollHeight;
        return;
      }
      const block = this.view.lineBlockAtHeight(scroller.scrollTop);
      const line = this.view.state.doc.lineAt(block.from).number - 1;
      const fraction = block.height ? (scroller.scrollTop - block.top) / block.height : 0;
      previewPane.scrollTop = this.preview.offsetForLine(line + Math.max(0, Math.min(1, fraction)));
    } else {
      if (previewPane.scrollTop + previewPane.clientHeight >= previewPane.scrollHeight - 2) {
        scroller.scrollTop = scroller.scrollHeight;
        return;
      }
      const line = this.preview.lineForOffset(previewPane.scrollTop);
      const doc = this.view.state.doc;
      const whole = Math.min(doc.lines, Math.floor(line) + 1);
      const block = this.view.lineBlockAt(doc.line(whole).from);
      scroller.scrollTop = block.top + (line - Math.floor(line)) * block.height;
    }
  }

  public openLink(href: string): void {
    if (!href || href.startsWith('#')) return;
    if (/^https?:|^mailto:/i.test(href)) {
      void orca.shell?.openExternal(href);
      return;
    }
    this.showToast(
      this.locale === 'zh-CN'
        ? `暂不支持在 Orca 插件中打开本地链接：${href}`
        : `Local links cannot be opened in Orca: ${href}`
    );
  }

  private showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('is-visible');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('is-visible'), 2800);
  }

  /**
   * Orca isolated editor frames have no direct filesystem access, so pasted/dropped
   * images are always embedded as Base64 Data URLs.
   */
  private insertFiles(files: File[], view: EditorView, pos: number): void {
    if (this.hostReadOnly) return;
    const line = view.state.doc.lineAt(pos);
    let first = true;

    for (const file of files) {
      if (!file.type.startsWith('image/')) {
        this.showToast(
          this.locale === 'zh-CN'
            ? `无法保存非图片文件到磁盘：${file.name}`
            : `Cannot save non-image files to disk in Orca: ${file.name}`
        );
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        this.showToast(`${file.name}: ${t('Files larger than 50 MB are not pasted.')}`);
        continue;
      }
      const id = ++this.fileId;
      const name = fileName(file);
      const label = name.replace(/\.[^.]+$/, '');
      const leading = first ? (pos > line.from && !/\s$/.test(view.state.sliceDoc(pos - 1, pos)) ? ' ' : '') : '\n';
      first = false;
      this.pendingFiles.set(id, { pos, label, leading });

      const reader = new FileReader();
      reader.onload = () => {
        this.finishFile(id, String(reader.result));
      };
      reader.onerror = () => this.pendingFiles.delete(id);
      reader.readAsDataURL(file);
    }
  }

  private finishFile(id: number, dataUrl: string): void {
    const file = this.pendingFiles.get(id);
    if (!file) return;
    this.pendingFiles.delete(id);
    if (this.hostReadOnly || this.mode === 'preview') return;
    const label = file.label.replace(/[[\]\\]/g, '\\$&');
    const insert = `${file.leading}![${label}](${dataUrl})`;
    const end = file.pos + insert.length;
    this.view.dispatch({
      changes: { from: file.pos, insert },
      selection: { anchor: end },
      userEvent: 'input.paste',
      scrollIntoView: true,
      annotations: ownStep,
    });
    for (const other of this.pendingFiles.values()) {
      if (other.pos === file.pos) other.pos = end;
    }
  }
}

new OrcaNeatMdApp(document.getElementById('root')!);
