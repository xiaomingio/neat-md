import {
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  replaceAll,
  replaceNext,
  SearchQuery,
  setSearchQuery,
} from '@codemirror/search';
import { EditorSelection } from '@codemirror/state';
import { EditorView, Panel, ViewUpdate } from '@codemirror/view';
import { getLocale, t } from './i18n';

const SVG_NS = 'http://www.w3.org/2000/svg';
const MAX_MATCH_COUNT = 10000;

const ICONS = {
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  arrowUp: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  arrowDown: '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
} as const;

function createIcon(name: keyof typeof ICONS): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.9');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('neat-icon');
  svg.innerHTML = ICONS[name];
  return svg;
}

interface MatchSummary {
  active: number;
  total: number;
  truncated: boolean;
}

function countMatches(view: EditorView, query: SearchQuery): MatchSummary {
  if (!query.search || !query.valid) {
    return { active: 0, total: 0, truncated: false };
  }
  const { doc, selection } = view.state;
  const sel = selection.main;
  const cursor = query.getCursor(doc);
  let total = 0;
  let active = 0;
  let truncated = false;

  while (true) {
    const next = cursor.next();
    if (next.done) break;
    total += 1;
    if (active === 0 && next.value.from === sel.from && next.value.to === sel.to) {
      active = total;
    }
    if (total >= MAX_MATCH_COUNT) {
      truncated = true;
      break;
    }
  }

  return { active, total, truncated };
}

