import { beforeEach, describe, expect, it } from 'vitest';
import { POST as authPost } from '../api/auth/[action].ts';
import {
  DELETE as mjDelete,
  GET as mjGet,
  PATCH as mjPatch,
  POST as mjCreate,
} from '../api/mahjong/index.ts';
import { clearMahjongMemoryStoreForTests } from '../api/_lib/mahjongStore.ts';
import { clearMemoryStoreForTests } from '../api/_lib/store.ts';
import {
  DEFAULT_MAHJONG_RULES,
  computeDealerStateAfterHands,
  computeMahjongHandDeltas,
  computeMahjongStats,
  computeMinTransfers,
  computeStakeMultiplierFromStartingScore,
  getActiveMahjongPlayers,
  getBenchMahjongPlayers,
  getHalfShare,
  getMahjongPayoutTable,
  getStartingScore,
  normalizeMahjongGame,
  type MahjongGameResponse,
  type MahjongGameState,
  type MahjongListResponse,
  type MahjongPlayer,
} from '../shared/mahjong.ts';
import {
  createLocalMahjongGame,
  deleteLocalMahjongGame,
  getLocalMahjongGame,
  isLocalMahjongId,
  listLocalMahjongGames,
  patchLocalMahjongGame,
} from '../src/lib/localMahjong.ts';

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

