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
  getHalfShare,
  type MahjongGameResponse,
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

    // Host deletes table
    const delRes = await mjDelete(
      new Request(`http://localhost/api/mahjong?id=${id}`, {
        method: 'DELETE',
        headers: { cookie: hostCookie },
      }),
    );
    expect(delRes.status).toBe(200);
  });
});