/** Custom CodeMirror 6 search & replace panel styled as a floating top-right bar. */
export function createSearchPanel(view: EditorView): Panel {
  let currentLocale = getLocale();
  let query = getSearchQuery(view.state);
  let replaceExpanded = false;
  let suppressSync = false;
  let pulseRaf = 0;
  let pulseTimer: number | undefined;

  const clearPulse = () => {
    if (pulseRaf) {
      cancelAnimationFrame(pulseRaf);
      pulseRaf = 0;
    }
    if (pulseTimer !== undefined) {
      window.clearTimeout(pulseTimer);
      pulseTimer = undefined;
    }
    for (const el of view.dom.querySelectorAll('.neat-search-pulse')) {
      el.classList.remove('neat-search-pulse');
    }
  };

  const triggerPulse = () => {
    clearPulse();
    pulseRaf = requestAnimationFrame(() => {
      pulseRaf = 0;
      const targets = view.dom.querySelectorAll<HTMLElement>('.cm-searchMatch-selected');
      if (targets.length === 0) return;
      for (const el of targets) {
        // Force reflow so switching rapidly restarts the animation reliably.
        void el.offsetWidth;
        el.classList.add('neat-search-pulse');
      }
      pulseTimer = window.setTimeout(() => {
        pulseTimer = undefined;
        for (const el of targets) {
          el.classList.remove('neat-search-pulse');
        }
      }, 680);
    });
  };

  const dom = document.createElement('div');
  dom.className = 'cm-search neat-search-bar';
  dom.setAttribute('role', 'region');

  const toggleReplaceBtn = document.createElement('button');
  toggleReplaceBtn.type = 'button';
  toggleReplaceBtn.className = 'neat-search-toggle-replace';
  toggleReplaceBtn.append(createIcon('chevronRight'));
  toggleReplaceBtn.setAttribute('aria-expanded', 'false');

  const findInput = document.createElement('input');
  findInput.type = 'search';
  findInput.name = 'search';
  findInput.className = 'neat-search-input';
  findInput.setAttribute('main-field', 'true');
  findInput.spellcheck = false;
  findInput.value = query.search;

  const makeFlag = (content: string | HTMLElement, cls?: string): HTMLButtonElement => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = cls ? `neat-search-flag ${cls}` : 'neat-search-flag';
    btn.setAttribute('aria-pressed', 'false');
    if (typeof content === 'string') btn.textContent = content;
    else btn.append(content);
    btn.addEventListener('mousedown', (event) => event.preventDefault());
    return btn;
  };

  const caseBtn = makeFlag('Aa');
  const wordLabel = document.createElement('span');
  wordLabel.className = 'neat-search-word';
  wordLabel.textContent = 'ab';
  const wordBtn = makeFlag(wordLabel);
  const regexBtn = makeFlag('.*');

  const findBox = document.createElement('div');
  findBox.className = 'neat-search-box';
  findBox.append(findInput, caseBtn, wordBtn, regexBtn);

  const countEl = document.createElement('span');
  countEl.className = 'neat-search-count';
  countEl.setAttribute('role', 'status');

  const makeNavBtn = (icon: 'arrowUp' | 'arrowDown' | 'x', cls: string, name: string): HTMLButtonElement => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.name = name;
    btn.className = cls;
    btn.append(createIcon(icon));
    btn.addEventListener('mousedown', (event) => event.preventDefault());
    return btn;
  };

  const prevBtn = makeNavBtn('arrowUp', 'neat-search-nav', 'prev');
  const nextBtn = makeNavBtn('arrowDown', 'neat-search-nav', 'next');
  const closeBtn = makeNavBtn('x', 'neat-search-close', 'close');

  const findRow = document.createElement('div');
  findRow.className = 'neat-search-row';
  findRow.append(toggleReplaceBtn, findBox, countEl, prevBtn, nextBtn, closeBtn);

  const replaceRow = document.createElement('div');
  replaceRow.className = 'neat-search-row neat-replace-row';
  replaceRow.hidden = true;

  const spacer = document.createElement('span');
  spacer.className = 'neat-search-spacer';

  const replaceInput = document.createElement('input');
  replaceInput.type = 'text';
  replaceInput.name = 'replace';
  replaceInput.className = 'neat-search-input';
  replaceInput.spellcheck = false;
  replaceInput.value = query.replace;

  const replaceBox = document.createElement('div');
  replaceBox.className = 'neat-search-box';
  replaceBox.append(replaceInput);

  const replaceOneBtn = document.createElement('button');
  replaceOneBtn.type = 'button';
  replaceOneBtn.name = 'replace';
  replaceOneBtn.className = 'neat-search-action';
  replaceOneBtn.addEventListener('mousedown', (event) => event.preventDefault());

  const replaceAllBtn = document.createElement('button');
  replaceAllBtn.type = 'button';
  replaceAllBtn.name = 'replaceAll';
  replaceAllBtn.className = 'neat-search-action';
  replaceAllBtn.addEventListener('mousedown', (event) => event.preventDefault());

  replaceRow.append(spacer, replaceBox, replaceOneBtn, replaceAllBtn);

  const errorEl = document.createElement('div');
  errorEl.className = 'neat-search-error';
  errorEl.setAttribute('role', 'alert');
  errorEl.hidden = true;

  dom.append(findRow, replaceRow, errorEl);

  const applyTranslations = () => {
    dom.setAttribute('aria-label', t('Find and replace'));
    toggleReplaceBtn.title = t('Toggle Replace');
    toggleReplaceBtn.setAttribute('aria-label', t('Toggle Replace'));
    findInput.placeholder = t('Find');
    findInput.setAttribute('aria-label', t('Find'));
    caseBtn.title = t('Match case');
    caseBtn.setAttribute('aria-label', t('Match case'));
    wordBtn.title = t('Match whole word');
    wordBtn.setAttribute('aria-label', t('Match whole word'));
    regexBtn.title = t('Regular expression');
    regexBtn.setAttribute('aria-label', t('Regular expression'));
    prevBtn.title = t('Previous match (Shift+Enter)');
    prevBtn.setAttribute('aria-label', t('Previous match (Shift+Enter)'));
    nextBtn.title = t('Next match (Enter)');
    nextBtn.setAttribute('aria-label', t('Next match (Enter)'));
    closeBtn.title = t('Close (Esc)');
    closeBtn.setAttribute('aria-label', t('Close (Esc)'));
    replaceInput.placeholder = t('Replace');
    replaceInput.setAttribute('aria-label', t('Replace'));
    replaceOneBtn.textContent = t('Replace');
    replaceAllBtn.textContent = t('Replace All');
  };

  const setReplaceExpanded = (expanded: boolean) => {
    replaceExpanded = expanded;
    replaceRow.hidden = !expanded;
    toggleReplaceBtn.classList.toggle('expanded', expanded);
    toggleReplaceBtn.setAttribute('aria-expanded', String(expanded));
  };

  const syncFlags = (q: SearchQuery) => {
    caseBtn.classList.toggle('active', q.caseSensitive);
    caseBtn.setAttribute('aria-pressed', String(q.caseSensitive));
    wordBtn.classList.toggle('active', q.wholeWord);
    wordBtn.setAttribute('aria-pressed', String(q.wholeWord));
    regexBtn.classList.toggle('active', q.regexp);
    regexBtn.setAttribute('aria-pressed', String(q.regexp));
  };

  const syncStatus = (q: SearchQuery) => {
    if (!q.search) {
      countEl.textContent = '';
      errorEl.hidden = true;
      errorEl.textContent = '';
      prevBtn.disabled = true;
      nextBtn.disabled = true;
      replaceOneBtn.disabled = true;
      replaceAllBtn.disabled = true;
      return;
    }
    if (!q.valid) {
      countEl.textContent = t('No results');
      errorEl.textContent = t('Invalid regular expression');
      errorEl.hidden = false;
      prevBtn.disabled = true;
      nextBtn.disabled = true;
      replaceOneBtn.disabled = true;
      replaceAllBtn.disabled = true;
      return;
    }
    errorEl.hidden = true;
    errorEl.textContent = '';
    const summary = countMatches(view, q);
    if (summary.total === 0) {
      countEl.textContent = t('No results');
      prevBtn.disabled = true;
      nextBtn.disabled = true;
      replaceOneBtn.disabled = true;
      replaceAllBtn.disabled = true;
    } else {
      const suffix = summary.truncated ? '+' : '';
      countEl.textContent = summary.active > 0
        ? `${summary.active.toLocaleString()} / ${summary.total.toLocaleString()}${suffix}`
        : `${summary.total.toLocaleString()}${suffix}`;
      prevBtn.disabled = false;
      nextBtn.disabled = false;
      const readOnly = view.state.readOnly;
      replaceOneBtn.disabled = readOnly;
      replaceAllBtn.disabled = readOnly;
    }
  };

  const findFirstMatch = (q: SearchQuery): { from: number; to: number } | null => {
    if (!q.search || !q.valid) return null;
    const { doc, selection } = view.state;
    const start = selection.main.from;
    let cursor = q.getCursor(doc, start);
    let next = cursor.next();
    if (next.done && start > 0) {
      cursor = q.getCursor(doc, 0);
      next = cursor.next();
    }
    if (next.done) return null;
    return { from: next.value.from, to: next.value.to };
  };

  const commitQuery = (patch: Partial<{
    search: string;
    replace: string;
    caseSensitive: boolean;
    wholeWord: boolean;
    regexp: boolean;
  }>) => {
    const shouldLocate =
      'search' in patch ||
      'caseSensitive' in patch ||
      'wholeWord' in patch ||
      'regexp' in patch;
    const next = new SearchQuery({
      search: patch.search ?? query.search,
      replace: patch.replace ?? query.replace,
      caseSensitive: patch.caseSensitive ?? query.caseSensitive,
      wholeWord: patch.wholeWord ?? query.wholeWord,
      regexp: patch.regexp ?? query.regexp,
    });
    const hadFindFocus = document.activeElement === findInput;
    if (!next.eq(query)) {
      query = next;
      const match = shouldLocate ? findFirstMatch(next) : null;
      suppressSync = true;
      try {
        if (match) {
          const range = EditorSelection.range(match.from, match.to);
          view.dispatch({
            selection: EditorSelection.create([range]),
            effects: [
              setSearchQuery.of(next),
              EditorView.scrollIntoView(range, { y: 'center' }),
            ],
          });
        } else {
          view.dispatch({ effects: setSearchQuery.of(next) });
        }
      } finally {
        suppressSync = false;
      }
      if (hadFindFocus && document.activeElement !== findInput) {
        findInput.focus({ preventScroll: true });
      }
    }
    syncFlags(query);
    syncStatus(query);
  };

  const syncFromState = () => {
    const stateQuery = getSearchQuery(view.state);
    if (!stateQuery.eq(query)) {
      query = stateQuery;
      if (document.activeElement !== findInput) findInput.value = query.search;
      if (document.activeElement !== replaceInput) replaceInput.value = query.replace;
    }
    syncFlags(query);
    syncStatus(query);
  };

  toggleReplaceBtn.addEventListener('mousedown', (event) => event.preventDefault());
  toggleReplaceBtn.addEventListener('click', () => setReplaceExpanded(!replaceExpanded));

  findInput.addEventListener('input', () => commitQuery({ search: findInput.value }));
  replaceInput.addEventListener('input', () => commitQuery({ replace: replaceInput.value }));

  caseBtn.addEventListener('click', () => commitQuery({ caseSensitive: !query.caseSensitive }));
  wordBtn.addEventListener('click', () => commitQuery({ wholeWord: !query.wholeWord }));
  regexBtn.addEventListener('click', () => commitQuery({ regexp: !query.regexp }));

  const centerSelectionAndPulse = () => {
    const keepFocus = document.activeElement === findInput;
    view.dispatch({ effects: EditorView.scrollIntoView(view.state.selection.main, { y: 'center' }) });
    if (keepFocus && document.activeElement !== findInput) findInput.focus({ preventScroll: true });
    triggerPulse();
  };

  prevBtn.addEventListener('click', () => {
    if (!query.valid) return;
    const moved = findPrevious(view);
    syncStatus(query);
    if (moved) centerSelectionAndPulse();
  });
  nextBtn.addEventListener('click', () => {
    if (!query.valid) return;
    const moved = findNext(view);
    syncStatus(query);
    if (moved) centerSelectionAndPulse();
  });
  closeBtn.addEventListener('click', () => {
    closeSearchPanel(view);
    view.focus();
  });

  replaceOneBtn.addEventListener('click', () => {
    if (!query.valid || view.state.readOnly) return;
    replaceNext(view);
    syncStatus(query);
  });
  replaceAllBtn.addEventListener('click', () => {
    if (!query.valid || view.state.readOnly) return;
    replaceAll(view);
    syncStatus(query);
  });

  dom.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeSearchPanel(view);
      view.focus();
      return;
    }
    if (event.key === 'Enter' && !event.isComposing) {
      if (event.target === findInput) {
        event.preventDefault();
        event.stopPropagation();
        if (query.valid) {
          const moved = event.shiftKey ? findPrevious(view) : findNext(view);
          syncStatus(query);
          if (moved) centerSelectionAndPulse();
        }
      } else if (event.target === replaceInput) {
        event.preventDefault();
        event.stopPropagation();
        if (query.valid && !view.state.readOnly) {
          replaceNext(view);
          syncStatus(query);
        }
      }
    }
  });

  applyTranslations();
  syncFlags(query);
  syncStatus(query);

  return {
    dom,
    top: true,
    mount() {
      findInput.focus({ preventScroll: true });
      findInput.select();
    },
    update(update: ViewUpdate) {
      const locale = getLocale();
      const localeChanged = locale !== currentLocale;
      if (localeChanged) {
        currentLocale = locale;
        applyTranslations();
      }
      if (suppressSync) return;
      const queryChanged = update.transactions.some((tr) =>
        tr.effects.some((effect) => effect.is(setSearchQuery)),
      );
      if (queryChanged || update.docChanged || update.selectionSet || localeChanged) {
        syncFromState();
      }
    },
    destroy() {
      clearPulse();
    },
  };
}
