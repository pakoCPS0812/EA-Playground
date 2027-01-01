const STORAGE_PREFIX = 'ea:swr:';
const USER_KEY_PREFIXES = ['games:', 'mahjong:', 'texas:', 'friends:', 'game:'];

interface CacheEntry<T = unknown> {
  value: T;
  updatedAt: number;
}

const memoryCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<unknown>>();

function readSessionEntry<T>(key: string): CacheEntry<T> | null {
  try {
    const raw = globalThis.sessionStorage?.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.updatedAt !== 'number') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeSessionEntry<T>(key: string, entry: CacheEntry<T>): void {
  try {
    globalThis.sessionStorage?.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(entry));
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

function removeSessionEntry(key: string): void {
  try {
    globalThis.sessionStorage?.removeItem(`${STORAGE_PREFIX}${key}`);
  } catch {
    // Ignore storage errors.
  }
}

function getEntry<T>(key: string): CacheEntry<T> | null {
  const mem = memoryCache.get(key) as CacheEntry<T> | undefined;
  if (mem) return mem;
  const stored = readSessionEntry<T>(key);
  if (stored) {
    memoryCache.set(key, stored);
    return stored;
  }
  return null;
}

export function getCached<T>(key: string, maxAgeMs?: number): T | null {
  const entry = getEntry<T>(key);
  if (!entry) return null;
  if (maxAgeMs !== undefined && Date.now() - entry.updatedAt > maxAgeMs) {
    return null;
  }
  return entry.value;
}

export function isCacheFresh(key: string, maxAgeMs: number): boolean {
  const entry = getEntry(key);
  if (!entry) return false;
  return Date.now() - entry.updatedAt <= maxAgeMs;
}

export function setCached<T>(key: string, value: T): void {
  const entry: CacheEntry<T> = { value, updatedAt: Date.now() };
  memoryCache.set(key, entry);
  writeSessionEntry(key, entry);
}

export function patchCached<T>(key: string, updater: (prev: T) => T): void {
  const entry = getEntry<T>(key);
  if (!entry) return;
  const next = updater(entry.value);
  setCached(key, next);
}

export function removeCached(key: string): void {
  memoryCache.delete(key);
  removeSessionEntry(key);
}

function shouldClearKey(key: string, includeAuth: boolean): boolean {
  if (includeAuth && key === 'auth:me') return true;
  return USER_KEY_PREFIXES.some((prefix) => key.startsWith(prefix));
}

export function clearUserCache(includeAuth = false): void {
  for (const key of Array.from(memoryCache.keys())) {
    if (shouldClearKey(key, includeAuth)) {
      memoryCache.delete(key);
    }
  }
  try {
    const storage = globalThis.sessionStorage;
    if (!storage) return;
    const toRemove: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const rawKey = storage.key(i);
      if (!rawKey || !rawKey.startsWith(STORAGE_PREFIX)) continue;
      const logicalKey = rawKey.slice(STORAGE_PREFIX.length);
      if (shouldClearKey(logicalKey, includeAuth)) {
        toRemove.push(rawKey);
      }
    }
    for (const rawKey of toRemove) {
      storage.removeItem(rawKey);
    }
  } catch {
    // Ignore storage errors.
  }
}

export function dedupeInFlight<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const existing = inFlightRequests.get(key) as Promise<T> | undefined;
  if (existing) return existing;

  const promise = fetcher().finally(() => {
    if (inFlightRequests.get(key) === promise) {
      inFlightRequests.delete(key);
    }
  });
  inFlightRequests.set(key, promise);
  return promise;
}

export function clearAllCacheForTests(): void {
  memoryCache.clear();
  inFlightRequests.clear();
  try {
    globalThis.sessionStorage?.clear();
  } catch {
    // Ignore storage errors.
  }
}
