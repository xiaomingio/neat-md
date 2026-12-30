import type { PreferencesStore } from '../webview/PreferencesStore';

/**
 * VS Code persists preferences via its workspace/extension configuration APIs,
 * so the webview-side store is a host-managed no-op adapter.
 */
export function createVscodePreferencesStore<T>(): PreferencesStore<T> {
  return {
    async load(): Promise<Partial<T> | null> {
      return null;
    },
    async save(_prefs: Partial<T>): Promise<void> {
      // Handled by VS Code extension host settings.
    },
  };
}
