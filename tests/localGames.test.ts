import { beforeEach, describe, expect, it } from 'vitest';
import { computePlayerSummary } from '../shared/scoring.ts';
import {
  addLocalRound,
  createLocalGame,
  deleteLocalGame,
  deleteLocalRound,
  getLocalGame,
  isLocalGameId,
  listLocalGames,
  resetLocalRounds,
  settleLocalGame,
  updateLocalGame,
  updateLocalRound,
} from '../src/lib/localGames.ts';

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

describe('localGames', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  it('creates local-only games without invite tokens and lists them', () => {
    const game = createLocalGame({
      title: 'Friday Local',
      playerNames: ['Alice', 'Bob', 'Cara', 'Dan', 'Eve'],
      rules: { enabled: true, doubleAt: 10, tripleAt: 13 },
    });

    expect(isLocalGameId(game.id)).toBe(true);
    expect(game.hostUserId).toBe('local');
    expect(game.inviteToken).toBeUndefined();
    expect(game.activePlayerIds).toEqual(['p1', 'p2', 'p3', 'p4']);
    expect(game.players).toHaveLength(5);

    const listed = listLocalGames();
    expect(listed).toHaveLength(1);
    expect(listed[0].id).toBe(game.id);
    expect(getLocalGame(game.id)?.title).toBe('Friday Local');
  });

  it('supports rounds, player updates, and settlements with scoring parity', () => {
    const game = createLocalGame({
      title: 'Parity Table',
      playerNames: ['A', 'B', 'C', 'D', 'E'],
      rules: { enabled: true, doubleAt: 10, tripleAt: 13 },
    });

    // Add round: p1 wins (0), p2=10 (2x=20), p3=13 (3x=39), p4=5 (5)
    let updated = addLocalRound(game.id, { p1: 0, p2: 10, p3: 13, p4: 5 });
    expect(updated.rounds).toHaveLength(1);
    const roundId = updated.rounds[0].id;

    // Settle amount of 12 on p2 -> unpaid = 8
    const amountRes = settleLocalGame(game.id, { mode: 'amount', playerId: 'p2', amount: 12 });
    expect(amountRes.meta.settledNow).toBe(12);
    expect(
      computePlayerSummary('p2', amountRes.game.rounds, amountRes.game.rules).unpaidTotal,
    ).toBe(8);

    // Update round p2 from 10 to 4 -> settledPoints clamped to 4
    updated = updateLocalRound(game.id, roundId, { p1: 0, p2: 4, p3: 13, p4: 5 });
    expect(updated.rounds[0].entries.p2.settledPoints).toBe(4);

    // Toggle cell settlement on p3 -> settled all 39
    const cellRes = settleLocalGame(game.id, {
      mode: 'cells',
      changes: [{ roundId, playerId: 'p3', settled: true }],
    });
    expect(cellRes.meta.settledNow).toBe(39);

    // Rename, swap, and add player
    updated = updateLocalGame(game.id, { renamePlayer: { playerId: 'p1', name: 'Ace' } });
    expect(updated.players.find((p) => p.id === 'p1')?.name).toBe('Ace');
    updated = updateLocalGame(game.id, { swapPlayer: { activePlayerId: 'p4', benchPlayerId: 'p5' } });
    expect(updated.activePlayerIds[3]).toBe('p5');
    updated = updateLocalGame(game.id, { addPlayer: { name: 'Frank' } });
    expect(updated.players).toHaveLength(6);

    // Add second round and delete first round -> remaining renumbered to 1
    updated = addLocalRound(game.id, { p1: 0, p2: 3, p3: 2, p5: 6 });
    updated = deleteLocalRound(game.id, roundId);
    expect(updated.rounds).toHaveLength(1);
    expect(updated.rounds[0].roundNumber).toBe(1);

    // Settle all for p5 (6 pts)
    const allRes = settleLocalGame(game.id, { mode: 'player_all', playerId: 'p5' });
    expect(allRes.meta.settledNow).toBe(6);

    // Reset rounds
    updated = resetLocalRounds(game.id);
    expect(updated.rounds).toHaveLength(0);
  });

  it('locks rounds/swaps when ended while still allowing settlement and reopening', () => {
    const game = createLocalGame({
      title: 'Session Test',
      playerNames: ['A', 'B', 'C', 'D', 'E'],
      rules: { enabled: true, doubleAt: 10, tripleAt: 13 },
    });
    addLocalRound(game.id, { p1: 0, p2: 5, p3: 6, p4: 7 });

    const ended = updateLocalGame(game.id, { endSession: true });
    expect(ended.status).toBe('ended');
    expect(ended.endedAt).toBeTruthy();

    expect(() => addLocalRound(game.id, { p1: 0, p2: 1, p3: 2, p4: 3 })).toThrow();
    expect(() =>
      updateLocalGame(game.id, { swapPlayer: { activePlayerId: 'p4', benchPlayerId: 'p5' } }),
    ).toThrow();

    // Settling after ending is still allowed
    const settled = settleLocalGame(game.id, { mode: 'player_all', playerId: 'p2' });
    expect(settled.meta.settledNow).toBe(5);

    const reopened = updateLocalGame(game.id, { reopenSession: true });
    expect(reopened.status).toBe('active');
    expect(reopened.endedAt).toBeNull();
    const afterReopen = addLocalRound(game.id, { p1: 0, p2: 1, p3: 2, p4: 3 });
    expect(afterReopen.rounds).toHaveLength(2);
  });

  it('deletes local games cleanly and rejects non-local IDs', () => {
    const game = createLocalGame({
      title: 'Temp',
      playerNames: ['A', 'B', 'C', 'D'],
      rules: { enabled: false, doubleAt: 10, tripleAt: 13 },
    });

    expect(deleteLocalGame('cloud_123')).toBe(false);
    expect(deleteLocalGame(game.id)).toBe(true);
    expect(getLocalGame(game.id)).toBeNull();
    expect(listLocalGames()).toHaveLength(0);
  });

  it('re-clamps settlement when editing a round shifts the max loser in last_man_losing mode', () => {
    const game = createLocalGame({
      title: 'Last Man Local',
      playerNames: ['A', 'B', 'C', 'D'],
      rules: { enabled: true, doubleAt: 10, tripleAt: 13, scoringMode: 'last_man_losing' },
    });
    expect(game.rules.scoringMode).toBe('last_man_losing');

    const withRound = addLocalRound(game.id, { p1: 0, p2: 10, p3: 5, p4: 2 });
    const roundId = withRound.rounds[0].id;

    // p2 is the sole max loser (10 * 2 = 20)
    const settled = settleLocalGame(game.id, { mode: 'player_all', playerId: 'p2' });
    expect(settled.meta.settledNow).toBe(20);

    // Edit round so p3 now has 12 cards (max loser shifts from p2 to p3)
    const edited = updateLocalRound(game.id, roundId, { p1: 0, p2: 10, p3: 12, p4: 2 });
    expect(edited.rounds[0].entries.p2.settledPoints).toBe(0);
    expect(computePlayerSummary('p2', edited.rounds, edited.rules).unpaidTotal).toBe(0);
    expect(computePlayerSummary('p3', edited.rounds, edited.rules).unpaidTotal).toBe(24);
  });

  it('persists draw_card tie-breaker loser and clears it when round edit breaks tie', () => {
    const game = createLocalGame({
      title: 'Draw Tie Local',
      playerNames: ['A', 'B', 'C', 'D'],
      rules: {
        enabled: true,
        doubleAt: 10,
        tripleAt: 13,
        scoringMode: 'last_man_losing',
        lastManTieRule: 'draw_card',
      },
    });
    expect(game.rules.lastManTieRule).toBe('draw_card');

    const withTie = addLocalRound(
      game.id,
      { p1: 0, p2: 10, p3: 10, p4: 4 },
      { lastManLoserId: 'p2', tieBreakDraw: { p2: '3♦', p3: 'A♠' } },
    );
    const roundId = withTie.rounds[0].id;
    expect(withTie.rounds[0].lastManLoserId).toBe('p2');
    expect(withTie.rounds[0].tieBreakDraw).toEqual({ p2: '3♦', p3: 'A♠' });
    expect(computePlayerSummary('p2', withTie.rounds, withTie.rules).unpaidTotal).toBe(20);
    expect(computePlayerSummary('p3', withTie.rounds, withTie.rules).unpaidTotal).toBe(0);

    // Edit breaks the tie -> lastManLoserId and tieBreakDraw cleared automatically
    const broken = updateLocalRound(game.id, roundId, { p1: 0, p2: 9, p3: 11, p4: 4 });
    expect(broken.rounds[0].lastManLoserId).toBeUndefined();
    expect(broken.rounds[0].tieBreakDraw).toBeUndefined();
    expect(computePlayerSummary('p2', broken.rounds, broken.rules).unpaidTotal).toBe(0);
    expect(computePlayerSummary('p3', broken.rounds, broken.rules).unpaidTotal).toBe(22);
  });
});
