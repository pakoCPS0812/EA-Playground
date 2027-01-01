import { beforeEach, describe, expect, it } from 'vitest';
import { POST as authPost } from '../api/auth/[action].ts';
import {
  DELETE as txDelete,
  GET as txGet,
  PATCH as txPatch,
  POST as txCreate,
} from '../api/texas/index.ts';
import { clearMemoryStoreForTests } from '../api/_lib/store.ts';
import { clearTexasMemoryStoreForTests } from '../api/_lib/texasStore.ts';
import {
  DEFAULT_TEXAS_RULES,
  cashToChips,
  chipsToCash,
  computeTexasSeatPositions,
  computeTexasStats,
  computeTexasTableTotals,
  computeTexasTransfers,
  normalizeTexasGame,
  validateTexasRules,
  type TexasGameResponse,
  type TexasGameState,
  type TexasListResponse,
} from '../shared/texas.ts';
import {
  createLocalTexasGame,
  deleteLocalTexasGame,
  getLocalTexasGame,
  isLocalTexasId,
  listLocalTexasGames,
  patchLocalTexasGame,
} from '../src/lib/localTexas.ts';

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

describe('Texas Hold’em ledger math & validation', () => {
  it('validates rules and converts chips and cash cleanly', () => {
    expect(validateTexasRules(DEFAULT_TEXAS_RULES)).toBeNull();
    expect(validateTexasRules({ ...DEFAULT_TEXAS_RULES, smallBlind: 0 })).not.toBeNull();
    expect(validateTexasRules({ ...DEFAULT_TEXAS_RULES, smallBlind: 20, bigBlind: 10 })).not.toBeNull();
    expect(validateTexasRules({ ...DEFAULT_TEXAS_RULES, buyInChips: -100 })).not.toBeNull();
    expect(validateTexasRules({ ...DEFAULT_TEXAS_RULES, buyInCash: 0 })).not.toBeNull();

    expect(chipsToCash(1500, DEFAULT_TEXAS_RULES)).toBe(150);
    expect(chipsToCash(333, { ...DEFAULT_TEXAS_RULES, buyInChips: 1000, buyInCash: 100 })).toBe(33.3);
    expect(cashToChips(250, DEFAULT_TEXAS_RULES)).toBe(2500);
    expect(cashToChips(50, { ...DEFAULT_TEXAS_RULES, buyInChips: 2000, buyInCash: 200 })).toBe(500);
  });

  it('tracks buy-ins, rebuys, chip counts, discrepancies, and computes minimum transfers', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });

    const game = createLocalTexasGame({
      title: 'Friday Holdem',
      playerNames: ['Alice', 'Bob', 'Carol', 'Dave'],
      rules: DEFAULT_TEXAS_RULES,
    });
    expect(game.entries).toHaveLength(4);
    expect(game.entries.every((e) => e.type === 'buy_in' && e.chips === 1000 && e.cash === 100)).toBe(
      true,
    );

    // Bob does a default rebuy (+1000 chips / $100), Carol does a custom rebuy (+500 chips / $50)
    let state = patchLocalTexasGame(game.id, { action: 'addRebuy', playerId: 'p1' });
    state = patchLocalTexasGame(state.id, {
      action: 'addRebuy',
      playerId: 'p2',
      chips: 500,
      note: 'half bullet',
    });

    // Total buy-in = 5500 chips / $550
    let stats = computeTexasStats(state);
    let totals = computeTexasTableTotals(state, stats);
    expect(totals.totalBuyInCount).toBe(6);
    expect(totals.totalBuyInChips).toBe(5500);
    expect(totals.totalBuyInCash).toBe(550);
    expect(totals.uncountedPlayers).toBe(4);
    expect(totals.isBalanced).toBe(false);

    // Set final chips with a 100-chip mismatch first
    state = patchLocalTexasGame(state.id, {
      action: 'setChips',
      playerId: 'p0',
      chips: 2500,
      markCashedOut: true,
    });
    state = patchLocalTexasGame(state.id, {
      action: 'setChips',
      playerId: 'p1',
      chips: 1200,
      markCashedOut: true,
    });
    state = patchLocalTexasGame(state.id, {
      action: 'setChips',
      playerId: 'p2',
      chips: 1000,
      markCashedOut: true,
    });
    state = patchLocalTexasGame(state.id, {
      action: 'setChips',
      playerId: 'p3',
      chips: 700,
      markCashedOut: true,
    });

    stats = computeTexasStats(state);
    totals = computeTexasTableTotals(state, stats);
    expect(totals.uncountedPlayers).toBe(0);
    expect(totals.discrepancyChips).toBe(-100);
    expect(totals.discrepancyCash).toBe(-10);
    expect(totals.isBalanced).toBe(false);

    // Fix Dave's stack to 800 -> balanced 5500/5500
    state = patchLocalTexasGame(state.id, {
      action: 'setChips',
      playerId: 'p3',
      chips: 800,
      markCashedOut: true,
    });
    stats = computeTexasStats(state);
    totals = computeTexasTableTotals(state, stats);
    expect(totals.isBalanced).toBe(true);
    expect(totals.discrepancyChips).toBe(0);
    expect(stats.p0.netCash).toBe(150);
    expect(stats.p1.netCash).toBe(-80);
    expect(stats.p2.netCash).toBe(-50);
    expect(stats.p3.netCash).toBe(-20);

    const transfers = computeTexasTransfers(state.players, stats);
    expect(transfers).toHaveLength(3);
    const settled: Record<string, number> = {};
    for (const p of state.players) settled[p.id] = stats[p.id].netCash ?? 0;
    for (const tr of transfers) {
      settled[tr.fromId] += tr.amount;
      settled[tr.toId] -= tr.amount;
    }
    for (const p of state.players) {
      expect(Math.round(settled[p.id] * 100) / 100).toBe(0);
    }

    // Re-enter Carol without buy-in -> status back to playing, finalChips null
    state = patchLocalTexasGame(state.id, {
      action: 'reenterPlayer',
      playerId: 'p2',
      addBuyIn: false,
    });
    expect(state.players[2].status).toBe('playing');
    expect(state.players[2].finalChips).toBeNull();
    expect(state.entries).toHaveLength(6);

    // Re-enter Dave with buy-in -> adds a rebuy entry
    state = patchLocalTexasGame(state.id, {
      action: 'reenterPlayer',
      playerId: 'p3',
      addBuyIn: true,
    });
    expect(state.players[3].status).toBe('playing');
    expect(state.entries).toHaveLength(7);

    // Delete the latest rebuy entry -> back to 6
    const lastEntryId = state.entries[state.entries.length - 1].id;
    state = patchLocalTexasGame(state.id, { action: 'deleteEntry', entryId: lastEntryId });
    expect(state.entries).toHaveLength(6);

    // Add a 5th player mid-game
    state = patchLocalTexasGame(state.id, {
      action: 'addPlayer',
      name: 'Eve',
      initialBuyIn: true,
    });
    expect(state.players).toHaveLength(5);
    expect(state.players[4].name).toBe('Eve');
    expect(state.entries).toHaveLength(7);
  });
});

