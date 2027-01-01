import { Redis } from '@upstash/redis';
import type {
  CreateMahjongInput,
  MahjongGameState,
  MahjongGameSummary,
  MahjongHand,
  MahjongPatchInput,
  MahjongPlayer,
} from '../../shared/mahjong.js';
import {
  DEFAULT_MAHJONG_RULES,
  computeDealerStateAfterHands,
  computeMahjongHandDeltas,
  getActiveMahjongPlayers,
  normalizeMahjongGame,
  toMahjongSummary,
  validateMahjongHandInput,
  validateMahjongRules,
} from '../../shared/mahjong.js';
import type { AuthUser, GameAccessRole, StorageBackend } from '../../shared/types.js';
import { generateOpaqueToken, timingSafeEqualStr } from './auth.js';
import { StoreError, getStore, getUpstashCredentials } from './store.js';

const gameKey = (id: string) => `mahjong:game:${id}`;
const userGamesKey = (userId: string) => `mahjong:user:${userId}:games`;
const userSavedKey = (userId: string) => `mahjong:user:${userId}:saved`;

function generateId(prefix = 'mj'): string {
  const time = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${time}${rand}`;
}

function sanitizeForViewer(game: MahjongGameState, role: GameAccessRole): MahjongGameState {
  if (role === 'host') return game;
  const { inviteToken: _ignored, ...rest } = game;
  return rest;
}

function inviteMatches(game: MahjongGameState, provided?: string | null): boolean {
  if (!provided || !game.inviteToken) return false;
  return timingSafeEqualStr(game.inviteToken, provided.trim());
}

function assertHost(game: MahjongGameState, actorUserId: string): void {
  if (!actorUserId || !game.hostUserId || game.hostUserId !== actorUserId) {
    throw new StoreError('Only the host can edit this Mahjong table.', 403);
  }
}

function assertActive(game: MahjongGameState): void {
  if (game.status === 'ended') {
    throw new StoreError('This session has ended. Reopen the table to record hands.', 400);
  }
}

export function buildInitialMahjongGame(
  input: CreateMahjongInput,
  hostUser: AuthUser,
  options?: { isLocal?: boolean },
): MahjongGameState {
  const rawNames = Array.isArray(input.playerNames) ? input.playerNames : [];
  if (rawNames.length > 12) {
    throw new StoreError('Maximum 12 players per Mahjong table.', 400);
  }
  const playerCount = Math.max(4, Math.min(12, rawNames.length || 4));
  const names = Array.from({ length: playerCount }, (_, idx) => {
    const val = rawNames[idx];
    return typeof val === 'string' && val.trim() ? val.trim().slice(0, 24) : `玩家 ${idx + 1}`;
  });

  const rules = input.rules ?? DEFAULT_MAHJONG_RULES;
  const rulesErr = validateMahjongRules(rules);
  if (rulesErr) throw new StoreError(rulesErr, 400);

  const players: MahjongPlayer[] = names.map((name, idx) =>
    idx < 4
      ? { id: `s${idx}`, name, seatIndex: idx as 0 | 1 | 2 | 3 }
      : { id: `s${idx}`, name },
  );
  const activePlayerIds: [string, string, string, string] = ['s0', 's1', 's2', 's3'];

  const now = new Date().toISOString();
  const title =
    typeof input.title === 'string' && input.title.trim()
      ? input.title.trim().slice(0, 60)
      : '廣東麻雀';

  return {
    id: generateId(options?.isLocal ? 'local_mj' : 'mj'),
    title,
    hostUserId: hostUser.id,
    hostName: hostUser.displayName,
    ...(options?.isLocal ? {} : { inviteToken: generateOpaqueToken(12) }),
    status: 'active',
    startedAt: now,
    endedAt: null,
    players,
    activePlayerIds,
    rules: {
      preset: rules.preset,
      shooterRule: rules.shooterRule,
      minFan: rules.minFan,
      maxFan: rules.maxFan,
      stakeMultiplier: rules.stakeMultiplier,
      drawKeepsDealer: Boolean(rules.drawKeepsDealer),
    },
    prevailingWind: 'east',
    dealerSeat: 0,
    dealerStreak: 0,
    hands: [],
    createdAt: now,
    updatedAt: now,
  };
}

function nextMahjongPlayerId(players: readonly MahjongPlayer[]): string {
  const existing = new Set(players.map((p) => p.id));
  let idx = players.length;
  while (existing.has(`s${idx}`)) idx += 1;
  return `s${idx}`;
}

export function applyMahjongPatch(
  rawGame: MahjongGameState,
  patch: Exclude<MahjongPatchInput, { action: 'save' | 'unsave' }>,
): MahjongGameState {
  const game = normalizeMahjongGame(rawGame);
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
    const cleanName = patch.name.trim().slice(0, 24);
    if (!cleanName) throw new StoreError('Player name cannot be empty.', 400);
    const idx = game.players.findIndex((p) => p.id === patch.playerId);
    if (idx === -1) throw new StoreError('Player not found.', 404);
    const nextPlayers = [...game.players];
    nextPlayers[idx] = { ...nextPlayers[idx], name: cleanName };
    return { ...game, players: nextPlayers, updatedAt: now };
  }

  if (patch.action === 'swapPlayer') {
    assertActive(game);
    const seatIdx = game.activePlayerIds.indexOf(patch.activePlayerId);
    if (seatIdx === -1) {
      throw new StoreError('Selected seated player is not currently active.', 400);
    }
    const benchPlayer = game.players.find((p) => p.id === patch.benchPlayerId);
    if (!benchPlayer) {
      throw new StoreError('Bench player not found.', 404);
    }
    if (game.activePlayerIds.includes(patch.benchPlayerId)) {
      throw new StoreError('Selected player is already seated.', 400);
    }
    const nextActive = [...game.activePlayerIds] as [string, string, string, string];
    nextActive[seatIdx] = patch.benchPlayerId;
    return normalizeMahjongGame({
      ...game,
      activePlayerIds: nextActive,
      updatedAt: now,
    });
  }

  if (patch.action === 'addPlayer') {
    assertActive(game);
    const cleanName = patch.name.trim().slice(0, 24);
    if (!cleanName) throw new StoreError('Player name cannot be empty.', 400);
    if (game.players.length >= 12) {
      throw new StoreError('Maximum 12 players per Mahjong table.', 400);
    }
    const newPlayer: MahjongPlayer = {
      id: nextMahjongPlayerId(game.players),
      name: cleanName,
    };
    return {
      ...game,
      players: [...game.players, newPlayer],
      updatedAt: now,
    };
  }

  if (patch.action === 'setDealer') {
    return {
      ...game,
      dealerSeat: patch.dealerSeat,
      prevailingWind: patch.prevailingWind ?? game.prevailingWind,
      dealerStreak: 0,
      updatedAt: now,
    };
  }

  if (patch.action === 'addHand') {
    assertActive(game);
    const activePlayers = getActiveMahjongPlayers(game);
    const err = validateMahjongHandInput(activePlayers, patch.hand, game.rules);
    if (err) throw new StoreError(err, 400);

    const deltas = computeMahjongHandDeltas(activePlayers, patch.hand, game.rules);
    const isWin = patch.hand.winType !== 'draw' && patch.hand.winType !== 'false_win';
    const winnerId = isWin ? patch.hand.winnerId : null;
    const winnerSeat = winnerId
      ? (activePlayers.find((p) => p.id === winnerId)?.seatIndex ?? null)
      : null;

    const newHand: MahjongHand = {
      id: generateId('h'),
      handNumber: game.hands.length + 1,
      prevailingWind: game.prevailingWind,
      dealerSeat: game.dealerSeat,
      dealerStreak: game.dealerStreak,
      winType: patch.hand.winType,
      fan: patch.hand.winType === 'draw' ? 0 : patch.hand.fan,
      winnerId,
      winnerSeat,
      loserId:
        patch.hand.winType === 'discard' ||
        patch.hand.winType === 'bao_self_draw' ||
        patch.hand.winType === 'false_win'
          ? patch.hand.loserId
          : null,
      ...(patch.hand.note?.trim() ? { note: patch.hand.note.trim().slice(0, 60) } : {}),
      deltas,
      createdAt: now,
    };

    const nextHands = [...game.hands, newHand];
    const dealerState = computeDealerStateAfterHands(game.players, nextHands, game.rules);
    return {
      ...game,
      hands: nextHands,
      ...dealerState,
      updatedAt: now,
    };
  }

  if (patch.action === 'deleteHand') {
    assertActive(game);
    if (game.hands.length === 0) return game;
    const filtered = patch.handId
      ? game.hands.filter((h) => h.id !== patch.handId)
      : game.hands.slice(0, -1);
    if (patch.handId && filtered.length === game.hands.length) {
      throw new StoreError('Hand not found.', 404);
    }
    const renumbered = filtered.map((h, idx) => ({ ...h, handNumber: idx + 1 }));
    const dealerState = computeDealerStateAfterHands(game.players, renumbered, game.rules);
    return {
      ...game,
      hands: renumbered,
      ...dealerState,
      updatedAt: now,
    };
  }

  if (patch.action === 'resetHands') {
    assertActive(game);
    return {
      ...game,
      hands: [],
      prevailingWind: 'east',
      dealerSeat: 0,
      dealerStreak: 0,
      updatedAt: now,
    };
  }

  throw new StoreError('Unsupported Mahjong action.', 400);
}

interface MahjongAccessResult {
  game: MahjongGameState;
  role: GameAccessRole;
  isSaved: boolean;
}

export interface MahjongStore {
  listUserGames(userId: string): Promise<{ hosted: MahjongGameSummary[]; saved: MahjongGameSummary[] }>;
  getGameWithAccess(id: string, userId: string | null, inviteToken?: string | null): Promise<MahjongAccessResult>;
  createGame(input: CreateMahjongInput, hostUser: AuthUser): Promise<MahjongGameState>;
  patchGame(
    id: string,
    patch: Exclude<MahjongPatchInput, { action: 'save' | 'unsave' }>,
    actorUserId: string,
  ): Promise<MahjongGameState>;
  saveGameForUser(userId: string, gameId: string, inviteToken?: string | null): Promise<MahjongAccessResult>;
  unsaveGameForUser(userId: string, gameId: string): Promise<void>;
  deleteGame(id: string, actorUserId: string): Promise<boolean>;
}

interface MahjongMemoryBucket {
  games: Map<string, MahjongGameState>;
  userGames: Map<string, Set<string>>;
  userSaved: Map<string, Set<string>>;
}

function getMemoryBucket(): MahjongMemoryBucket {
  const g = globalThis as typeof globalThis & { __mahjongMemoryBucket?: MahjongMemoryBucket };
  if (!g.__mahjongMemoryBucket) {
    g.__mahjongMemoryBucket = {
      games: new Map(),
      userGames: new Map(),
      userSaved: new Map(),
    };
  }
  return g.__mahjongMemoryBucket;
}

function getOrCreateSet(map: Map<string, Set<string>>, key: string): Set<string> {
  let set = map.get(key);
  if (!set) {
    set = new Set();
    map.set(key, set);
  }
  return set;
}

class MemoryMahjongStore implements MahjongStore {
  async listUserGames(userId: string) {
    const bucket = getMemoryBucket();
    const hostedIds = Array.from(bucket.userGames.get(userId) ?? []);
    const savedIds = Array.from(bucket.userSaved.get(userId) ?? []);

    const hosted = hostedIds
      .map((id) => bucket.games.get(id))
      .filter((g): g is MahjongGameState => Boolean(g && g.hostUserId === userId))
      .map((g) => toMahjongSummary(normalizeMahjongGame(g), 'host'))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    const saved = savedIds
      .map((id) => bucket.games.get(id))
      .filter((g): g is MahjongGameState => Boolean(g && g.hostUserId !== userId))
      .map((g) => toMahjongSummary(normalizeMahjongGame(g), 'viewer'))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    return { hosted, saved };
  }

  async getGameWithAccess(id: string, userId: string | null, inviteToken?: string | null) {
    const bucket = getMemoryBucket();
    const raw = bucket.games.get(id);
    if (!raw) throw new StoreError('Mahjong table not found.', 404);
    const game = normalizeMahjongGame(raw);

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

  async createGame(input: CreateMahjongInput, hostUser: AuthUser) {
    const game = buildInitialMahjongGame(input, hostUser);
    const bucket = getMemoryBucket();
    bucket.games.set(game.id, game);
    getOrCreateSet(bucket.userGames, hostUser.id).add(game.id);
    return game;
  }

  async patchGame(
    id: string,
    patch: Exclude<MahjongPatchInput, { action: 'save' | 'unsave' }>,
    actorUserId: string,
  ) {
    const bucket = getMemoryBucket();
    const existing = bucket.games.get(id);
    if (!existing) throw new StoreError('Mahjong table not found.', 404);
    assertHost(existing, actorUserId);
    const updated = applyMahjongPatch(existing, patch);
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

let cachedMjRedis: Redis | null = null;
let cachedMjRedisKey: string | null = null;

function getRedisClient(url: string, token: string): Redis {
  const key = `${url}|${token}`;
  if (!cachedMjRedis || cachedMjRedisKey !== key) {
    cachedMjRedis = new Redis({ url, token });
    cachedMjRedisKey = key;
  }
  return cachedMjRedis;
}

class UpstashMahjongStore implements MahjongStore {
  constructor(private readonly redis: Redis) {}

  private async saveGame(game: MahjongGameState): Promise<MahjongGameState> {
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
      ? await this.redis.mget<Array<MahjongGameState | null>>(...hostedIds.map(gameKey))
      : [];
    const savedRaw = savedIds.length
      ? await this.redis.mget<Array<MahjongGameState | null>>(...savedIds.map(gameKey))
      : [];

    const hosted = hostedRaw
      .filter((g): g is MahjongGameState => Boolean(g && g.hostUserId === userId))
      .map((g) => toMahjongSummary(normalizeMahjongGame(g), 'host'));

    const saved = savedRaw
      .filter((g): g is MahjongGameState => Boolean(g && g.hostUserId !== userId))
      .map((g) => toMahjongSummary(normalizeMahjongGame(g), 'viewer'));

    return { hosted, saved };
  }

  async getGameWithAccess(id: string, userId: string | null, inviteToken?: string | null) {
    const raw = await this.redis.get<MahjongGameState>(gameKey(id));
    if (!raw) throw new StoreError('Mahjong table not found.', 404);
    const game = normalizeMahjongGame(raw);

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

  async createGame(input: CreateMahjongInput, hostUser: AuthUser) {
    const game = buildInitialMahjongGame(input, hostUser);
    return this.saveGame(game);
  }

  async patchGame(
    id: string,
    patch: Exclude<MahjongPatchInput, { action: 'save' | 'unsave' }>,
    actorUserId: string,
  ) {
    const existing = await this.redis.get<MahjongGameState>(gameKey(id));
    if (!existing) throw new StoreError('Mahjong table not found.', 404);
    assertHost(existing, actorUserId);
    const updated = applyMahjongPatch(existing, patch);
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
    const existing = await this.redis.get<MahjongGameState>(gameKey(id));
    if (!existing) return false;
    assertHost(existing, actorUserId);
    const pipe = this.redis.pipeline();
    pipe.del(gameKey(id));
    pipe.zrem(userGamesKey(existing.hostUserId), id);
    const [deleted] = await pipe.exec<[number, number]>();
    return Number(deleted) > 0;
  }
}

export function getMahjongStore(): { store: MahjongStore; backend: StorageBackend } {
  const creds = getUpstashCredentials();
  if (creds) {
    return {
      store: new UpstashMahjongStore(getRedisClient(creds.url, creds.token)),
      backend: 'upstash',
    };
  }
  return { store: new MemoryMahjongStore(), backend: 'memory' };
}

export function clearMahjongMemoryStoreForTests(): void {
  const bucket = getMemoryBucket();
  bucket.games.clear();
  bucket.userGames.clear();
  bucket.userSaved.clear();
}
