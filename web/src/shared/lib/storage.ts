/** Minimal typed JSON storage. Backend is injectable so tests can use memory. */
export interface KeyValueBackend {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface JsonStorage {
  get<T>(key: string): T | null
  set(key: string, value: unknown): void
  remove(key: string): void
}

export function createJsonStorage(backend: KeyValueBackend, prefix = 'faceconnect.'): JsonStorage {
  return {
    get<T>(key: string): T | null {
      const raw = backend.getItem(prefix + key)
      if (raw === null) return null
      try {
        return JSON.parse(raw) as T
      } catch {
        return null
      }
    },
    set(key, value) {
      backend.setItem(prefix + key, JSON.stringify(value))
    },
    remove(key) {
      backend.removeItem(prefix + key)
    },
  }
}

export function createMemoryBackend(): KeyValueBackend {
  const map = new Map<string, string>()
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  }
}
