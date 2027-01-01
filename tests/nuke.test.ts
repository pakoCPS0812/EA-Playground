import { beforeEach, describe, expect, it } from 'vitest';
import type { GameState } from '../shared/types.ts';
import {
  extractNukedVictims,
  getSfxMuted,
  setSfxMuted,
} from '../src/lib/nukeEffects.ts';

function createMemoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear() {
      data.clear();
    },
    getItem(key: string) {
      return data.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(data.keys())[index] ?? null;
    },
    removeItem(key: string) {
      data.delete(key);
    },
    setItem(key: string, value: string) {
      data.set(key, String(value));
    },
  };
}

function makeGame(rules: GameState['rules']): GameState {
  const now = new Date().toISOString();
  return {
    id: 'local_test',
    title: 'Nuke Test',
    hostUserId: 'local',
    hostName: 'Local',
    status: 'active',
    startedAt: now,
    endedAt: null,
    players: [
      { id: 'p1', name: 'Alice' },
      { id: 'p2', name: 'Bob' },
      { id: 'p3', name: 'Cara' },
      { id: 'p4', name: 'Dan' },
    ],
    activePlayerIds: ['p1', 'p2', 'p3', 'p4'],
    rules,
    rounds: [],
    createdAt: now,
    updatedAt: now,
  };
}

describe('nukeEffects', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  it('returns empty array when no player hits 2x or 3x', () => {
    const game = makeGame({ enabled: true, doubleAt: 10, tripleAt: 13 });
    expect(extractNukedVictims(game, { p1: 0, p2: 3, p3: 7, p4: 9 })).toEqual([]);
  });

  it('returns empty array when multipliers are disabled even with 13 cards', () => {
    const game = makeGame({ enabled: false, doubleAt: 10, tripleAt: 13 });
    expect(extractNukedVictims(game, { p1: 0, p2: 10, p3: 12, p4: 13 })).toEqual([]);
  });

  it('extracts and sorts 3x victims before 2x and higher points first', () => {
    const game = makeGame({ enabled: true, doubleAt: 10, tripleAt: 13 });
    const victims = extractNukedVictims(game, { p1: 0, p2: 10, p3: 12, p4: 13 });
    expect(victims).toEqual([
      { playerId: 'p4', playerName: 'Dan', cards: 13, multiplier: 3, effectivePoints: 39 },
      { playerId: 'p3', playerName: 'Cara', cards: 12, multiplier: 2, effectivePoints: 24 },
      { playerId: 'p2', playerName: 'Bob', cards: 10, multiplier: 2, effectivePoints: 20 },
    ]);
  });

  it('respects custom doubleAt and null tripleAt rules', () => {
    const game = makeGame({ enabled: true, doubleAt: 8, tripleAt: null });
    const victims = extractNukedVictims(game, { p1: 0, p2: 7, p3: 8, p4: 13 });
    expect(victims).toEqual([
      { playerId: 'p4', playerName: 'Dan', cards: 13, multiplier: 2, effectivePoints: 26 },
      { playerId: 'p3', playerName: 'Cara', cards: 8, multiplier: 2, effectivePoints: 16 },
    ]);
  });

  it('persists SFX muted state in localStorage', () => {
    expect(getSfxMuted()).toBe(false);
    setSfxMuted(true);
    expect(getSfxMuted()).toBe(true);
    setSfxMuted(false);
    expect(getSfxMuted()).toBe(false);
  });

  it('ignores non-max safe players in last_man_losing mode and nukes tied max holders', () => {
    const game = makeGame({
      enabled: true,
      doubleAt: 10,
      tripleAt: 13,
      scoringMode: 'last_man_losing',
    });

    // p2 (10) is safe because p3 has 12
    expect(extractNukedVictims(game, { p1: 0, p2: 10, p3: 12, p4: 5 })).toEqual([
      { playerId: 'p3', playerName: 'Cara', cards: 12, multiplier: 2, effectivePoints: 24 },
    ]);

    // p2 (10) and p3 (10) are tied for max cards -> both nuked
    expect(extractNukedVictims(game, { p1: 0, p2: 10, p3: 10, p4: 5 })).toEqual([
      { playerId: 'p2', playerName: 'Bob', cards: 10, multiplier: 2, effectivePoints: 20 },
      { playerId: 'p3', playerName: 'Cara', cards: 10, multiplier: 2, effectivePoints: 20 },
    ]);

    // When draw_card picks p3 as loser, ONLY p3 gets nuked
    expect(extractNukedVictims(game, { p1: 0, p2: 10, p3: 10, p4: 5 }, 'p3')).toEqual([
      { playerId: 'p3', playerName: 'Cara', cards: 10, multiplier: 2, effectivePoints: 20 },
    ]);
  });
});
