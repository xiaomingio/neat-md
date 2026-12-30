import type { PreferencesStorageAdapter, PreferencesStore } from '../webview/PreferencesStore';

interface OrcaWindowLike {
  orca?: {
    storage?: PreferencesStorageAdapter;
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function resolveOrcaStorage(storage?: PreferencesStorageAdapter): PreferencesStorageAdapter | undefined {
  if (storage) return storage;
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as OrcaWindowLike).orca?.storage;
}

export function createOrcaPreferencesStore<T>(
  key: string,
  storage?: PreferencesStorageAdapter,
): PreferencesStore<T> {
  return {
    async load(): Promise<Partial<T> | null> {
      const adapter = resolveOrcaStorage(storage);
      if (adapter) {
        try {
          const raw = await adapter.get(key);
          return isPlainObject(raw) ? (raw as Partial<T>) : null;
        } catch {
          return null;
        }
      }
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return null;
        const parsed: unknown = JSON.parse(raw);
        return isPlainObject(parsed) ? (parsed as Partial<T>) : null;
      } catch {
        return null;
      }
    },
    async save(prefs: Partial<T>): Promise<void> {
      const adapter = resolveOrcaStorage(storage);
      if (adapter) {
        try {
          await adapter.set(key, prefs);
        } catch {
          // Ignore storage errors inside restricted sandboxed frames.
        }
        return;
      }
      try {
        localStorage.setItem(key, JSON.stringify(prefs));
      } catch {
        // Ignore storage errors when localStorage is unavailable or blocked.
      }
    },
  };
}
