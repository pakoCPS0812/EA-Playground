import { Redis } from '@upstash/redis';
import type {
  CreateTexasInput,
  TexasGameState,
  TexasGameSummary,
  TexasLedgerEntry,
  TexasPatchInput,
  TexasPlayer,
} from '../../shared/texas.js';
import {
  DEFAULT_TEXAS_RULES,
  cashToChips,
  chipsToCash,
  getAdjacentActivePlayerId,
  normalizeTexasGame,
  shufflePlayerOrder,
  toTexasSummary,
  validateTexasRules,
} from '../../shared/texas.js';
import type { AuthUser, GameAccessRole, StorageBackend } from '../../shared/types.js';
import { generateOpaqueToken, timingSafeEqualStr } from './auth.js';
import { StoreError, getStore, getUpstashCredentials } from './store.js';

const gameKey = (id: string) => `texas:game:${id}`;
const userGamesKey = (userId: string) => `texas:user:${userId}:games`;
const userSavedKey = (userId: string) => `texas:user:${userId}:saved`;

function generateId(prefix = 'tx'): string {
  const time = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${time}${rand}`;
}

function sanitizeForViewer(game: TexasGameState, role: GameAccessRole): TexasGameState {
  if (role === 'host') return game;
  const { inviteToken: _ignored, ...rest } = game;
  return rest;
}

function inviteMatches(game: TexasGameState, provided?: string | null): boolean {
  if (!provided || !game.inviteToken) return false;
  return timingSafeEqualStr(game.inviteToken, provided.trim());
}

function assertHost(game: TexasGameState, actorUserId: string): void {
  if (!actorUserId || !game.hostUserId || game.hostUserId !== actorUserId) {
    throw new StoreError('Only the host can edit this Texas table.', 403);
  }
}

function assertActive(game: TexasGameState): void {
  if (game.status === 'ended') {
    throw new StoreError('This session has ended. Reopen the table to record changes.', 400);
  }
}

function nextTexasPlayerId(players: readonly TexasPlayer[]): string {
  const existing = new Set(players.map((p) => p.id));
  let idx = players.length;
  while (existing.has(`p${idx}`)) idx += 1;
  return `p${idx}`;
}

export function buildInitialTexasGame(
  input: CreateTexasInput,
  hostUser: AuthUser,
  options?: { isLocal?: boolean },
): TexasGameState {
  const rawNames = Array.isArray(input.playerNames) ? input.playerNames : [];
  if (rawNames.length > 12) {
    throw new StoreError('Maximum 12 players per Texas table.', 400);
  }
  const playerCount = Math.max(2, Math.min(12, rawNames.length || 4));
  const names = Array.from({ length: playerCount }, (_, idx) => {
    const val = rawNames[idx];
    return typeof val === 'string' && val.trim() ? val.trim().slice(0, 24) : `玩家 ${idx + 1}`;
  });

  const rawRules = input.rules ?? DEFAULT_TEXAS_RULES;
  const rulesErr = validateTexasRules(rawRules);
  if (rulesErr) throw new StoreError(rulesErr, 400);

  const rules = {
    smallBlind: rawRules.smallBlind,
    bigBlind: rawRules.bigBlind,
    buyInChips: rawRules.buyInChips,
    buyInCash: rawRules.buyInCash,
    currency: rawRules.currency?.trim().slice(0, 6) || 'HK$',
  };

  const now = new Date().toISOString();
  const players: TexasPlayer[] = names.map((name, idx) => ({
    id: `p${idx}`,
    name,
    status: 'playing',
    finalChips: null,
    cashedOutAt: null,
  }));

  const shouldBuyIn = input.initialBuyIn !== false;
  const entries: TexasLedgerEntry[] = shouldBuyIn
    ? players.map((p) => ({
        id: generateId('e'),
        playerId: p.id,
        type: 'buy_in',
        chips: rules.buyInChips,
        cash: rules.buyInCash,
        createdAt: now,
      }))
    : [];

  const title =
    typeof input.title === 'string' && input.title.trim()
      ? input.title.trim().slice(0, 60)
      : '德州撲克';

  return {
    id: generateId(options?.isLocal ? 'local_tx' : 'tx'),
    title,
    hostUserId: hostUser.id,
    hostName: hostUser.displayName,
    ...(options?.isLocal ? {} : { inviteToken: generateOpaqueToken(12) }),
    status: 'active',
    startedAt: now,
    endedAt: null,
    players,
    entries,
    rules,
    dealerPlayerId: players[0]?.id ?? null,
    handNumber: 1,
    createdAt: now,
    updatedAt: now,
  };
}

export function applyTexasPatch(
  rawGame: TexasGameState,
  patch: Exclude<TexasPatchInput, { action: 'save' | 'unsave' }>,
): TexasGameState {
  const game = normalizeTexasGame(rawGame);
  const now = new Date().toISOString();

  if (patch.action === 'endSession') {
    return {
      ...game,
      status: 'ended',
      endedAt: game.endedAt ?? now,
      updatedAt: now,
    };
  }

  if (patch.action === 'reopenSession') {
    return {
      ...game,
      status: 'active',
      endedAt: null,
      updatedAt: now,
    };
  }

  if (patch.action === 'rotateInvite') {
    return {
      ...game,
      inviteToken: generateOpaqueToken(12),
      updatedAt: now,
    };
  }

  if (patch.action === 'renamePlayer') {
    const clean = patch.name.trim().slice(0, 24);
    if (!clean) throw new StoreError('Player name cannot be empty.', 400);
    const idx = game.players.findIndex((p) => p.id === patch.playerId);
    if (idx === -1) throw new StoreError('Player not found.', 404);
    const nextPlayers = [...game.players];
    nextPlayers[idx] = { ...nextPlayers[idx], name: clean };
    return { ...game, players: nextPlayers, updatedAt: now };
  }

  if (patch.action === 'addPlayer') {
    assertActive(game);
    const clean = patch.name.trim().slice(0, 24);
    if (!clean) throw new StoreError('Player name cannot be empty.', 400);
    if (game.players.length >= 12) {
      throw new StoreError('Maximum 12 players per Texas table.', 400);
    }
    const newPlayer: TexasPlayer = {
      id: nextTexasPlayerId(game.players),
      name: clean,
      status: 'playing',
      finalChips: null,
      cashedOutAt: null,
    };
    const nextEntries =
      patch.initialBuyIn === false
        ? game.entries
        : [
            ...game.entries,
            {
              id: generateId('e'),
              playerId: newPlayer.id,
              type: 'buy_in' as const,
              chips: game.rules.buyInChips,
              cash: game.rules.buyInCash,
              createdAt: now,
            },
          ];
    return {
      ...game,
      players: [...game.players, newPlayer],
      entries: nextEntries,
      updatedAt: now,
    };
  }

  if (patch.action === 'addRebuy') {
    assertActive(game);
    const playerIdx = game.players.findIndex((p) => p.id === patch.playerId);
    if (playerIdx === -1) throw new StoreError('Player not found.', 404);

    let chips = game.rules.buyInChips;
    let cash = game.rules.buyInCash;
    if (typeof patch.chips === 'number' && Number.isFinite(patch.chips) && patch.chips > 0) {
      chips = patch.chips;
      cash =
        typeof patch.cash === 'number' && Number.isFinite(patch.cash) && patch.cash > 0
          ? Math.round(patch.cash * 100) / 100
          : chipsToCash(patch.chips, game.rules);
    } else if (typeof patch.cash === 'number' && Number.isFinite(patch.cash) && patch.cash > 0) {
      cash = Math.round(patch.cash * 100) / 100;
      chips = cashToChips(cash, game.rules);
    }

    const entry: TexasLedgerEntry = {
      id: generateId('e'),
      playerId: patch.playerId,
      type: 'rebuy',
      chips,
      cash,
      ...(patch.note?.trim() ? { note: patch.note.trim().slice(0, 60) } : {}),
      createdAt: now,
    };

    const nextPlayers = [...game.players];
    if (nextPlayers[playerIdx].status === 'cashed_out') {
      nextPlayers[playerIdx] = {
        ...nextPlayers[playerIdx],
        status: 'playing',
        finalChips: null,
        cashedOutAt: null,
      };
    }

    return {
      ...game,
      players: nextPlayers,
      entries: [...game.entries, entry],
      updatedAt: now,
    };
  }

  if (patch.action === 'deleteEntry') {
    assertActive(game);
    const nextEntries = game.entries.filter((e) => e.id !== patch.entryId);
    if (nextEntries.length === game.entries.length) {
      throw new StoreError('Ledger entry not found.', 404);
    }
    return {
      ...game,
      entries: nextEntries,
      updatedAt: now,
    };
  }

  if (patch.action === 'setChips') {
    assertActive(game);
    const idx = game.players.findIndex((p) => p.id === patch.playerId);
    if (idx === -1) throw new StoreError('Player not found.', 404);
    if (patch.chips !== null && (!Number.isFinite(patch.chips) || patch.chips < 0)) {
      throw new StoreError('Chip count must be a non-negative number.', 400);
    }
    const nextPlayers = [...game.players];
    const shouldCashOut = patch.chips !== null && Boolean(patch.markCashedOut);
    nextPlayers[idx] = {
      ...nextPlayers[idx],
      finalChips: patch.chips,
      status: patch.chips === null ? 'playing' : shouldCashOut ? 'cashed_out' : nextPlayers[idx].status,
      cashedOutAt: patch.chips === null ? null : shouldCashOut ? (nextPlayers[idx].cashedOutAt ?? now) : nextPlayers[idx].cashedOutAt,
    };
    return {
      ...game,
      players: nextPlayers,
      updatedAt: now,
    };
  }

  if (patch.action === 'reenterPlayer') {
    assertActive(game);
    const idx = game.players.findIndex((p) => p.id === patch.playerId);
    if (idx === -1) throw new StoreError('Player not found.', 404);
    const nextPlayers = [...game.players];
    nextPlayers[idx] = {
      ...nextPlayers[idx],
      status: 'playing',
      finalChips: null,
      cashedOutAt: null,
    };
    const nextEntries = patch.addBuyIn
      ? [
          ...game.entries,
          {
            id: generateId('e'),
            playerId: patch.playerId,
            type: 'rebuy' as const,
            chips: game.rules.buyInChips,
            cash: game.rules.buyInCash,
            createdAt: now,
          },
        ]
      : game.entries;
    return {
      ...game,
      players: nextPlayers,
      entries: nextEntries,
      updatedAt: now,
    };
  }

  if (patch.action === 'advanceDealer') {
    assertActive(game);
    const dir = patch.direction === 'prev' ? 'prev' : 'next';
    const nextDealer = getAdjacentActivePlayerId(game.players, game.dealerPlayerId, dir);
    if (!nextDealer) {
      throw new StoreError('No active players seated at the table.', 400);
    }
    const nextHand = dir === 'prev' ? Math.max(1, game.handNumber - 1) : game.handNumber + 1;
    return {
      ...game,
      dealerPlayerId: nextDealer,
      handNumber: nextHand,
      updatedAt: now,
    };
  }

  if (patch.action === 'setDealer') {
    assertActive(game);
    const player = game.players.find((p) => p.id === patch.playerId);
    if (!player) throw new StoreError('Player not found.', 404);
    if (player.status !== 'playing') {
      throw new StoreError('Cannot assign dealer button to a cashed-out player.', 400);
    }
    return {
      ...game,
      dealerPlayerId: player.id,
      updatedAt: now,
    };
  }

  if (patch.action === 'swapSeats') {
    assertActive(game);
    if (patch.playerIdA === patch.playerIdB) {
      throw new StoreError('Select two different seats to swap.', 400);
    }
    const idxA = game.players.findIndex((p) => p.id === patch.playerIdA);
    const idxB = game.players.findIndex((p) => p.id === patch.playerIdB);
    if (idxA === -1 || idxB === -1) throw new StoreError('Player not found.', 404);
    const nextPlayers = [...game.players];
    const tmp = nextPlayers[idxA];
    nextPlayers[idxA] = nextPlayers[idxB];
    nextPlayers[idxB] = tmp;
    return {
      ...game,
      players: nextPlayers,
      updatedAt: now,
    };
  }

  if (patch.action === 'shuffleSeats') {
    assertActive(game);
    const byId = new Map(game.players.map((p) => [p.id, p]));
    let nextOrder: string[];
    if (Array.isArray(patch.order)) {
      if (patch.order.length !== game.players.length) {
        throw new StoreError('Invalid seat permutation.', 400);
      }
      const seen = new Set<string>();
      for (const id of patch.order) {
        if (!byId.has(id) || seen.has(id)) {
          throw new StoreError('Invalid seat permutation.', 400);
        }
        seen.add(id);
      }
      nextOrder = patch.order;
    } else {
      nextOrder = shufflePlayerOrder(game.players.map((p) => p.id));
    }
    const nextPlayers = nextOrder.map((id) => byId.get(id)!);
    const dealerPlayerId =
      nextPlayers.find((p) => p.status === 'playing')?.id ?? nextPlayers[0]?.id ?? null;
    return {
      ...game,
      players: nextPlayers,
      dealerPlayerId,
      updatedAt: now,
    };
  }

  throw new StoreError('Unsupported Texas Hold’em action.', 400);
}

interface TexasAccessResult {
  game: TexasGameState;
  role: GameAccessRole;
  isSaved: boolean;
}

export interface TexasStore {
  listUserGames(userId: string): Promise<{ hosted: TexasGameSummary[]; saved: TexasGameSummary[] }>;
  getGameWithAccess(
    id: string,
    userId: string | null,
    inviteToken?: string | null,
  ): Promise<TexasAccessResult>;
  createGame(input: CreateTexasInput, hostUser: AuthUser): Promise<TexasGameState>;
  patchGame(
    id: string,
    patch: Exclude<TexasPatchInput, { action: 'save' | 'unsave' }>,
    actorUserId: string,
  ): Promise<TexasGameState>;
  saveGameForUser(
    userId: string,
    gameId: string,
    inviteToken?: string | null,
  ): Promise<TexasAccessResult>;
  unsaveGameForUser(userId: string, gameId: string): Promise<void>;
  deleteGame(id: string, actorUserId: string): Promise<boolean>;
}

interface TexasMemoryBucket {
  games: Map<string, TexasGameState>;
  userGames: Map<string, Set<string>>;
  userSaved: Map<string, Set<string>>;
}

function getMemoryBucket(): TexasMemoryBucket {
  const g = globalThis as typeof globalThis & { __texasMemoryBucket?: TexasMemoryBucket };
  if (!g.__texasMemoryBucket) {
    g.__texasMemoryBucket = {
      games: new Map(),
      userGames: new Map(),
      userSaved: new Map(),
    };
  }
  return g.__texasMemoryBucket;
}

function getOrCreateSet(map: Map<string, Set<string>>, key: string): Set<string> {
  let set = map.get(key);
  if (!set) {
    set = new Set();
    map.set(key, set);
  }
  return set;
}

class MemoryTexasStore implements TexasStore {
  async listUserGames(userId: string) {
    const bucket = getMemoryBucket();
    const hostedIds = Array.from(bucket.userGames.get(userId) ?? []);
    const savedIds = Array.from(bucket.userSaved.get(userId) ?? []);

    const hosted = hostedIds
      .map((id) => bucket.games.get(id))
      .filter((g): g is TexasGameState => Boolean(g && g.hostUserId === userId))
      .map((g) => toTexasSummary(normalizeTexasGame(g), 'host'))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    const saved = savedIds
      .map((id) => bucket.games.get(id))
      .filter((g): g is TexasGameState => Boolean(g && g.hostUserId !== userId))
      .map((g) => toTexasSummary(normalizeTexasGame(g), 'viewer'))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    return { hosted, saved };
  }

  async getGameWithAccess(id: string, userId: string | null, inviteToken?: string | null) {
    const bucket = getMemoryBucket();
    const raw = bucket.games.get(id);
    if (!raw) throw new StoreError('Texas table not found.', 404);
    const game = normalizeTexasGame(raw);

    if (userId && game.hostUserId === userId) {
      return { game, role: 'host' as const, isSaved: false };
    }
    if (userId && bucket.userSaved.get(userId)?.has(id)) {
      return { game: sanitizeForViewer(game, 'viewer'), role: 'viewer' as const, isSaved: true };
    }
    if (inviteMatches(game, inviteToken)) {
      return { game: sanitizeForViewer(game, 'viewer'), role: 'viewer' as const, isSaved: false };
    }
    if (userId && (await getStore().store.areFriends(game.hostUserId, userId))) {
      return { game: sanitizeForViewer(game, 'viewer'), role: 'viewer' as const, isSaved: false };
    }
    throw new StoreError('Private table. Sign in or use an invite link.', userId ? 403 : 401);
  }

  async createGame(input: CreateTexasInput, hostUser: AuthUser) {
    const game = buildInitialTexasGame(input, hostUser);
    const bucket = getMemoryBucket();
    bucket.games.set(game.id, game);
    getOrCreateSet(bucket.userGames, hostUser.id).add(game.id);
    return game;
  }

  async patchGame(
    id: string,
    patch: Exclude<TexasPatchInput, { action: 'save' | 'unsave' }>,
    actorUserId: string,
  ) {
    const bucket = getMemoryBucket();
    const existing = bucket.games.get(id);
    if (!existing) throw new StoreError('Texas table not found.', 404);
    assertHost(existing, actorUserId);
    const updated = applyTexasPatch(existing, patch);
    bucket.games.set(id, updated);
    return updated;
  }

  async saveGameForUser(userId: string, gameId: string, inviteToken?: string | null) {
    const access = await this.getGameWithAccess(gameId, userId, inviteToken);
    if (access.role === 'host') return access;
    getOrCreateSet(getMemoryBucket().userSaved, userId).add(gameId);
    return { ...access, isSaved: true };
  }

  async unsaveGameForUser(userId: string, gameId: string) {
    getMemoryBucket().userSaved.get(userId)?.delete(gameId);
  }

  async deleteGame(id: string, actorUserId: string) {
    const bucket = getMemoryBucket();
    const existing = bucket.games.get(id);
    if (!existing) return false;
    assertHost(existing, actorUserId);
    bucket.games.delete(id);
    bucket.userGames.get(existing.hostUserId)?.delete(id);
    return true;
  }
}

let cachedTxRedis: Redis | null = null;
let cachedTxRedisKey: string | null = null;

function getRedisClient(url: string, token: string): Redis {
  const key = `${url}|${token}`;
  if (!cachedTxRedis || cachedTxRedisKey !== key) {
    cachedTxRedis = new Redis({ url, token });
    cachedTxRedisKey = key;
  }
  return cachedTxRedis;
}

class UpstashTexasStore implements TexasStore {
  constructor(private readonly redis: Redis) {}

  private async saveGame(game: TexasGameState): Promise<TexasGameState> {
    const pipe = this.redis.pipeline();
    pipe.set(gameKey(game.id), game);
    pipe.zadd(userGamesKey(game.hostUserId), {
      score: Date.parse(game.updatedAt) || Date.now(),
      member: game.id,
    });
    await pipe.exec();
    return game;
  }

  async listUserGames(userId: string) {
    const [hostedIds, savedIds] = await Promise.all([
      this.redis.zrange<string[]>(userGamesKey(userId), 0, 199, { rev: true }),
      this.redis.zrange<string[]>(userSavedKey(userId), 0, 199, { rev: true }),
    ]);

    const hostedRaw = hostedIds.length
      ? await this.redis.mget<Array<TexasGameState | null>>(...hostedIds.map(gameKey))
      : [];
    const savedRaw = savedIds.length
      ? await this.redis.mget<Array<TexasGameState | null>>(...savedIds.map(gameKey))
      : [];

    const hosted = hostedRaw
      .filter((g): g is TexasGameState => Boolean(g && g.hostUserId === userId))
      .map((g) => toTexasSummary(normalizeTexasGame(g), 'host'));

    const saved = savedRaw
      .filter((g): g is TexasGameState => Boolean(g && g.hostUserId !== userId))
      .map((g) => toTexasSummary(normalizeTexasGame(g), 'viewer'));

    return { hosted, saved };
  }

  async getGameWithAccess(id: string, userId: string | null, inviteToken?: string | null) {
    const raw = await this.redis.get<TexasGameState>(gameKey(id));
    if (!raw) throw new StoreError('Texas table not found.', 404);
    const game = normalizeTexasGame(raw);

    if (userId && game.hostUserId === userId) {
      return { game, role: 'host' as const, isSaved: false };
    }
    if (userId) {
      const [savedScore, isFriend] = await Promise.all([
        this.redis.zscore(userSavedKey(userId), id),
        getStore().store.areFriends(game.hostUserId, userId),
      ]);
      if (savedScore !== null) {
        return { game: sanitizeForViewer(game, 'viewer'), role: 'viewer' as const, isSaved: true };
      }
      if (inviteMatches(game, inviteToken) || isFriend) {
        return { game: sanitizeForViewer(game, 'viewer'), role: 'viewer' as const, isSaved: false };
      }
    } else if (inviteMatches(game, inviteToken)) {
      return { game: sanitizeForViewer(game, 'viewer'), role: 'viewer' as const, isSaved: false };
    }
    throw new StoreError('Private table. Sign in or use an invite link.', userId ? 403 : 401);
  }

  async createGame(input: CreateTexasInput, hostUser: AuthUser) {
    const game = buildInitialTexasGame(input, hostUser);
    return this.saveGame(game);
  }

  async patchGame(
    id: string,
    patch: Exclude<TexasPatchInput, { action: 'save' | 'unsave' }>,
    actorUserId: string,
  ) {
    const existing = await this.redis.get<TexasGameState>(gameKey(id));
    if (!existing) throw new StoreError('Texas table not found.', 404);
    assertHost(existing, actorUserId);
    const updated = applyTexasPatch(existing, patch);
    return this.saveGame(updated);
  }

  async saveGameForUser(userId: string, gameId: string, inviteToken?: string | null) {
    const access = await this.getGameWithAccess(gameId, userId, inviteToken);
    if (access.role === 'host') return access;
    await this.redis.zadd(userSavedKey(userId), { score: Date.now(), member: gameId });
    return { ...access, isSaved: true };
  }

  async unsaveGameForUser(userId: string, gameId: string) {
    await this.redis.zrem(userSavedKey(userId), gameId);
  }

  async deleteGame(id: string, actorUserId: string) {
    const existing = await this.redis.get<TexasGameState>(gameKey(id));
    if (!existing) return false;
    assertHost(existing, actorUserId);
    const pipe = this.redis.pipeline();
    pipe.del(gameKey(id));
    pipe.zrem(userGamesKey(existing.hostUserId), id);
    const [deleted] = await pipe.exec<[number, number]>();
    return Number(deleted) > 0;
  }
}

export function getTexasStore(): { store: TexasStore; backend: StorageBackend } {
  const creds = getUpstashCredentials();
  if (creds) {
    return {
      store: new UpstashTexasStore(getRedisClient(creds.url, creds.token)),
      backend: 'upstash',
    };
  }
  return { store: new MemoryTexasStore(), backend: 'memory' };
}

export function clearTexasMemoryStoreForTests(): void {
  const bucket = getMemoryBucket();
  bucket.games.clear();
  bucket.userGames.clear();
  bucket.userSaved.clear();
}
