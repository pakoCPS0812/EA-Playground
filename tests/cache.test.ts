import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearAllCacheForTests,
  clearUserCache,
  dedupeInFlight,
  getCached,
  isCacheFresh,
  patchCached,
  removeCached,
  setCached,
} from '../src/lib/cache.ts';

function createMemoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear() {
      data.clear();
    },
    getItem(k: string) {
      return data.get(k) ?? null;
    },
    key(i: number) {
      return Array.from(data.keys())[i] ?? null;
    },
    removeItem(k: string) {
      data.delete(k);
    },
    setItem(k: string, v: string) {
      data.set(k, String(v));
    },
  };
}

describe('client SWR cache & in-flight deduplication', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-01T00:00:00Z'));
    Object.defineProperty(globalThis, 'sessionStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
    clearAllCacheForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('stores, expires by maxAge, allows stale SWR reads, and patches in place', () => {
    setCached('games:list', { hosted: ['a'], saved: [] });
    expect(isCacheFresh('games:list', 10_000)).toBe(true);
    expect(getCached('games:list', 10_000)).toEqual({ hosted: ['a'], saved: [] });

    vi.advanceTimersByTime(15_000);
    expect(isCacheFresh('games:list', 10_000)).toBe(false);
    expect(getCached('games:list', 10_000)).toBeNull();
    // Without maxAge, stale value is still returned for SWR instant paint
    expect(getCached('games:list')).toEqual({ hosted: ['a'], saved: [] });

    patchCached<{ hosted: string[]; saved: string[] }>('games:list', (prev) => ({
      ...prev,
      hosted: [...prev.hosted, 'b'],
    }));
    expect(getCached('games:list', 10_000)).toEqual({ hosted: ['a', 'b'], saved: [] });

    removeCached('games:list');
    expect(getCached('games:list')).toBeNull();
  });

  it('clears user-scoped keys selectively on login switch vs full logout', () => {
    setCached('auth:me', { user: { id: 'u1' } });
    setCached('games:list', { hosted: [] });
    setCached('mahjong:list', { hosted: [] });
    setCached('friends:list', { friends: [] });
    setCached('game:g1', { game: { id: 'g1' } });
    setCached('other:keep', 'ok');

    clearUserCache(false);
    expect(getCached('games:list')).toBeNull();
    expect(getCached('mahjong:list')).toBeNull();
    expect(getCached('friends:list')).toBeNull();
    expect(getCached('game:g1')).toBeNull();
    expect(getCached('auth:me')).toEqual({ user: { id: 'u1' } });
    expect(getCached('other:keep')).toBe('ok');

    clearUserCache(true);
    expect(getCached('auth:me')).toBeNull();
    expect(getCached('other:keep')).toBe('ok');
  });

  it('deduplicates concurrent in-flight requests and cleans up after resolve or reject', async () => {
    let calls = 0;
    const p1 = dedupeInFlight('req:ok', async () => {
      calls += 1;
      await Promise.resolve();
      return { value: calls };
    });
    const p2 = dedupeInFlight('req:ok', async () => {
      calls += 1;
      return { value: calls };
    });

    expect(p1).toBe(p2);
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(calls).toBe(1);
    expect(r1).toEqual({ value: 1 });
    expect(r2).toEqual({ value: 1 });

    // After settle, next call triggers a fresh request
    const r3 = await dedupeInFlight('req:ok', async () => {
      calls += 1;
      return { value: calls };
    });
    expect(calls).toBe(2);
    expect(r3).toEqual({ value: 2 });

    // Rejections also clean up properly
    await expect(
      dedupeInFlight('req:fail', async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    const recovered = await dedupeInFlight('req:fail', async () => 'recovered');
    expect(recovered).toBe('recovered');
  });
});