describe('localTexas & /api/texas', () => {
  beforeEach(() => {
    clearMemoryStoreForTests();
    clearTexasMemoryStoreForTests();
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  it('persists local guest Texas tables cleanly', () => {
    const created = createLocalTexasGame({
      title: 'Local TX',
      playerNames: ['A', 'B', 'C'],
    });
    expect(isLocalTexasId(created.id)).toBe(true);
    expect(created.inviteToken).toBeUndefined();
    expect(listLocalTexasGames()).toHaveLength(1);
    expect(getLocalTexasGame(created.id)?.title).toBe('Local TX');

    const ended = patchLocalTexasGame(created.id, { action: 'endSession' });
    expect(ended.status).toBe('ended');
    expect(() =>
      patchLocalTexasGame(created.id, { action: 'addRebuy', playerId: 'p0' }),
    ).toThrow();

    expect(deleteLocalTexasGame(created.id)).toBe(true);
    expect(listLocalTexasGames()).toHaveLength(0);
  });

  it('enforces auth, host-only editing, invite read-only, save, end session locking, and delete cleanup', async () => {
    const hostCookie = await registerUser('txhost', 'pass1234');
    const guestCookie = await registerUser('txguest', 'pass1234');

    // Unauthenticated create -> 401
    const anonCreate = await txCreate(
      jsonReq('http://localhost/api/texas', 'POST', { playerNames: ['A', 'B'] }),
    );
    expect(anonCreate.status).toBe(401);

    // Host creates table -> 201
    const createRes = await txCreate(
      jsonReq(
        'http://localhost/api/texas',
        'POST',
        { title: 'Saturday Poker', playerNames: ['Alice', 'Bob', 'Carol'] },
        hostCookie,
      ),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as TexasGameResponse;
    const id = created.game.id;
    const invite = created.game.inviteToken!;

    // Guest without invite -> 403
    const denied = await txGet(
      new Request(`http://localhost/api/texas?id=${id}`, { headers: { cookie: guestCookie } }),
    );
    expect(denied.status).toBe(403);

    // Guest with invite -> 200 viewer without inviteToken leaked
    const viewedRes = await txGet(
      new Request(`http://localhost/api/texas?id=${id}&invite=${invite}`, {
        headers: { cookie: guestCookie },
      }),
    );
    expect(viewedRes.status).toBe(200);
    const viewed = (await viewedRes.json()) as TexasGameResponse;
    expect(viewed.role).toBe('viewer');
    expect(viewed.game.inviteToken).toBeUndefined();

    // Non-host patch & delete -> 403
    const guestRebuy = await txPatch(
      jsonReq(
        `http://localhost/api/texas?id=${id}`,
        'PATCH',
        { action: 'addRebuy', playerId: 'p0' },
        guestCookie,
      ),
    );
    expect(guestRebuy.status).toBe(403);

    const guestDel = await txDelete(
      new Request(`http://localhost/api/texas?id=${id}`, {
        method: 'DELETE',
        headers: { cookie: guestCookie },
      }),
    );
    expect(guestDel.status).toBe(403);

    // Guest saves the table
    const saveRes = await txPatch(
      jsonReq(
        `http://localhost/api/texas?id=${id}`,
        'PATCH',
        { action: 'save', inviteToken: invite },
        guestCookie,
      ),
    );
    expect(saveRes.status).toBe(200);

    // Host performs full lifecycle mutations
    const rebuyRes = await txPatch(
      jsonReq(
        `http://localhost/api/texas?id=${id}`,
        'PATCH',
        { action: 'addRebuy', playerId: 'p1', chips: 500, note: 'addon' },
        hostCookie,
      ),
    );
    expect(rebuyRes.status).toBe(200);
    const afterRebuy = (await rebuyRes.json()) as TexasGameResponse;
    const addedEntryId = afterRebuy.game.entries[afterRebuy.game.entries.length - 1].id;

    const delEntryRes = await txPatch(
      jsonReq(
        `http://localhost/api/texas?id=${id}`,
        'PATCH',
        { action: 'deleteEntry', entryId: addedEntryId },
        hostCookie,
      ),
    );
    expect(delEntryRes.status).toBe(200);

    const addPlayerRes = await txPatch(
      jsonReq(
        `http://localhost/api/texas?id=${id}`,
        'PATCH',
        { action: 'addPlayer', name: 'Dave', initialBuyIn: true },
        hostCookie,
      ),
    );
    expect(addPlayerRes.status).toBe(200);

    const setChipsRes = await txPatch(
      jsonReq(
        `http://localhost/api/texas?id=${id}`,
        'PATCH',
        { action: 'setChips', playerId: 'p0', chips: 1500, markCashedOut: true },
        hostCookie,
      ),
    );
    expect(setChipsRes.status).toBe(200);

    const reenterRes = await txPatch(
      jsonReq(
        `http://localhost/api/texas?id=${id}`,
        'PATCH',
        { action: 'reenterPlayer', playerId: 'p0', addBuyIn: true },
        hostCookie,
      ),
    );
    expect(reenterRes.status).toBe(200);

    // Host ends session -> gameplay mutations return 400
    const endRes = await txPatch(
      jsonReq(`http://localhost/api/texas?id=${id}`, 'PATCH', { action: 'endSession' }, hostCookie),
    );
    expect(endRes.status).toBe(200);

    const blockedRebuy = await txPatch(
      jsonReq(
        `http://localhost/api/texas?id=${id}`,
        'PATCH',
        { action: 'addRebuy', playerId: 'p0' },
        hostCookie,
      ),
    );
    expect(blockedRebuy.status).toBe(400);

    const blockedChips = await txPatch(
      jsonReq(
        `http://localhost/api/texas?id=${id}`,
        'PATCH',
        { action: 'setChips', playerId: 'p1', chips: 1000, markCashedOut: true },
        hostCookie,
      ),
    );
    expect(blockedChips.status).toBe(400);

    const blockedAdd = await txPatch(
      jsonReq(
        `http://localhost/api/texas?id=${id}`,
        'PATCH',
        { action: 'addPlayer', name: 'Eve' },
        hostCookie,
      ),
    );
    expect(blockedAdd.status).toBe(400);

    // Host deletes ended table -> 200 and removed from both hosted & saved lists
    const delRes = await txDelete(
      new Request(`http://localhost/api/texas?id=${id}`, {
        method: 'DELETE',
        headers: { cookie: hostCookie },
      }),
    );
    expect(delRes.status).toBe(200);

    const hostList = (await (
      await txGet(new Request('http://localhost/api/texas', { headers: { cookie: hostCookie } }))
    ).json()) as TexasListResponse;
    expect(hostList.hosted.some((g) => g.id === id)).toBe(false);

    const guestList = (await (
      await txGet(new Request('http://localhost/api/texas', { headers: { cookie: guestCookie } }))
    ).json()) as TexasListResponse;
    expect(guestList.saved.some((g) => g.id === id)).toBe(false);
  });

  it('computes D/SB/BB/UTG positions accurately for 2, 3, 6, cashed-out, and legacy games', () => {
    const base = createLocalTexasGame({
      title: 'Positions',
      playerNames: ['A', 'B', 'C', 'D', 'E', 'F'],
    });

    // 6 active players
    expect(computeTexasSeatPositions(base)).toEqual({
      dealerId: 'p0',
      smallBlindId: 'p1',
      bigBlindId: 'p2',
      utgId: 'p3',
      activeCount: 6,
    });

    // Skip cashed-out p1 (SB) and p2 (BB)
    const skipped: TexasGameState = {
      ...base,
      players: base.players.map((p) =>
        p.id === 'p1' || p.id === 'p2' ? { ...p, status: 'cashed_out', finalChips: 1000 } : p,
      ),
    };
    expect(computeTexasSeatPositions(skipped)).toEqual({
      dealerId: 'p0',
      smallBlindId: 'p3',
      bigBlindId: 'p4',
      utgId: 'p5',
      activeCount: 4,
    });

    // 3 active players
    const three = createLocalTexasGame({ title: '3P', playerNames: ['A', 'B', 'C'] });
    expect(computeTexasSeatPositions(three)).toEqual({
      dealerId: 'p0',
      smallBlindId: 'p1',
      bigBlindId: 'p2',
      utgId: 'p0',
      activeCount: 3,
    });

    // 2 active players (Heads-Up: Dealer = SB = UTG)
    const hu = createLocalTexasGame({ title: 'HU', playerNames: ['A', 'B'] });
    expect(computeTexasSeatPositions(hu)).toEqual({
      dealerId: 'p0',
      smallBlindId: 'p0',
      bigBlindId: 'p1',
      utgId: 'p0',
      activeCount: 2,
    });

    // All cashed out
    const none: TexasGameState = {
      ...hu,
      players: hu.players.map((p) => ({ ...p, status: 'cashed_out', finalChips: 1000 })),
    };
    expect(computeTexasSeatPositions(none)).toEqual({
      dealerId: null,
      smallBlindId: null,
      bigBlindId: null,
      utgId: null,
      activeCount: 0,
    });

    // Legacy normalization missing dealerPlayerId / handNumber
    const legacy = {
      ...three,
      dealerPlayerId: undefined,
      handNumber: undefined,
    } as unknown as TexasGameState;
    const normalized = normalizeTexasGame(legacy);
    expect(normalized.dealerPlayerId).toBe('p0');
    expect(normalized.handNumber).toBe(1);
  });

  it('supports advanceDealer, setDealer, swapSeats, and shuffleSeats locally and via /api/texas with RBAC', async () => {
    // Local seat & dealer lifecycle
    let local = createLocalTexasGame({
      title: 'Local Seats',
      playerNames: ['A', 'B', 'C', 'D'],
    });
    expect(local.dealerPlayerId).toBe('p0');
    expect(local.handNumber).toBe(1);

    // Cash out p1 so advanceDealer skips p1
    local = patchLocalTexasGame(local.id, {
      action: 'setChips',
      playerId: 'p1',
      chips: 800,
      markCashedOut: true,
    });
    local = patchLocalTexasGame(local.id, { action: 'advanceDealer', direction: 'next' });
    expect(local.dealerPlayerId).toBe('p2');
    expect(local.handNumber).toBe(2);

    local = patchLocalTexasGame(local.id, { action: 'advanceDealer', direction: 'prev' });
    expect(local.dealerPlayerId).toBe('p0');
    expect(local.handNumber).toBe(1);

    // Prev at hand 1 stays floored at 1
    local = patchLocalTexasGame(local.id, { action: 'advanceDealer', direction: 'prev' });
    expect(local.dealerPlayerId).toBe('p3');
    expect(local.handNumber).toBe(1);

    // setDealer rejects cashed-out player
    expect(() =>
      patchLocalTexasGame(local.id, { action: 'setDealer', playerId: 'p1' }),
    ).toThrow();
    local = patchLocalTexasGame(local.id, { action: 'setDealer', playerId: 'p2' });
    expect(local.dealerPlayerId).toBe('p2');

    // swapSeats swaps players and preserves dealerPlayerId
    local = patchLocalTexasGame(local.id, {
      action: 'swapSeats',
      playerIdA: 'p0',
      playerIdB: 'p3',
    });
    expect(local.players.map((p) => p.id)).toEqual(['p3', 'p1', 'p2', 'p0']);
    expect(local.dealerPlayerId).toBe('p2');
    expect(() =>
      patchLocalTexasGame(local.id, { action: 'swapSeats', playerIdA: 'p0', playerIdB: 'p0' }),
    ).toThrow();

    // shuffleSeats explicit order
    local = patchLocalTexasGame(local.id, {
      action: 'shuffleSeats',
      order: ['p1', 'p3', 'p0', 'p2'],
    });
    expect(local.players.map((p) => p.id)).toEqual(['p1', 'p3', 'p0', 'p2']);
    // First playing player is p3 (since p1 is cashed_out)
    expect(local.dealerPlayerId).toBe('p3');

    // shuffleSeats rejects bad permutation
    expect(() =>
      patchLocalTexasGame(local.id, { action: 'shuffleSeats', order: ['p0', 'p0', 'p1', 'p2'] }),
    ).toThrow();

    // Cloud API RBAC & validation
    const hostCookie = await registerUser('txseat_host', 'pass1234');
    const guestCookie = await registerUser('txseat_guest', 'pass1234');

    const createRes = await txCreate(
      jsonReq(
        'http://localhost/api/texas',
        'POST',
        { title: 'Cloud Seats', playerNames: ['A', 'B', 'C', 'D'] },
        hostCookie,
      ),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as TexasGameResponse;
    const id = created.game.id;

    // Guest blocked with 403
    for (const payload of [
      { action: 'advanceDealer', direction: 'next' },
      { action: 'setDealer', playerId: 'p1' },
      { action: 'swapSeats', playerIdA: 'p0', playerIdB: 'p1' },
      { action: 'shuffleSeats' },
    ]) {
      const r = await txPatch(
        jsonReq(`http://localhost/api/texas?id=${id}`, 'PATCH', payload, guestCookie),
      );
      expect(r.status).toBe(403);
    }

    // Host advances, swaps, shuffles
    const advRes = await txPatch(
      jsonReq(
        `http://localhost/api/texas?id=${id}`,
        'PATCH',
        { action: 'advanceDealer', direction: 'next' },
        hostCookie,
      ),
    );
    expect(advRes.status).toBe(200);
    const advBody = (await advRes.json()) as TexasGameResponse;
    expect(advBody.game.dealerPlayerId).toBe('p1');
    expect(advBody.game.handNumber).toBe(2);

    const swapRes = await txPatch(
      jsonReq(
        `http://localhost/api/texas?id=${id}`,
        'PATCH',
        { action: 'swapSeats', playerIdA: 'p0', playerIdB: 'p2' },
        hostCookie,
      ),
    );
    expect(swapRes.status).toBe(200);
    const swapBody = (await swapRes.json()) as TexasGameResponse;
    expect(swapBody.game.players.map((p) => p.id)).toEqual(['p2', 'p1', 'p0', 'p3']);

    // Invalid shuffle permutation -> 400
    const badShuffle = await txPatch(
      jsonReq(
        `http://localhost/api/texas?id=${id}`,
        'PATCH',
        { action: 'shuffleSeats', order: ['p0', 'p1'] },
        hostCookie,
      ),
    );
    expect(badShuffle.status).toBe(400);

    // Random shuffle (omitted order) -> 200 preserving all player IDs
    const randShuffle = await txPatch(
      jsonReq(`http://localhost/api/texas?id=${id}`, 'PATCH', { action: 'shuffleSeats' }, hostCookie),
    );
    expect(randShuffle.status).toBe(200);
    const randBody = (await randShuffle.json()) as TexasGameResponse;
    expect(randBody.game.players.map((p) => p.id).sort()).toEqual(['p0', 'p1', 'p2', 'p3']);

    // End session -> 400 on seat/button mutations
    await txPatch(
      jsonReq(`http://localhost/api/texas?id=${id}`, 'PATCH', { action: 'endSession' }, hostCookie),
    );
    const endedAdv = await txPatch(
      jsonReq(
        `http://localhost/api/texas?id=${id}`,
        'PATCH',
        { action: 'advanceDealer', direction: 'next' },
        hostCookie,
      ),
    );
    expect(endedAdv.status).toBe(400);
  });
});