function jsonReq(url: string, method: string, body?: unknown, cookie?: string): Request {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (cookie) headers.cookie = cookie;
  return new Request(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

async function registerUser(username: string, password: string): Promise<string> {
  const res = await authPost(
    jsonReq('http://localhost/api/auth/register', 'POST', {
      username,
      password,
      displayName: username,
    }),
  );
  return res.headers.get('set-cookie')!.split(';')[0];
}

const PLAYERS: [MahjongPlayer, MahjongPlayer, MahjongPlayer, MahjongPlayer] = [
  { id: 's0', name: 'East', seatIndex: 0 },
  { id: 's1', name: 'South', seatIndex: 1 },
  { id: 's2', name: 'West', seatIndex: 2 },
  { id: 's3', name: 'North', seatIndex: 3 },
];

function sumDeltas(deltas: Record<string, number>): number {
  return Math.round(Object.values(deltas).reduce((a, b) => a + b, 0) * 100) / 100;
}

describe('HK Mahjong scoring math', () => {
  it('computes authentic half-spicy and full-spicy half shares', () => {
    expect(getHalfShare(3, DEFAULT_MAHJONG_RULES)).toBe(8);
    expect(getHalfShare(4, DEFAULT_MAHJONG_RULES)).toBe(16);
    expect(getHalfShare(5, DEFAULT_MAHJONG_RULES)).toBe(24);
    expect(getHalfShare(6, DEFAULT_MAHJONG_RULES)).toBe(32);
    expect(getHalfShare(8, DEFAULT_MAHJONG_RULES)).toBe(64);
    expect(getHalfShare(10, DEFAULT_MAHJONG_RULES)).toBe(128);

    const fullSpicy = { ...DEFAULT_MAHJONG_RULES, preset: 'full_spicy' as const };
    expect(getHalfShare(3, fullSpicy)).toBe(8);
    expect(getHalfShare(5, fullSpicy)).toBe(32);
    expect(getHalfShare(8, fullSpicy)).toBe(256);
  });

  it('keeps every outcome strictly zero-sum', () => {
    const fullDiscard = computeMahjongHandDeltas(
      PLAYERS,
      { winType: 'discard', fan: 4, winnerId: 's0', loserId: 's1' },
      DEFAULT_MAHJONG_RULES,
    );
    expect(fullDiscard).toEqual({ s0: 32, s1: -32, s2: 0, s3: 0 });
    expect(sumDeltas(fullDiscard)).toBe(0);

    const halfDiscard = computeMahjongHandDeltas(
      PLAYERS,
      { winType: 'discard', fan: 4, winnerId: 's0', loserId: 's1' },
      { ...DEFAULT_MAHJONG_RULES, shooterRule: 'half_shooter' },
    );
    expect(halfDiscard).toEqual({ s0: 32, s1: -16, s2: -8, s3: -8 });
    expect(sumDeltas(halfDiscard)).toBe(0);

    const selfDraw = computeMahjongHandDeltas(
      PLAYERS,
      { winType: 'self_draw', fan: 3, winnerId: 's2', loserId: null },
      DEFAULT_MAHJONG_RULES,
    );
    expect(selfDraw).toEqual({ s0: -8, s1: -8, s2: 24, s3: -8 });
    expect(sumDeltas(selfDraw)).toBe(0);

    const bao = computeMahjongHandDeltas(
      PLAYERS,
      { winType: 'bao_self_draw', fan: 3, winnerId: 's2', loserId: 's3' },
      DEFAULT_MAHJONG_RULES,
    );
    expect(bao).toEqual({ s0: 0, s1: 0, s2: 24, s3: -24 });
    expect(sumDeltas(bao)).toBe(0);

    const falseWin = computeMahjongHandDeltas(
      PLAYERS,
      { winType: 'false_win', fan: 3, winnerId: null, loserId: 's1' },
      DEFAULT_MAHJONG_RULES,
    );
    expect(falseWin).toEqual({ s0: 8, s1: -24, s2: 8, s3: 8 });
    expect(sumDeltas(falseWin)).toBe(0);
  });

  it('tracks dealer streaks, rotation, and wind wrapping', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
    const game = createLocalMahjongGame({
      title: 'Wind Test',
      playerNames: ['E', 'S', 'W', 'N'],
      rules: DEFAULT_MAHJONG_RULES,
    });
    // Dealer (s0) wins -> streak 1
    const h1 = patchLocalMahjongGame(game.id, {
      action: 'addHand',
      hand: { winType: 'self_draw', fan: 3, winnerId: 's0', loserId: null },
    });
    expect(h1.dealerSeat).toBe(0);
    expect(h1.dealerStreak).toBe(1);

    // Non-dealer wins 4 times -> wraps east -> south
    let curr = h1;
    for (let i = 0; i < 4; i++) {
      const nextWinner = `s${(curr.dealerSeat + 1) % 4}`;
      const nextLoser = `s${(curr.dealerSeat + 2) % 4}`;
      curr = patchLocalMahjongGame(curr.id, {
        action: 'addHand',
        hand: { winType: 'discard', fan: 3, winnerId: nextWinner, loserId: nextLoser },
      });
    }
    expect(curr.prevailingWind).toBe('south');
    expect(curr.dealerSeat).toBe(0);

    // Undo recalculates cleanly back to east, seat 3
    const undone = patchLocalMahjongGame(curr.id, { action: 'deleteHand' });
    expect(undone.prevailingWind).toBe('east');
    expect(undone.dealerSeat).toBe(3);

    const stats = computeMahjongStats(undone);
    const transfers = computeMinTransfers(undone.players, stats);
    expect(transfers.length).toBeLessThanOrEqual(3);
    expect(computeDealerStateAfterHands(PLAYERS, [], DEFAULT_MAHJONG_RULES).prevailingWind).toBe(
      'east',
    );
  });

  it('derives custom starting scores, renders payout tables matching deltas, and keeps odd half-shooter zero-sum', () => {
    const cases = [
      { minFan: 3, maxFan: 10, startScore: 16, preset: 'half_spicy' as const, shooterRule: 'full_shooter' as const },
      { minFan: 3, maxFan: 8, startScore: 20, preset: 'half_spicy' as const, shooterRule: 'full_shooter' as const },
      { minFan: 1, maxFan: 6, startScore: 10, preset: 'full_spicy' as const, shooterRule: 'full_shooter' as const },
      { minFan: 5, maxFan: 13, startScore: 15, preset: 'half_spicy' as const, shooterRule: 'half_shooter' as const },
    ];

    for (const c of cases) {
      const stakeMultiplier = computeStakeMultiplierFromStartingScore(
        c.startScore,
        c.minFan,
        c.preset,
      );
      const rules = {
        ...DEFAULT_MAHJONG_RULES,
        preset: c.preset,
        shooterRule: c.shooterRule,
        minFan: c.minFan,
        maxFan: c.maxFan,
        stakeMultiplier,
      };
      expect(getStartingScore(rules)).toBe(c.startScore);

      const table = getMahjongPayoutTable(rules);
      expect(table).toHaveLength(c.maxFan - c.minFan + 1);
      expect(table[0].isStart).toBe(true);
      expect(table[table.length - 1].isLimit).toBe(true);
      expect(table[0].discardWin).toBe(c.startScore);

      for (const row of table) {
        const discardDeltas = computeMahjongHandDeltas(
          PLAYERS,
          { winType: 'discard', fan: row.fan, winnerId: 's0', loserId: 's1' },
          rules,
        );
        expect(discardDeltas.s0).toBe(row.discardWin);
        expect(discardDeltas.s1).toBe(-row.discardShooterPays);
        if (c.shooterRule === 'half_shooter') {
          expect(discardDeltas.s2).toBe(-row.discardOtherPays);
          expect(discardDeltas.s3).toBe(-row.discardOtherPays);
        }
        expect(sumDeltas(discardDeltas)).toBe(0);

        const sdDeltas = computeMahjongHandDeltas(
          PLAYERS,
          { winType: 'self_draw', fan: row.fan, winnerId: 's2', loserId: null },
          rules,
        );
        expect(sdDeltas.s2).toBe(row.selfDrawWin);
        expect(sdDeltas.s0).toBe(-row.selfDrawEachPays);
        expect(sumDeltas(sdDeltas)).toBe(0);
      }
    }
  });
});

describe('localMahjong & /api/mahjong', () => {
  beforeEach(() => {
    clearMemoryStoreForTests();
    clearMahjongMemoryStoreForTests();
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  it('persists local guest Mahjong tables cleanly', () => {
    const created = createLocalMahjongGame({
      title: 'Local MJ',
      playerNames: ['A', 'B', 'C', 'D'],
    });
    expect(isLocalMahjongId(created.id)).toBe(true);
    expect(created.inviteToken).toBeUndefined();
    expect(listLocalMahjongGames()).toHaveLength(1);
    expect(getLocalMahjongGame(created.id)?.title).toBe('Local MJ');
    expect(deleteLocalMahjongGame(created.id)).toBe(true);
    expect(listLocalMahjongGames()).toHaveLength(0);
  });

  it('enforces auth, host-only editing, invite read-only, save, and end session locking', async () => {
    const hostCookie = await registerUser('mjhost', 'pass1234');
    const guestCookie = await registerUser('mjguest', 'pass1234');

    const anonCreate = await mjCreate(
      jsonReq('http://localhost/api/mahjong', 'POST', { playerNames: ['E', 'S', 'W', 'N'] }),
    );
    expect(anonCreate.status).toBe(401);

    const createRes = await mjCreate(
      jsonReq(
        'http://localhost/api/mahjong',
        'POST',
        { title: 'Friday MJ', playerNames: ['E', 'S', 'W', 'N'] },
        hostCookie,
      ),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as MahjongGameResponse;
    const id = created.game.id;
    const invite = created.game.inviteToken!;

    // Guest without invite -> 403
    const denied = await mjGet(
      new Request(`http://localhost/api/mahjong?id=${id}`, { headers: { cookie: guestCookie } }),
    );
    expect(denied.status).toBe(403);

    // Guest with invite -> 200 viewer without inviteToken leaked
    const viewedRes = await mjGet(
      new Request(`http://localhost/api/mahjong?id=${id}&invite=${invite}`, {
        headers: { cookie: guestCookie },
      }),
    );
    expect(viewedRes.status).toBe(200);
    const viewed = (await viewedRes.json()) as MahjongGameResponse;
    expect(viewed.role).toBe('viewer');
    expect(viewed.game.inviteToken).toBeUndefined();

    // Guest cannot add hand -> 403
    const guestEdit = await mjPatch(
      jsonReq(
        `http://localhost/api/mahjong?id=${id}`,
        'PATCH',
        { action: 'addHand', hand: { winType: 'draw', fan: 0, winnerId: null, loserId: null } },
        guestCookie,
      ),
    );
    expect(guestEdit.status).toBe(403);

    // Guest can save table
    const saveRes = await mjPatch(
      jsonReq(
        `http://localhost/api/mahjong?id=${id}`,
        'PATCH',
        { action: 'save', inviteToken: invite },
        guestCookie,
      ),
    );
    expect(saveRes.status).toBe(200);

    // Host adds hand, ends session, then adding hand is blocked
    const addRes = await mjPatch(
      jsonReq(
        `http://localhost/api/mahjong?id=${id}`,
        'PATCH',
        { action: 'addHand', hand: { winType: 'self_draw', fan: 3, winnerId: 's0', loserId: null } },
        hostCookie,
      ),
    );
    expect(addRes.status).toBe(200);

    const endRes = await mjPatch(
      jsonReq(`http://localhost/api/mahjong?id=${id}`, 'PATCH', { action: 'endSession' }, hostCookie),
    );
    expect(endRes.status).toBe(200);

    const blockedAdd = await mjPatch(
      jsonReq(
        `http://localhost/api/mahjong?id=${id}`,
        'PATCH',
        { action: 'addHand', hand: { winType: 'draw', fan: 0, winnerId: null, loserId: null } },
        hostCookie,
      ),
    );
    expect(blockedAdd.status).toBe(400);

    // Non-host cannot delete table -> 403
    const guestDel = await mjDelete(
      new Request(`http://localhost/api/mahjong?id=${id}`, {
        method: 'DELETE',
        headers: { cookie: guestCookie },
      }),
    );
    expect(guestDel.status).toBe(403);

    // Host deletes ended table -> 200
    const delRes = await mjDelete(
      new Request(`http://localhost/api/mahjong?id=${id}`, {
        method: 'DELETE',
        headers: { cookie: hostCookie },
      }),
    );
    expect(delRes.status).toBe(200);

    // Disappears from both host's hosted list and guest's saved list
    const hostList = (await (
      await mjGet(
        new Request('http://localhost/api/mahjong', { headers: { cookie: hostCookie } }),
      )
    ).json()) as MahjongListResponse;
    expect(hostList.hosted.some((g) => g.id === id)).toBe(false);

    const guestList = (await (
      await mjGet(
        new Request('http://localhost/api/mahjong', { headers: { cookie: guestCookie } }),
      )
    ).json()) as MahjongListResponse;
    expect(guestList.saved.some((g) => g.id === id)).toBe(false);
  });

  it('supports 4–12 players with bench sitting out, swaps, mid-game add, zero-sum transfers, and legacy normalization', async () => {
    // 1. Local 6-player table (4 active + 2 bench)
    const created = createLocalMahjongGame({
      title: '6P MJ',
      playerNames: ['E', 'S', 'W', 'N', 'Bench1', 'Bench2'],
      rules: DEFAULT_MAHJONG_RULES,
    });
    expect(created.players).toHaveLength(6);
    expect(created.activePlayerIds).toEqual(['s0', 's1', 's2', 's3']);
    expect(getActiveMahjongPlayers(created).map((p) => p.id)).toEqual(['s0', 's1', 's2', 's3']);
    expect(getBenchMahjongPlayers(created).map((p) => p.id)).toEqual(['s4', 's5']);

    // Hand 1: Dealer s0 self-draws 3F -> streak 1; s4 & s5 sit out
    const afterH1 = patchLocalMahjongGame(created.id, {
      action: 'addHand',
      hand: { winType: 'self_draw', fan: 3, winnerId: 's0', loserId: null },
    });
    expect(afterH1.dealerSeat).toBe(0);
    expect(afterH1.dealerStreak).toBe(1);
    expect(afterH1.hands[0].winnerSeat).toBe(0);
    expect('s4' in afterH1.hands[0].deltas).toBe(false);
    expect('s5' in afterH1.hands[0].deltas).toBe(false);

    // Swap s4 in for former winning dealer s0
    const afterSwap = patchLocalMahjongGame(afterH1.id, {
      action: 'swapPlayer',
      activePlayerId: 's0',
      benchPlayerId: 's4',
    });
    expect(afterSwap.activePlayerIds).toEqual(['s4', 's1', 's2', 's3']);
    expect(getActiveMahjongPlayers(afterSwap).find((p) => p.id === 's4')?.seatIndex).toBe(0);
    expect(getBenchMahjongPlayers(afterSwap).map((p) => p.id)).toContain('s0');

    // Hand 2: s1 discards 4F to s4 (now at dealer seat 0) -> streak stays dealer seat 0 (streak 2)
    const afterH2 = patchLocalMahjongGame(afterSwap.id, {
      action: 'addHand',
      hand: { winType: 'discard', fan: 4, winnerId: 's4', loserId: 's1' },
    });
    expect(afterH2.dealerSeat).toBe(0);
    expect(afterH2.dealerStreak).toBe(2);
    expect(afterH2.hands[1].winnerSeat).toBe(0);
    expect('s0' in afterH2.hands[1].deltas).toBe(false);

    // Add 7th player mid-game -> starts on bench
    const afterAdd = patchLocalMahjongGame(afterH2.id, {
      action: 'addPlayer',
      name: 'Latecomer',
    });
    expect(afterAdd.players).toHaveLength(7);
    expect(afterAdd.players[6].name).toBe('Latecomer');

    // Swap 7th player in for s2 and play Hand 3 (s6 wins off s3 -> dealer rotates to seat 1)
    const afterSwap2 = patchLocalMahjongGame(afterAdd.id, {
      action: 'swapPlayer',
      activePlayerId: 's2',
      benchPlayerId: 's6',
    });
    const afterH3 = patchLocalMahjongGame(afterSwap2.id, {
      action: 'addHand',
      hand: { winType: 'discard', fan: 3, winnerId: 's6', loserId: 's3' },
    });
    expect(afterH3.dealerSeat).toBe(1);
    expect(afterH3.dealerStreak).toBe(0);

    // Verify stats, handsPlayed, zero-sum across all 7 players, and full settlement transfers
    const stats = computeMahjongStats(afterH3);
    expect(stats.s0.handsPlayed).toBe(1);
    expect(stats.s0.netScore).toBe(24);
    expect(stats.s4.handsPlayed).toBe(2);
    expect(stats.s4.netScore).toBe(32);
    expect(stats.s5.handsPlayed).toBe(0);
    expect(stats.s5.netScore).toBe(0);
    expect(stats.s6.handsPlayed).toBe(1);
    expect(stats.s6.netScore).toBe(16);

    const netSum = Object.values(stats).reduce((acc, st) => acc + st.netScore, 0);
    expect(Math.round(netSum * 100) / 100).toBe(0);

    const transfers = computeMinTransfers(afterH3.players, stats);
    const settledCheck: Record<string, number> = {};
    for (const p of afterH3.players) settledCheck[p.id] = stats[p.id].netScore;
    for (const tr of transfers) {
      settledCheck[tr.fromId] += tr.amount;
      settledCheck[tr.toId] -= tr.amount;
    }
    for (const p of afterH3.players) {
      expect(Math.round(settledCheck[p.id] * 100) / 100).toBe(0);
    }

    // Legacy 4-player normalization without activePlayerIds
    const legacy = {
      ...afterH3,
      players: PLAYERS.map((p) => ({ ...p })),
      activePlayerIds: undefined,
    } as unknown as MahjongGameState;
    const normalized = normalizeMahjongGame(legacy);
    expect(normalized.activePlayerIds).toEqual(['s0', 's1', 's2', 's3']);

    // Cloud API swapPlayer & addPlayer RBAC + ended session locking
    const hostCookie = await registerUser('mj6host', 'pass1234');
    const guestCookie = await registerUser('mj6guest', 'pass1234');

    const createRes = await mjCreate(
      jsonReq(
        'http://localhost/api/mahjong',
        'POST',
        { title: 'Cloud 5P', playerNames: ['A', 'B', 'C', 'D', 'E'] },
        hostCookie,
      ),
    );
    expect(createRes.status).toBe(201);
    const createdCloud = (await createRes.json()) as MahjongGameResponse;
    const cloudId = createdCloud.game.id;
    expect(createdCloud.game.players).toHaveLength(5);
    expect(createdCloud.game.activePlayerIds).toEqual(['s0', 's1', 's2', 's3']);

    // Non-host cannot swap or add -> 403
    const guestSwap = await mjPatch(
      jsonReq(
        `http://localhost/api/mahjong?id=${cloudId}`,
        'PATCH',
        { action: 'swapPlayer', activePlayerId: 's0', benchPlayerId: 's4' },
        guestCookie,
      ),
    );
    expect(guestSwap.status).toBe(403);

    const guestAdd = await mjPatch(
      jsonReq(
        `http://localhost/api/mahjong?id=${cloudId}`,
        'PATCH',
        { action: 'addPlayer', name: 'Intruder' },
        guestCookie,
      ),
    );
    expect(guestAdd.status).toBe(403);

    // Host can swap & add -> 200
    const hostSwap = await mjPatch(
      jsonReq(
        `http://localhost/api/mahjong?id=${cloudId}`,
        'PATCH',
        { action: 'swapPlayer', activePlayerId: 's1', benchPlayerId: 's4' },
        hostCookie,
      ),
    );
    expect(hostSwap.status).toBe(200);
    expect(((await hostSwap.json()) as MahjongGameResponse).game.activePlayerIds).toEqual([
      's0',
      's4',
      's2',
      's3',
    ]);

    const hostAdd = await mjPatch(
      jsonReq(
        `http://localhost/api/mahjong?id=${cloudId}`,
        'PATCH',
        { action: 'addPlayer', name: 'F' },
        hostCookie,
      ),
    );
    expect(hostAdd.status).toBe(200);
    expect(((await hostAdd.json()) as MahjongGameResponse).game.players).toHaveLength(6);

    // End session -> swap & add blocked with 400
    await mjPatch(
      jsonReq(
        `http://localhost/api/mahjong?id=${cloudId}`,
        'PATCH',
        { action: 'endSession' },
        hostCookie,
      ),
    );
    const endedSwap = await mjPatch(
      jsonReq(
        `http://localhost/api/mahjong?id=${cloudId}`,
        'PATCH',
        { action: 'swapPlayer', activePlayerId: 's0', benchPlayerId: 's5' },
        hostCookie,
      ),
    );
    expect(endedSwap.status).toBe(400);

    const endedAdd = await mjPatch(
      jsonReq(
        `http://localhost/api/mahjong?id=${cloudId}`,
        'PATCH',
        { action: 'addPlayer', name: 'G' },
        hostCookie,
      ),
    );
    expect(endedAdd.status).toBe(400);
  });
});
