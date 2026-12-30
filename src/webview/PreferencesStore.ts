export interface PreferencesStorageAdapter {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
}

export interface PreferencesStore<T> {
  load(): Promise<Partial<T> | null>;
  save(prefs: Partial<T>): Promise<void>;
}
