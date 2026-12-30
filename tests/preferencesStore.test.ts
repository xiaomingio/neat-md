import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOrcaPreferencesStore } from '../src/orca/preferencesStore';
import { createVscodePreferencesStore } from '../src/vscode/preferencesStore';
import type { PreferencesStorageAdapter } from '../src/webview/PreferencesStore';

interface SamplePrefs {
  mode: 'live' | 'preview';
  locale: 'en' | 'zh-CN';
  fontSize: number;
}

function createMemoryStorage(): {
  adapter: PreferencesStorageAdapter;
  data: Map<string, unknown>;
  calls: string[];
} {
  const data = new Map<string, unknown>();
  const calls: string[] = [];
  return {
    data,
    calls,
    adapter: {
      async get(key: string) {
        calls.push(`get:${key}`);
        return data.get(key);
      },
      async set(key: string, value: unknown) {
        calls.push(`set:${key}`);
        data.set(key, value);
      },
    },
  };
}

function withMockedGlobals<T>(
  overrides: { window?: unknown; localStorage?: unknown },
  fn: () => Promise<T>,
): Promise<T> {
  const prevWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const prevLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

  if ('window' in overrides) {
    Object.defineProperty(globalThis, 'window', { value: overrides.window, configurable: true, writable: true });
  }
  if ('localStorage' in overrides) {
    Object.defineProperty(globalThis, 'localStorage', {
      value: overrides.localStorage,
      configurable: true,
      writable: true,
    });
  }

  return fn().finally(() => {
    if (prevWindow) Object.defineProperty(globalThis, 'window', prevWindow);
    else delete (globalThis as Record<string, unknown>).window;
    if (prevLocalStorage) Object.defineProperty(globalThis, 'localStorage', prevLocalStorage);
    else delete (globalThis as Record<string, unknown>).localStorage;
  });
}

test('createOrcaPreferencesStore reads and writes via injected storage adapter', async () => {
  const mock = createMemoryStorage();
  const store = createOrcaPreferencesStore<SamplePrefs>('neat-md.prefs', mock.adapter);

  assert.equal(await store.load(), null);
  await store.save({ mode: 'preview', locale: 'zh-CN', fontSize: 16 });
  assert.deepEqual(await store.load(), { mode: 'preview', locale: 'zh-CN', fontSize: 16 });
  assert.deepEqual(mock.calls, ['get:neat-md.prefs', 'set:neat-md.prefs', 'get:neat-md.prefs']);
});

test('createOrcaPreferencesStore ignores non-object values from storage', async () => {
  const mock = createMemoryStorage();
  const store = createOrcaPreferencesStore<SamplePrefs>('neat-md.prefs', mock.adapter);

  mock.data.set('neat-md.prefs', 'invalid-string');
  assert.equal(await store.load(), null);

  mock.data.set('neat-md.prefs', ['not', 'an', 'object']);
  assert.equal(await store.load(), null);

  mock.data.set('neat-md.prefs', null);
  assert.equal(await store.load(), null);
});

test('createOrcaPreferencesStore handles adapter errors without throwing or falling back to localStorage', async () => {
  let localStorageTouched = false;
  const failingAdapter: PreferencesStorageAdapter = {
    async get() {
      throw new Error('storage read denied');
    },
    async set() {
      throw new Error('storage write denied');
    },
  };
  const fakeLocalStorage = {
    getItem() {
      localStorageTouched = true;
      return JSON.stringify({ mode: 'live' });
    },
    setItem() {
      localStorageTouched = true;
    },
  };

  await withMockedGlobals({ localStorage: fakeLocalStorage }, async () => {
    const store = createOrcaPreferencesStore<SamplePrefs>('neat-md.prefs', failingAdapter);
    assert.equal(await store.load(), null);
    await store.save({ mode: 'preview' });
  });

  assert.equal(localStorageTouched, false);
});

test('createOrcaPreferencesStore resolves window.orca.storage when no explicit adapter is passed', async () => {
  const mock = createMemoryStorage();
  await withMockedGlobals({ window: { orca: { storage: mock.adapter } } }, async () => {
    const store = createOrcaPreferencesStore<SamplePrefs>('neat-md.prefs');
    await store.save({ locale: 'zh-CN' });
    assert.deepEqual(await store.load(), { locale: 'zh-CN' });
  });
  assert.deepEqual(mock.calls, ['set:neat-md.prefs', 'get:neat-md.prefs']);
});

test('createOrcaPreferencesStore falls back to localStorage when window.orca.storage is unavailable', async () => {
  const backing = new Map<string, string>();
  const fakeLocalStorage = {
    getItem(key: string) {
      return backing.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      backing.set(key, value);
    },
  };

  await withMockedGlobals({ window: {}, localStorage: fakeLocalStorage }, async () => {
    const store = createOrcaPreferencesStore<SamplePrefs>('neat-md.prefs');
    assert.equal(await store.load(), null);

    await store.save({ mode: 'live', fontSize: 15 });
    assert.deepEqual(await store.load(), { mode: 'live', fontSize: 15 });

    backing.set('neat-md.prefs', '{bad json');
    assert.equal(await store.load(), null);

    backing.set('neat-md.prefs', JSON.stringify([1, 2, 3]));
    assert.equal(await store.load(), null);
  });
});

test('createOrcaPreferencesStore swallows localStorage errors when unavailable', async () => {
  const throwingLocalStorage = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('SecurityError');
    },
  };

  await withMockedGlobals({ window: {}, localStorage: throwingLocalStorage }, async () => {
    const store = createOrcaPreferencesStore<SamplePrefs>('neat-md.prefs');
    assert.equal(await store.load(), null);
    await store.save({ mode: 'preview' });
  });
});

test('createVscodePreferencesStore is a safe no-op store', async () => {
  const store = createVscodePreferencesStore<SamplePrefs>();
  assert.equal(await store.load(), null);
  await store.save({ mode: 'preview', locale: 'en' });
  assert.equal(await store.load(), null);
});
