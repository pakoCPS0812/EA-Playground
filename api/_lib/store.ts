import { Redis } from '@upstash/redis';
import type {
  AdminUserRecord,
  AuthUser,
  CreateGameInput,
  FriendProfile,
  GameAccessRole,
  GameState,
  GameSummary,
  Player,
  RoundCell,
  RoundEntry,
  SettleRequest,
  StorageBackend,
  UpdateGameInput,
} from '../../shared/types.js';
import {
  DEFAULT_RULES,
  applyAmountSettlement,
  clampRoundsSettlement,
  getLastManTieRule,
  getRoundCellEffective,
  getRoundTiedMaxPlayerIds,
  getScoringMode,
  validateRoundEntries,
  validateRules,
} from '../../shared/scoring.js';
import {
  SESSION_TTL_SECONDS,
  generateOpaqueToken,
  hashPassword,
  isEnvAdmin,
  isValidUsername,
  normalizeUsername,
  timingSafeEqualStr,
  verifyPassword,
} from './auth.js';

const GAME_TTL_SECONDS = 60 * 60 * 24 * 90; // 90 days sliding TTL
const MAX_GAMES_PER_LIST = 50;
const AUTH_RATE_LIMIT_WINDOW_SECONDS = 60;
const AUTH_RATE_LIMIT_MAX = 25;

// Redis key builders
const USERS_ALL_KEY = 'bigtwo:users:all';
const gameKey = (id: string) => `bigtwo:game:${id}`;
const userKey = (id: string) => `bigtwo:user:${id}`;
const usernameKey = (normalized: string) => `bigtwo:username:${normalized}`;
const sessionKey = (token: string) => `bigtwo:session:${token}`;
const userSessionsKey = (userId: string) => `bigtwo:user:${userId}:sessions`;
const userGamesKey = (userId: string) => `bigtwo:user:${userId}:games`;
const userSavedKey = (userId: string) => `bigtwo:user:${userId}:saved`;
const userFriendsKey = (userId: string) => `bigtwo:user:${userId}:friends`;
const userFriendReqInKey = (userId: string) => `bigtwo:user:${userId}:friend_requests`;
const userFriendReqOutKey = (userId: string) => `bigtwo:user:${userId}:friend_outgoing`;
const rateLimitKey = (ip: string) => `bigtwo:ratelimit:auth:${ip}`;

export interface StoredUser {
  id: string;
  username: string;
  normalizedUsername: string;
  displayName: string;
  passwordHash: string;
  isAdmin: boolean;
  createdAt: string;
}

interface StoredSession {
  userId: string;
  createdAt: string;
}

function toAuthUser(user: StoredUser): AuthUser {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    isAdmin: user.isAdmin || isEnvAdmin(user.normalizedUsername),
  };
}

function generateId(prefix = ''): string {
  const random = Math.random().toString(36).slice(2, 8);
  const time = Date.now().toString(36).slice(-4);
  return prefix ? `${prefix}_${time}${random}` : `${time}${random}`;
}

function normalizeGame(raw: GameState): GameState {
  return {
    ...raw,
    hostUserId: raw.hostUserId ?? '',
    hostName: raw.hostName ?? '',
    status: raw.status ?? 'active',
    startedAt: raw.startedAt ?? raw.createdAt,
    endedAt: raw.endedAt ?? null,
  };
}

function stripInviteToken(game: GameState): GameState {
  const copy = { ...game };
  delete copy.inviteToken;
  return copy;
}

function toSummary(raw: GameState, role: GameAccessRole): GameSummary {
  const game = normalizeGame(raw);
  return {
    id: game.id,
    title: game.title,
    hostUserId: game.hostUserId,
    hostName: game.hostName,
    role,
    status: game.status,
    startedAt: game.startedAt,
    endedAt: game.endedAt,
    playerNames: game.players.map((p) => p.name),
    totalPlayers: game.players.length,
    roundCount: game.rounds.length,
    rules: game.rules,
    updatedAt: game.updatedAt,
  };
}

function sortGamesActiveFirst(summaries: GameSummary[]): GameSummary[] {
  return [...summaries].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
    return a.updatedAt < b.updatedAt ? 1 : -1;
  });
}

export class StoreError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export interface SettleResult {
  game: GameState;
  settledNow: number;
  affectedRounds: number;
}

export interface GameAccessResult {
  game: GameState;
  role: GameAccessRole;
  isSaved: boolean;
}

export interface GameStore {
  // Auth & Users
  checkAuthRateLimit(ip: string): Promise<void>;
  registerUser(input: {
    username: string;
    displayName?: string;
    password: string;
  }): Promise<{ user: AuthUser; sessionToken: string }>;
  loginUser(input: {
    username: string;
    password: string;
  }): Promise<{ user: AuthUser; sessionToken: string }>;
  getSessionUser(sessionToken: string): Promise<AuthUser | null>;
  deleteSession(sessionToken: string): Promise<void>;

  // Admin
  listAllUsers(): Promise<AdminUserRecord[]>;
  adminResetPassword(targetUserId: string, newPassword: string): Promise<AdminUserRecord>;
  adminSetUserRole(
    actorUserId: string,
    targetUserId: string,
    isAdmin: boolean,
  ): Promise<AdminUserRecord>;
  adminResetAllGames(): Promise<{ deletedGames: number; deletedKeys: number }>;

  // Friends
  listFriendsData(userId: string): Promise<{
    friends: FriendProfile[];
    incoming: AuthUser[];
    outgoing: AuthUser[];
  }>;
  sendFriendRequest(
    fromUserId: string,
    targetUsername: string,
  ): Promise<{ autoAccepted: boolean; target: AuthUser }>;
  respondFriendRequest(
    userId: string,
    requesterId: string,
    accept: boolean,
  ): Promise<void>;
  removeFriendOrRequest(userId: string, otherUserId: string): Promise<void>;
  areFriends(userA: string, userB: string): Promise<boolean>;
  listFriendGames(
    viewerUserId: string,
    friendUserId: string,
  ): Promise<{ friend: { id: string; username: string; displayName: string }; games: GameSummary[] }>;

  // Games
  listUserGames(userId: string): Promise<{ hosted: GameSummary[]; saved: GameSummary[] }>;
  getGameWithAccess(
    gameId: string,
    userId: string | null,
    inviteToken?: string | null,
  ): Promise<GameAccessResult>;
  createGame(input: CreateGameInput, hostUser: AuthUser): Promise<GameState>;
  saveGameForUser(
    userId: string,
    gameId: string,
    inviteToken?: string | null,
  ): Promise<GameAccessResult>;
  unsaveGameForUser(userId: string, gameId: string): Promise<void>;
  updateGame(id: string, patch: UpdateGameInput, actorUserId: string): Promise<GameState>;
  addRound(
    id: string,
    entries: Record<string, number>,
    actorUserId: string,
    tieBreak?: { lastManLoserId?: string | null; tieBreakDraw?: Record<string, string> | null },
  ): Promise<GameState>;
  updateRound(
    id: string,
    roundId: string,
    entries: Record<string, number>,
    actorUserId: string,
    tieBreak?: { lastManLoserId?: string | null; tieBreakDraw?: Record<string, string> | null },
  ): Promise<GameState>;
  deleteRound(id: string, actorUserId: string, roundId?: string): Promise<GameState>;
  settleGame(id: string, req: SettleRequest, actorUserId: string): Promise<SettleResult>;
  resetRounds(id: string, actorUserId: string): Promise<GameState>;
  deleteGame(id: string, actorUserId: string): Promise<boolean>;
}

// ── Shared pure helpers ──────────────────────────────────────────────────────
function validateCredentialsInput(username: string, password: string): {
  cleanUsername: string;
  normalized: string;
} {
  const cleanUsername = typeof username === 'string' ? username.trim() : '';
  if (!isValidUsername(cleanUsername)) {
    throw new StoreError('Username must be 3–48 characters (letters, numbers, . _ @ + -).', 400);
  }
  if (typeof password !== 'string' || password.length < 6) {
    throw new StoreError('Password must be at least 6 characters.', 400);
  }
  if (password.length > 128) {
    throw new StoreError('Password is too long.', 400);
  }
  return { cleanUsername, normalized: normalizeUsername(cleanUsername) };
}

function assertHost(game: GameState, actorUserId: string): void {
  if (!actorUserId || !game.hostUserId || game.hostUserId !== actorUserId) {
    throw new StoreError('Only the host can edit this game.', 403);
  }
}

function assertActiveForRounds(game: GameState): void {
  if (game.status === 'ended') {
    throw new StoreError('This session has ended. Reopen the table to edit rounds.', 400);
  }
}

function buildInitialGame(input: CreateGameInput, hostUser: AuthUser): GameState {
  const rawNames = Array.isArray(input.playerNames) ? input.playerNames : [];
  const cleanedNames = rawNames.map((n, i) =>
    typeof n === 'string' && n.trim() ? n.trim().slice(0, 24) : `Player ${i + 1}`,
  );

  if (cleanedNames.length < 4) {
    throw new StoreError('At least 4 players are required to start a 鋤大Dee game.', 400);
  }
  if (cleanedNames.length > 12) {
    throw new StoreError('Maximum 12 players per game.', 400);
  }

  const rules = input.rules ?? DEFAULT_RULES;
  const rulesErr = validateRules(rules);
  if (rulesErr) throw new StoreError(rulesErr, 400);

  const players: Player[] = cleanedNames.map((name, idx) => ({
    id: `p${idx + 1}_${Math.random().toString(36).slice(2, 5)}`,
    name,
  }));

  const now = new Date().toISOString();
  const title =
    typeof input.title === 'string' && input.title.trim()
      ? input.title.trim().slice(0, 60)
      : '鋤大Dee Night';

  return {
    id: generateId(),
    title,
    hostUserId: hostUser.id,
    hostName: hostUser.displayName,
    inviteToken: generateOpaqueToken(12),
    status: 'active',
    startedAt: now,
    endedAt: null,
    players,
    activePlayerIds: [players[0].id, players[1].id, players[2].id, players[3].id],
    rules: {
      enabled: rules.enabled,
      doubleAt: rules.doubleAt,
      tripleAt: rules.tripleAt,
      scoringMode: getScoringMode(rules),
      lastManTieRule: getLastManTieRule(rules),
    },
    rounds: [],
    createdAt: now,
    updatedAt: now,
  };
}

function applyGamePatch(raw: GameState, patch: UpdateGameInput): GameState {
  const game = normalizeGame(raw);
  const now = new Date().toISOString();

  const next: GameState = {
    ...game,
    players: [...game.players],
    activePlayerIds: [...game.activePlayerIds] as [string, string, string, string],
    rules: { ...game.rules },
    rounds: game.rounds,
    updatedAt: now,
  };

  if (patch.endSession) {
    next.status = 'ended';
    next.endedAt = game.endedAt ?? now;
  } else if (patch.reopenSession) {
    next.status = 'active';
    next.endedAt = null;
  }

  if (patch.rotateInvite) {
    next.inviteToken = generateOpaqueToken(12);
  }

  if (typeof patch.title === 'string') {
    const trimmed = patch.title.trim().slice(0, 60);
    if (!trimmed) throw new StoreError('Game title cannot be empty.', 400);
    next.title = trimmed;
  }

  if (patch.renamePlayer) {
    const { playerId, name } = patch.renamePlayer;
    const trimmed = typeof name === 'string' ? name.trim().slice(0, 24) : '';
    if (!trimmed) throw new StoreError('Player name cannot be empty.', 400);
    const idx = next.players.findIndex((p) => p.id === playerId);
    if (idx === -1) throw new StoreError('Player not found.', 404);
    next.players[idx] = { ...next.players[idx], name: trimmed };
  }

  if (patch.addPlayer) {
    assertActiveForRounds(next);
    const trimmed =
      typeof patch.addPlayer.name === 'string' ? patch.addPlayer.name.trim().slice(0, 24) : '';
    if (!trimmed) throw new StoreError('Player name cannot be empty.', 400);
    if (next.players.length >= 12) throw new StoreError('Maximum 12 players per game.', 400);
    next.players.push({
      id: `p${next.players.length + 1}_${Math.random().toString(36).slice(2, 5)}`,
      name: trimmed,
    });
  }

  if (patch.swapPlayer) {
    assertActiveForRounds(next);
    const { activePlayerId, benchPlayerId } = patch.swapPlayer;
    const seatIndex = next.activePlayerIds.indexOf(activePlayerId);
    if (seatIndex === -1) {
      throw new StoreError('The player to sub out is not currently seated.', 400);
    }
    const benchExists = next.players.some((p) => p.id === benchPlayerId);
    if (!benchExists) {
      throw new StoreError('The replacement player was not found in this game.', 404);
    }
    if (next.activePlayerIds.includes(benchPlayerId)) {
      throw new StoreError('The replacement player is already seated.', 400);
    }
    next.activePlayerIds[seatIndex] = benchPlayerId;
  }

  if (patch.rules) {
    const rulesErr = validateRules(patch.rules);
    if (rulesErr) throw new StoreError(rulesErr, 400);
    next.rules = {
      enabled: patch.rules.enabled,
      doubleAt: patch.rules.doubleAt,
      tripleAt: patch.rules.tripleAt,
      scoringMode: getScoringMode(patch.rules),
      lastManTieRule: getLastManTieRule(patch.rules),
    };
    next.rounds = clampRoundsSettlement(next.rounds, next.rules);
  }

  return next;
}

function sanitizeTieBreakDraw(
  draw: Record<string, string> | null | undefined,
  tiedIds: readonly string[],
): Record<string, string> | undefined {
  if (!draw || typeof draw !== 'object') return undefined;
  const cleaned: Record<string, string> = {};
  for (const id of tiedIds) {
    const val = draw[id];
    if (typeof val === 'string' && val.trim().length > 0) {
      cleaned[id] = val.trim().slice(0, 8);
    }
  }
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

function applyAddRound(
  raw: GameState,
  entries: Record<string, number>,
  tieBreak?: { lastManLoserId?: string | null; tieBreakDraw?: Record<string, string> | null },
): GameState {
  const game = normalizeGame(raw);
  assertActiveForRounds(game);
  const err = validateRoundEntries(entries, game.activePlayerIds);
  if (err) throw new StoreError(err, 400);

  const tiedIds = getRoundTiedMaxPlayerIds(entries);
  let lastManLoserId: string | undefined;
  let tieBreakDraw: Record<string, string> | undefined;

  if (getScoringMode(game.rules) === 'last_man_losing' && tiedIds.length > 1) {
    if (tieBreak?.lastManLoserId) {
      if (!tiedIds.includes(tieBreak.lastManLoserId)) {
        throw new StoreError('Tie-break loser must be one of the tied players.', 400);
      }
      lastManLoserId = tieBreak.lastManLoserId;
      tieBreakDraw = sanitizeTieBreakDraw(tieBreak.tieBreakDraw, tiedIds);
    }
  }

  const cellEntries: Record<string, RoundCell> = {};
  for (const playerId of game.activePlayerIds) {
    cellEntries[playerId] = { cards: entries[playerId], settledPoints: 0 };
  }

  const newRound: RoundEntry = {
    id: generateId('r'),
    roundNumber: game.rounds.length + 1,
    entries: cellEntries,
    ...(lastManLoserId ? { lastManLoserId } : {}),
    ...(tieBreakDraw ? { tieBreakDraw } : {}),
    createdAt: new Date().toISOString(),
  };

  return {
    ...game,
    rounds: [...game.rounds, newRound],
    updatedAt: new Date().toISOString(),
  };
}

function applyUpdateRound(
  raw: GameState,
  roundId: string,
  entries: Record<string, number>,
  tieBreak?: { lastManLoserId?: string | null; tieBreakDraw?: Record<string, string> | null },
): GameState {
  const game = normalizeGame(raw);
  assertActiveForRounds(game);
  const roundIndex = game.rounds.findIndex((r) => r.id === roundId);
  if (roundIndex === -1) throw new StoreError('Round not found.', 404);

  const existingRound = game.rounds[roundIndex];
  const originalPlayerIds = Object.keys(existingRound.entries);
  const err = validateRoundEntries(entries, originalPlayerIds);
  if (err) throw new StoreError(err, 400);

  const draftEntries: Record<string, RoundCell> = {};
  for (const playerId of originalPlayerIds) {
    draftEntries[playerId] = {
      cards: entries[playerId],
      settledPoints: existingRound.entries[playerId].settledPoints,
    };
  }

  const tiedIds = getRoundTiedMaxPlayerIds(entries);
  let nextLoserId: string | undefined;
  let nextDraw: Record<string, string> | undefined;
  if (getScoringMode(game.rules) === 'last_man_losing' && tiedIds.length > 1) {
    const candidate =
      tieBreak?.lastManLoserId !== undefined
        ? tieBreak.lastManLoserId
        : existingRound.lastManLoserId;
    if (candidate && tiedIds.includes(candidate)) {
      nextLoserId = candidate;
      const drawSource =
        tieBreak?.tieBreakDraw !== undefined
          ? tieBreak.tieBreakDraw
          : existingRound.tieBreakDraw;
      nextDraw = sanitizeTieBreakDraw(drawSource, tiedIds);
    }
  }

  const nextEntries: Record<string, RoundCell> = {};
  for (const playerId of originalPlayerIds) {
    const newCards = draftEntries[playerId].cards;
    const oldSettled = draftEntries[playerId].settledPoints;
    const newEffective = getRoundCellEffective(
      { entries: draftEntries, lastManLoserId: nextLoserId },
      playerId,
      game.rules,
    );
    nextEntries[playerId] = {
      cards: newCards,
      settledPoints: Math.min(Math.max(0, oldSettled), newEffective),
    };
  }

  const nextRounds = [...game.rounds];
  nextRounds[roundIndex] = {
    id: existingRound.id,
    roundNumber: existingRound.roundNumber,
    entries: nextEntries,
    ...(nextLoserId ? { lastManLoserId: nextLoserId } : {}),
    ...(nextDraw ? { tieBreakDraw: nextDraw } : {}),
    createdAt: existingRound.createdAt,
    updatedAt: new Date().toISOString(),
  };

  return {
    ...game,
    rounds: nextRounds,
    updatedAt: new Date().toISOString(),
  };
}

function applyDeleteRound(raw: GameState, roundId?: string): GameState {
  const game = normalizeGame(raw);
  assertActiveForRounds(game);
  if (game.rounds.length === 0) return game;

  let nextRounds: RoundEntry[];
  if (roundId) {
    nextRounds = game.rounds.filter((r) => r.id !== roundId);
    if (nextRounds.length === game.rounds.length) {
      throw new StoreError('Round not found.', 404);
    }
  } else {
    nextRounds = game.rounds.slice(0, -1);
  }

  const renumbered = nextRounds.map((round, idx) => ({
    ...round,
    roundNumber: idx + 1,
  }));

  return {
    ...game,
    rounds: renumbered,
    updatedAt: new Date().toISOString(),
  };
}

function applySettle(raw: GameState, req: SettleRequest): SettleResult {
  const game = normalizeGame(raw);
  if (req.mode === 'cells') {
    if (!Array.isArray(req.changes) || req.changes.length === 0) {
      throw new StoreError('No cells selected to settle.', 400);
    }

    const changeMap = new Map<string, boolean>();
    for (const ch of req.changes) {
      changeMap.set(`${ch.roundId}:${ch.playerId}`, Boolean(ch.settled));
    }

    let settledNow = 0;
    const touchedRounds = new Set<string>();

    const nextRounds = game.rounds.map((round) => {
      let modified = false;
      const nextEntries: Record<string, RoundCell> = { ...round.entries };

      for (const [playerId, cell] of Object.entries(round.entries)) {
        const key = `${round.id}:${playerId}`;
        if (!changeMap.has(key)) continue;

        const targetSettled = changeMap.get(key)!;
        const effective = getRoundCellEffective(round, playerId, game.rules);
        const newSettled = targetSettled ? effective : 0;

        if (newSettled !== cell.settledPoints) {
          settledNow += newSettled - cell.settledPoints;
          nextEntries[playerId] = { cards: cell.cards, settledPoints: newSettled };
          modified = true;
          touchedRounds.add(round.id);
        }
      }

      return modified
        ? { ...round, entries: nextEntries, updatedAt: new Date().toISOString() }
        : round;
    });

    return {
      game: { ...game, rounds: nextRounds, updatedAt: new Date().toISOString() },
      settledNow,
      affectedRounds: touchedRounds.size,
    };
  }

  if (req.mode === 'amount') {
    if (!game.players.some((p) => p.id === req.playerId)) {
      throw new StoreError('Player not found.', 404);
    }
    if (typeof req.amount !== 'number' || !Number.isInteger(req.amount) || req.amount <= 0) {
      throw new StoreError('Settlement amount must be a positive integer.', 400);
    }

    const result = applyAmountSettlement(game.rounds, req.playerId, req.amount, game.rules);
    return {
      game: { ...game, rounds: result.rounds, updatedAt: new Date().toISOString() },
      settledNow: result.settledNow,
      affectedRounds: result.affectedRounds,
    };
  }

  if (req.mode === 'player_all') {
    if (!game.players.some((p) => p.id === req.playerId)) {
      throw new StoreError('Player not found.', 404);
    }

    let settledNow = 0;
    let affectedRounds = 0;

    const nextRounds = game.rounds.map((round) => {
      const cell = round.entries[req.playerId];
      if (!cell) return round;
      const effective = getRoundCellEffective(round, req.playerId, game.rules);
      const diff = effective - cell.settledPoints;
      if (diff <= 0) return round;

      settledNow += diff;
      affectedRounds += 1;
      return {
        ...round,
        entries: {
          ...round.entries,
          [req.playerId]: { cards: cell.cards, settledPoints: effective },
        },
        updatedAt: new Date().toISOString(),
      };
    });

    return {
      game: { ...game, rounds: nextRounds, updatedAt: new Date().toISOString() },
      settledNow,
      affectedRounds,
    };
  }

  throw new StoreError('Invalid settlement mode.', 400);
}

function inviteTokenMatches(game: GameState, provided?: string | null): boolean {
  if (!provided || !game.inviteToken) return false;
  return timingSafeEqualStr(game.inviteToken, provided.trim());
}

// ── In-Memory Fallback Store ─────────────────────────────────────────────────
interface MemoryBucket {
  games: Map<string, GameState>;
  users: Map<string, StoredUser>;
  usernames: Map<string, string>; // normalized -> userId
  sessions: Map<string, StoredSession>;
  userSessions: Map<string, Set<string>>;
  userGames: Map<string, Set<string>>;
  userSaved: Map<string, Set<string>>;
  friends: Map<string, Set<string>>;
  friendReqIn: Map<string, Set<string>>;
  friendReqOut: Map<string, Set<string>>;
  rateLimits: Map<string, { count: number; resetAt: number }>;
}

const globalForMemory = globalThis as typeof globalThis & {
  __bigTwoMemoryStoreV2?: MemoryBucket;
};

function getMemoryBucket(): MemoryBucket {
  if (!globalForMemory.__bigTwoMemoryStoreV2) {
    globalForMemory.__bigTwoMemoryStoreV2 = {
      games: new Map(),
      users: new Map(),
      usernames: new Map(),
      sessions: new Map(),
      userSessions: new Map(),
      userGames: new Map(),
      userSaved: new Map(),
      friends: new Map(),
      friendReqIn: new Map(),
      friendReqOut: new Map(),
      rateLimits: new Map(),
    };
  }
  return globalForMemory.__bigTwoMemoryStoreV2;
}

function getOrCreateSet(map: Map<string, Set<string>>, key: string): Set<string> {
  let set = map.get(key);
  if (!set) {
    set = new Set();
    map.set(key, set);
  }
  return set;
}

class MemoryGameStore implements GameStore {
  async checkAuthRateLimit(ip: string): Promise<void> {
    const bucket = getMemoryBucket();
    const now = Date.now();
    const entry = bucket.rateLimits.get(ip);
    if (!entry || entry.resetAt <= now) {
      bucket.rateLimits.set(ip, {
        count: 1,
        resetAt: now + AUTH_RATE_LIMIT_WINDOW_SECONDS * 1000,
      });
      return;
    }
    entry.count += 1;
    if (entry.count > AUTH_RATE_LIMIT_MAX) {
      throw new StoreError('Too many attempts. Please wait a minute.', 429);
    }
  }

  private createMemorySession(userId: string): string {
    const bucket = getMemoryBucket();
    const token = generateOpaqueToken(32);
    bucket.sessions.set(token, { userId, createdAt: new Date().toISOString() });
    getOrCreateSet(bucket.userSessions, userId).add(token);
    return token;
  }

  async registerUser(input: {
    username: string;
    displayName?: string;
    password: string;
  }): Promise<{ user: AuthUser; sessionToken: string }> {
    const { cleanUsername, normalized } = validateCredentialsInput(input.username, input.password);
    const bucket = getMemoryBucket();

    if (bucket.usernames.has(normalized)) {
      throw new StoreError('Username is already taken.', 409);
    }

    const displayName =
      typeof input.displayName === 'string' && input.displayName.trim()
        ? input.displayName.trim().slice(0, 24)
        : cleanUsername.slice(0, 24);

    const isFirstUser = bucket.users.size === 0;
    const user: StoredUser = {
      id: generateId('u'),
      username: cleanUsername,
      normalizedUsername: normalized,
      displayName,
      passwordHash: await hashPassword(input.password),
      isAdmin: isFirstUser || isEnvAdmin(normalized),
      createdAt: new Date().toISOString(),
    };

    bucket.users.set(user.id, user);
    bucket.usernames.set(normalized, user.id);
    const sessionToken = this.createMemorySession(user.id);
    return { user: toAuthUser(user), sessionToken };
  }

  async loginUser(input: {
    username: string;
    password: string;
  }): Promise<{ user: AuthUser; sessionToken: string }> {
    const bucket = getMemoryBucket();
    const normalized = normalizeUsername(input.username ?? '');
    const userId = bucket.usernames.get(normalized);
    if (!userId) {
      throw new StoreError('Invalid username or password.', 401);
    }
    const user = bucket.users.get(userId);
    if (!user) {
      throw new StoreError('Invalid username or password.', 401);
    }
    const valid = await verifyPassword(input.password ?? '', user.passwordHash);
    if (!valid) {
      throw new StoreError('Invalid username or password.', 401);
    }
    const sessionToken = this.createMemorySession(user.id);
    return { user: toAuthUser(user), sessionToken };
  }

  async getSessionUser(sessionToken: string): Promise<AuthUser | null> {
    const bucket = getMemoryBucket();
    const session = bucket.sessions.get(sessionToken);
    if (!session) return null;
    const user = bucket.users.get(session.userId);
    return user ? toAuthUser(user) : null;
  }

  async deleteSession(sessionToken: string): Promise<void> {
    const bucket = getMemoryBucket();
    const session = bucket.sessions.get(sessionToken);
    if (session) {
      bucket.userSessions.get(session.userId)?.delete(sessionToken);
    }
    bucket.sessions.delete(sessionToken);
  }

  async listAllUsers(): Promise<AdminUserRecord[]> {
    const bucket = getMemoryBucket();
    return Array.from(bucket.users.values())
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))
      .map((u) => ({
        ...toAuthUser(u),
        createdAt: u.createdAt,
        hostedGamesCount: bucket.userGames.get(u.id)?.size ?? 0,
      }));
  }

  async adminResetPassword(targetUserId: string, newPassword: string): Promise<AdminUserRecord> {
    if (typeof newPassword !== 'string' || newPassword.length < 6) {
      throw new StoreError('New password must be at least 6 characters.', 400);
    }
    const bucket = getMemoryBucket();
    const user = bucket.users.get(targetUserId);
    if (!user) throw new StoreError('User not found.', 404);

    user.passwordHash = await hashPassword(newPassword);
    // Revoke all existing sessions for this user
    const tokens = bucket.userSessions.get(targetUserId);
    if (tokens) {
      for (const token of tokens) {
        bucket.sessions.delete(token);
      }
      tokens.clear();
    }

    return {
      ...toAuthUser(user),
      createdAt: user.createdAt,
      hostedGamesCount: bucket.userGames.get(user.id)?.size ?? 0,
    };
  }

  async adminSetUserRole(
    actorUserId: string,
    targetUserId: string,
    isAdmin: boolean,
  ): Promise<AdminUserRecord> {
    if (actorUserId === targetUserId && !isAdmin) {
      throw new StoreError('You cannot remove your own admin access.', 400);
    }
    const bucket = getMemoryBucket();
    const user = bucket.users.get(targetUserId);
    if (!user) throw new StoreError('User not found.', 404);
    user.isAdmin = Boolean(isAdmin);
    return {
      ...toAuthUser(user),
      createdAt: user.createdAt,
      hostedGamesCount: bucket.userGames.get(user.id)?.size ?? 0,
    };
  }

  async adminResetAllGames(): Promise<{ deletedGames: number; deletedKeys: number }> {
    const bucket = getMemoryBucket();
    const deletedGames = bucket.games.size;
    const deletedKeys = deletedGames + bucket.userGames.size + bucket.userSaved.size;
    bucket.games.clear();
    bucket.userGames.clear();
    bucket.userSaved.clear();
    return { deletedGames, deletedKeys };
  }

  async areFriends(userA: string, userB: string): Promise<boolean> {
    if (!userA || !userB || userA === userB) return false;
    return getMemoryBucket().friends.get(userA)?.has(userB) ?? false;
  }

  async listFriendsData(userId: string): Promise<{
    friends: FriendProfile[];
    incoming: AuthUser[];
    outgoing: AuthUser[];
  }> {
    const bucket = getMemoryBucket();
    const friendIds = Array.from(bucket.friends.get(userId) ?? []);
    const incomingIds = Array.from(bucket.friendReqIn.get(userId) ?? []);
    const outgoingIds = Array.from(bucket.friendReqOut.get(userId) ?? []);

    const friends: FriendProfile[] = [];
    for (const fid of friendIds) {
      const fu = bucket.users.get(fid);
      if (!fu) continue;
      const gIds = Array.from(bucket.userGames.get(fid) ?? []);
      let activeCount = 0;
      let totalCount = 0;
      for (const gid of gIds) {
        const g = bucket.games.get(gid);
        if (!g) continue;
        totalCount += 1;
        if ((g.status ?? 'active') === 'active') activeCount += 1;
      }
      friends.push({
        id: fu.id,
        username: fu.username,
        displayName: fu.displayName,
        activeGameCount: activeCount,
        totalGameCount: totalCount,
      });
    }

    const incoming = incomingIds
      .map((id) => bucket.users.get(id))
      .filter((u): u is StoredUser => Boolean(u))
      .map(toAuthUser);

    const outgoing = outgoingIds
      .map((id) => bucket.users.get(id))
      .filter((u): u is StoredUser => Boolean(u))
      .map(toAuthUser);

    return { friends, incoming, outgoing };
  }

  async sendFriendRequest(
    fromUserId: string,
    targetUsername: string,
  ): Promise<{ autoAccepted: boolean; target: AuthUser }> {
    const bucket = getMemoryBucket();
    const normalized = normalizeUsername(targetUsername ?? '');
    const targetId = bucket.usernames.get(normalized);
    if (!targetId) throw new StoreError('User not found.', 404);
    if (targetId === fromUserId) throw new StoreError('You cannot add yourself.', 400);

    const target = bucket.users.get(targetId)!;
    if (bucket.friends.get(fromUserId)?.has(targetId)) {
      throw new StoreError('Already friends.', 400);
    }

    // If target already requested us, auto-accept both directions
    if (bucket.friendReqIn.get(fromUserId)?.has(targetId)) {
      await this.respondFriendRequest(fromUserId, targetId, true);
      return { autoAccepted: true, target: toAuthUser(target) };
    }

    getOrCreateSet(bucket.friendReqOut, fromUserId).add(targetId);
    getOrCreateSet(bucket.friendReqIn, targetId).add(fromUserId);
    return { autoAccepted: false, target: toAuthUser(target) };
  }

  async respondFriendRequest(
    userId: string,
    requesterId: string,
    accept: boolean,
  ): Promise<void> {
    const bucket = getMemoryBucket();
    const hasRequest = bucket.friendReqIn.get(userId)?.has(requesterId) ?? false;
    if (!hasRequest) throw new StoreError('Friend request not found.', 404);

    bucket.friendReqIn.get(userId)?.delete(requesterId);
    bucket.friendReqOut.get(requesterId)?.delete(userId);

    if (accept) {
      getOrCreateSet(bucket.friends, userId).add(requesterId);
      getOrCreateSet(bucket.friends, requesterId).add(userId);
    }
  }

  async removeFriendOrRequest(userId: string, otherUserId: string): Promise<void> {
    const bucket = getMemoryBucket();
    bucket.friends.get(userId)?.delete(otherUserId);
    bucket.friends.get(otherUserId)?.delete(userId);
    bucket.friendReqIn.get(userId)?.delete(otherUserId);
    bucket.friendReqOut.get(userId)?.delete(otherUserId);
    bucket.friendReqIn.get(otherUserId)?.delete(userId);
    bucket.friendReqOut.get(otherUserId)?.delete(userId);
  }

  async listFriendGames(viewerUserId: string, friendUserId: string) {
    const bucket = getMemoryBucket();
    const isFriend = await this.areFriends(viewerUserId, friendUserId);
    if (!isFriend) throw new StoreError('You are not friends with this user.', 403);

    const friendUser = bucket.users.get(friendUserId);
    if (!friendUser) throw new StoreError('Friend not found.', 404);

    const gIds = Array.from(bucket.userGames.get(friendUserId) ?? []);
    const summaries: GameSummary[] = [];
    for (const gid of gIds) {
      const g = bucket.games.get(gid);
      if (g) summaries.push(toSummary(g, 'viewer'));
    }

    return {
      friend: {
        id: friendUser.id,
        username: friendUser.username,
        displayName: friendUser.displayName,
      },
      games: sortGamesActiveFirst(summaries).slice(0, MAX_GAMES_PER_LIST),
    };
  }

  private async getRawGame(id: string): Promise<GameState | null> {
    const g = getMemoryBucket().games.get(id);
    return g ? normalizeGame(structuredClone(g)) : null;
  }

  private async saveGame(game: GameState): Promise<GameState> {
    const bucket = getMemoryBucket();
    const normalized = normalizeGame(game);
    bucket.games.set(normalized.id, structuredClone(normalized));
    if (normalized.hostUserId) {
      getOrCreateSet(bucket.userGames, normalized.hostUserId).add(normalized.id);
    }
    return normalized;
  }

  async listUserGames(userId: string): Promise<{ hosted: GameSummary[]; saved: GameSummary[] }> {
    const bucket = getMemoryBucket();
    const hostedIds = Array.from(bucket.userGames.get(userId) ?? []);
    const savedIds = Array.from(bucket.userSaved.get(userId) ?? []);

    const hosted = sortGamesActiveFirst(
      hostedIds
        .map((id) => bucket.games.get(id))
        .filter((g): g is GameState => Boolean(g))
        .map((g) => toSummary(g, 'host')),
    ).slice(0, MAX_GAMES_PER_LIST);

    const saved = sortGamesActiveFirst(
      savedIds
        .map((id) => bucket.games.get(id))
        .filter((g): g is GameState => Boolean(g) && g!.hostUserId !== userId)
        .map((g) => toSummary(g, 'viewer')),
    ).slice(0, MAX_GAMES_PER_LIST);

    return { hosted, saved };
  }

  async getGameWithAccess(
    gameId: string,
    userId: string | null,
    inviteToken?: string | null,
  ): Promise<GameAccessResult> {
    const game = await this.getRawGame(gameId);
    if (!game) throw new StoreError('Game not found.', 404);

    if (userId && game.hostUserId === userId) {
      return { game, role: 'host', isSaved: false };
    }

    const bucket = getMemoryBucket();
    const isSaved = userId ? (bucket.userSaved.get(userId)?.has(gameId) ?? false) : false;
    const isFriend = userId ? await this.areFriends(userId, game.hostUserId) : false;
    const validInvite = inviteTokenMatches(game, inviteToken);

    if (validInvite || isSaved || isFriend) {
      return { game: stripInviteToken(game), role: 'viewer', isSaved };
    }

    throw new StoreError(
      'Private table. Sign in or use an invite link.',
      userId ? 403 : 401,
    );
  }

  async createGame(input: CreateGameInput, hostUser: AuthUser): Promise<GameState> {
    const game = buildInitialGame(input, hostUser);
    return this.saveGame(game);
  }

  async saveGameForUser(
    userId: string,
    gameId: string,
    inviteToken?: string | null,
  ): Promise<GameAccessResult> {
    const access = await this.getGameWithAccess(gameId, userId, inviteToken);
    if (access.role === 'host') {
      return access;
    }
    getOrCreateSet(getMemoryBucket().userSaved, userId).add(gameId);
    return { ...access, isSaved: true };
  }

  async unsaveGameForUser(userId: string, gameId: string): Promise<void> {
    getMemoryBucket().userSaved.get(userId)?.delete(gameId);
  }

  async updateGame(id: string, patch: UpdateGameInput, actorUserId: string): Promise<GameState> {
    const existing = await this.getRawGame(id);
    if (!existing) throw new StoreError('Game not found.', 404);
    assertHost(existing, actorUserId);
    return this.saveGame(applyGamePatch(existing, patch));
  }

  async addRound(
    id: string,
    entries: Record<string, number>,
    actorUserId: string,
    tieBreak?: { lastManLoserId?: string | null; tieBreakDraw?: Record<string, string> | null },
  ): Promise<GameState> {
    const existing = await this.getRawGame(id);
    if (!existing) throw new StoreError('Game not found.', 404);
    assertHost(existing, actorUserId);
    return this.saveGame(applyAddRound(existing, entries, tieBreak));
  }

  async updateRound(
    id: string,
    roundId: string,
    entries: Record<string, number>,
    actorUserId: string,
    tieBreak?: { lastManLoserId?: string | null; tieBreakDraw?: Record<string, string> | null },
  ): Promise<GameState> {
    const existing = await this.getRawGame(id);
    if (!existing) throw new StoreError('Game not found.', 404);
    assertHost(existing, actorUserId);
    return this.saveGame(applyUpdateRound(existing, roundId, entries, tieBreak));
  }

  async deleteRound(id: string, actorUserId: string, roundId?: string): Promise<GameState> {
    const existing = await this.getRawGame(id);
    if (!existing) throw new StoreError('Game not found.', 404);
    assertHost(existing, actorUserId);
    return this.saveGame(applyDeleteRound(existing, roundId));
  }

  async settleGame(id: string, req: SettleRequest, actorUserId: string): Promise<SettleResult> {
    const existing = await this.getRawGame(id);
    if (!existing) throw new StoreError('Game not found.', 404);
    assertHost(existing, actorUserId);
    const result = applySettle(existing, req);
    await this.saveGame(result.game);
    return result;
  }

  async resetRounds(id: string, actorUserId: string): Promise<GameState> {
    const existing = await this.getRawGame(id);
    if (!existing) throw new StoreError('Game not found.', 404);
    assertHost(existing, actorUserId);
    assertActiveForRounds(existing);
    return this.saveGame({ ...existing, rounds: [], updatedAt: new Date().toISOString() });
  }

  async deleteGame(id: string, actorUserId: string): Promise<boolean> {
    const existing = await this.getRawGame(id);
    if (!existing) return false;
    assertHost(existing, actorUserId);
    const bucket = getMemoryBucket();
    bucket.userGames.get(existing.hostUserId)?.delete(id);
    return bucket.games.delete(id);
  }
}

// ── Upstash Redis Store ──────────────────────────────────────────────────────
let cachedRedis: Redis | null = null;
let cachedRedisKey: string | null = null;

export function getUpstashCredentials(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
  if (!url || !token) return null;
  return { url, token };
}

function getRedisClient(url: string, token: string): Redis {
  const key = `${url}|${token}`;
  if (!cachedRedis || cachedRedisKey !== key) {
    cachedRedis = new Redis({ url, token });
    cachedRedisKey = key;
  }
  return cachedRedis;
}

class UpstashGameStore implements GameStore {
  private readonly redis: Redis;

  constructor(redis: Redis) {
    this.redis = redis;
  }

  async checkAuthRateLimit(ip: string): Promise<void> {
    const key = rateLimitKey(ip);
    const count = await this.redis.incr(key);
    if (count === 1) {
      await this.redis.expire(key, AUTH_RATE_LIMIT_WINDOW_SECONDS);
    }
    if (count > AUTH_RATE_LIMIT_MAX) {
      throw new StoreError('Too many attempts. Please wait a minute.', 429);
    }
  }

  private async createRedisSession(userId: string): Promise<string> {
    const token = generateOpaqueToken(32);
    const session: StoredSession = { userId, createdAt: new Date().toISOString() };
    await this.redis.set(sessionKey(token), session, { ex: SESSION_TTL_SECONDS });
    await this.redis.sadd(userSessionsKey(userId), token);
    return token;
  }

  async registerUser(input: {
    username: string;
    displayName?: string;
    password: string;
  }): Promise<{ user: AuthUser; sessionToken: string }> {
    const { cleanUsername, normalized } = validateCredentialsInput(input.username, input.password);

    const existingId = await this.redis.get<string>(usernameKey(normalized));
    if (existingId) {
      throw new StoreError('Username is already taken.', 409);
    }

    const displayName =
      typeof input.displayName === 'string' && input.displayName.trim()
        ? input.displayName.trim().slice(0, 24)
        : cleanUsername.slice(0, 24);

    const existingUsersCount = await this.redis.zcard(USERS_ALL_KEY);
    const isFirstUser = existingUsersCount === 0;

    const user: StoredUser = {
      id: generateId('u'),
      username: cleanUsername,
      normalizedUsername: normalized,
      displayName,
      passwordHash: await hashPassword(input.password),
      isAdmin: isFirstUser || isEnvAdmin(normalized),
      createdAt: new Date().toISOString(),
    };

    await this.redis.set(userKey(user.id), user);
    await this.redis.set(usernameKey(normalized), user.id);
    await this.redis.zadd(USERS_ALL_KEY, { score: Date.now(), member: user.id });

    const sessionToken = await this.createRedisSession(user.id);
    return { user: toAuthUser(user), sessionToken };
  }

  async loginUser(input: {
    username: string;
    password: string;
  }): Promise<{ user: AuthUser; sessionToken: string }> {
    const normalized = normalizeUsername(input.username ?? '');
    const userId = await this.redis.get<string>(usernameKey(normalized));
    if (!userId) {
      throw new StoreError('Invalid username or password.', 401);
    }
    const user = await this.redis.get<StoredUser>(userKey(userId));
    if (!user) {
      throw new StoreError('Invalid username or password.', 401);
    }
    const valid = await verifyPassword(input.password ?? '', user.passwordHash);
    if (!valid) {
      throw new StoreError('Invalid username or password.', 401);
    }
    const sessionToken = await this.createRedisSession(user.id);
    return { user: toAuthUser(user), sessionToken };
  }

  async getSessionUser(sessionToken: string): Promise<AuthUser | null> {
    const session = await this.redis.get<StoredSession>(sessionKey(sessionToken));
    if (!session?.userId) return null;
    const user = await this.redis.get<StoredUser>(userKey(session.userId));
    return user ? toAuthUser(user) : null;
  }

  async deleteSession(sessionToken: string): Promise<void> {
    const session = await this.redis.get<StoredSession>(sessionKey(sessionToken));
    if (session?.userId) {
      await this.redis.srem(userSessionsKey(session.userId), sessionToken);
    }
    await this.redis.del(sessionKey(sessionToken));
  }

  async listAllUsers(): Promise<AdminUserRecord[]> {
    const ids = await this.redis.zrange<string[]>(USERS_ALL_KEY, 0, -1);
    if (!ids || ids.length === 0) return [];

    const users = await this.redis.mget<(StoredUser | null)[]>(...ids.map((id) => userKey(id)));
    const results: AdminUserRecord[] = [];
    for (const u of users) {
      if (!u) continue;
      const hostedGamesCount = await this.redis.zcard(userGamesKey(u.id));
      results.push({
        ...toAuthUser(u),
        createdAt: u.createdAt,
        hostedGamesCount,
      });
    }
    return results;
  }

  async adminResetPassword(targetUserId: string, newPassword: string): Promise<AdminUserRecord> {
    if (typeof newPassword !== 'string' || newPassword.length < 6) {
      throw new StoreError('New password must be at least 6 characters.', 400);
    }
    const user = await this.redis.get<StoredUser>(userKey(targetUserId));
    if (!user) throw new StoreError('User not found.', 404);

    user.passwordHash = await hashPassword(newPassword);
    await this.redis.set(userKey(targetUserId), user);

    // Revoke all existing sessions for this user
    const tokens = await this.redis.smembers<string[]>(userSessionsKey(targetUserId));
    if (tokens && tokens.length > 0) {
      await this.redis.del(...tokens.map((t) => sessionKey(t)));
    }
    await this.redis.del(userSessionsKey(targetUserId));

    const hostedGamesCount = await this.redis.zcard(userGamesKey(user.id));
    return {
      ...toAuthUser(user),
      createdAt: user.createdAt,
      hostedGamesCount,
    };
  }

  async adminSetUserRole(
    actorUserId: string,
    targetUserId: string,
    isAdmin: boolean,
  ): Promise<AdminUserRecord> {
    if (actorUserId === targetUserId && !isAdmin) {
      throw new StoreError('You cannot remove your own admin access.', 400);
    }
    const user = await this.redis.get<StoredUser>(userKey(targetUserId));
    if (!user) throw new StoreError('User not found.', 404);
    user.isAdmin = Boolean(isAdmin);
    await this.redis.set(userKey(targetUserId), user);
    const hostedGamesCount = await this.redis.zcard(userGamesKey(user.id));
    return {
      ...toAuthUser(user),
      createdAt: user.createdAt,
      hostedGamesCount,
    };
  }

  async adminResetAllGames(): Promise<{ deletedGames: number; deletedKeys: number }> {
    const deletePatterns = [
      /^bigtwo:game:/,
      /^bigtwo:games:/,
      /^bigtwo:user:[^:]+:(games|saved)$/,
    ];
    const matched = new Set<string>();
    let cursor = '0';
    do {
      const [nextCursor, batch] = await this.redis.scan(cursor, {
        match: 'bigtwo:*',
        count: 200,
      });
      for (const rawKey of batch) {
        const key = String(rawKey);
        if (deletePatterns.some((re) => re.test(key))) {
          matched.add(key);
        }
      }
      cursor = String(nextCursor);
    } while (cursor !== '0');

    const keys = Array.from(matched);
    const deletedGames = keys.filter((k) => k.startsWith('bigtwo:game:')).length;
    const chunkSize = 50;
    for (let i = 0; i < keys.length; i += chunkSize) {
      const chunk = keys.slice(i, i + chunkSize);
      if (chunk.length > 0) {
        await this.redis.del(...chunk);
      }
    }

    return { deletedGames, deletedKeys: keys.length };
  }

  async areFriends(userA: string, userB: string): Promise<boolean> {
    if (!userA || !userB || userA === userB) return false;
    const result = await this.redis.sismember(userFriendsKey(userA), userB);
    return result === 1;
  }

  private async fetchUsersByIds(ids: string[]): Promise<AuthUser[]> {
    if (!ids || ids.length === 0) return [];
    const records = await this.redis.mget<(StoredUser | null)[]>(...ids.map((id) => userKey(id)));
    return records.filter((u): u is StoredUser => Boolean(u)).map(toAuthUser);
  }

  async listFriendsData(userId: string): Promise<{
    friends: FriendProfile[];
    incoming: AuthUser[];
    outgoing: AuthUser[];
  }> {
    const [friendIds, incomingIds, outgoingIds] = await Promise.all([
      this.redis.smembers<string[]>(userFriendsKey(userId)),
      this.redis.smembers<string[]>(userFriendReqInKey(userId)),
      this.redis.smembers<string[]>(userFriendReqOutKey(userId)),
    ]);

    const friendUsers = await this.fetchUsersByIds(friendIds ?? []);
    const friends: FriendProfile[] = [];
    for (const fu of friendUsers) {
      const gIds = await this.redis.zrange<string[]>(userGamesKey(fu.id), 0, MAX_GAMES_PER_LIST - 1, {
        rev: true,
      });
      let activeCount = 0;
      let totalCount = 0;
      if (gIds && gIds.length > 0) {
        const games = await this.redis.mget<(GameState | null)[]>(...gIds.map((id) => gameKey(id)));
        for (const g of games) {
          if (!g) continue;
          totalCount += 1;
          if ((g.status ?? 'active') === 'active') activeCount += 1;
        }
      }
      friends.push({
        id: fu.id,
        username: fu.username,
        displayName: fu.displayName,
        activeGameCount: activeCount,
        totalGameCount: totalCount,
      });
    }

    const [incoming, outgoing] = await Promise.all([
      this.fetchUsersByIds(incomingIds ?? []),
      this.fetchUsersByIds(outgoingIds ?? []),
    ]);

    return { friends, incoming, outgoing };
  }

  async sendFriendRequest(
    fromUserId: string,
    targetUsername: string,
  ): Promise<{ autoAccepted: boolean; target: AuthUser }> {
    const normalized = normalizeUsername(targetUsername ?? '');
    const targetId = await this.redis.get<string>(usernameKey(normalized));
    if (!targetId) throw new StoreError('User not found.', 404);
    if (targetId === fromUserId) throw new StoreError('You cannot add yourself.', 400);

    const target = await this.redis.get<StoredUser>(userKey(targetId));
    if (!target) throw new StoreError('User not found.', 404);

    const alreadyFriend = await this.areFriends(fromUserId, targetId);
    if (alreadyFriend) throw new StoreError('Already friends.', 400);

    const reversePending = await this.redis.sismember(userFriendReqInKey(fromUserId), targetId);
    if (reversePending === 1) {
      await this.respondFriendRequest(fromUserId, targetId, true);
      return { autoAccepted: true, target: toAuthUser(target) };
    }

    await Promise.all([
      this.redis.sadd(userFriendReqOutKey(fromUserId), targetId),
      this.redis.sadd(userFriendReqInKey(targetId), fromUserId),
    ]);
    return { autoAccepted: false, target: toAuthUser(target) };
  }

  async respondFriendRequest(
    userId: string,
    requesterId: string,
    accept: boolean,
  ): Promise<void> {
    const hasRequest = await this.redis.sismember(userFriendReqInKey(userId), requesterId);
    if (hasRequest !== 1) throw new StoreError('Friend request not found.', 404);

    await Promise.all([
      this.redis.srem(userFriendReqInKey(userId), requesterId),
      this.redis.srem(userFriendReqOutKey(requesterId), userId),
    ]);

    if (accept) {
      await Promise.all([
        this.redis.sadd(userFriendsKey(userId), requesterId),
        this.redis.sadd(userFriendsKey(requesterId), userId),
      ]);
    }
  }

  async removeFriendOrRequest(userId: string, otherUserId: string): Promise<void> {
    await Promise.all([
      this.redis.srem(userFriendsKey(userId), otherUserId),
      this.redis.srem(userFriendsKey(otherUserId), userId),
      this.redis.srem(userFriendReqInKey(userId), otherUserId),
      this.redis.srem(userFriendReqOutKey(userId), otherUserId),
      this.redis.srem(userFriendReqInKey(otherUserId), userId),
      this.redis.srem(userFriendReqOutKey(otherUserId), userId),
    ]);
  }

  async listFriendGames(viewerUserId: string, friendUserId: string) {
    const isFriend = await this.areFriends(viewerUserId, friendUserId);
    if (!isFriend) throw new StoreError('You are not friends with this user.', 403);

    const friendUser = await this.redis.get<StoredUser>(userKey(friendUserId));
    if (!friendUser) throw new StoreError('Friend not found.', 404);

    const gIds = await this.redis.zrange<string[]>(
      userGamesKey(friendUserId),
      0,
      MAX_GAMES_PER_LIST - 1,
      { rev: true },
    );

    const summaries: GameSummary[] = [];
    if (gIds && gIds.length > 0) {
      const records = await this.redis.mget<(GameState | null)[]>(...gIds.map((id) => gameKey(id)));
      for (const rec of records) {
        if (rec) summaries.push(toSummary(rec, 'viewer'));
      }
    }

    return {
      friend: {
        id: friendUser.id,
        username: friendUser.username,
        displayName: friendUser.displayName,
      },
      games: sortGamesActiveFirst(summaries),
    };
  }

  private async getRawGame(id: string): Promise<GameState | null> {
    const data = await this.redis.get<GameState>(gameKey(id));
    return data ? normalizeGame(data) : null;
  }

  private async saveGame(game: GameState): Promise<GameState> {
    const normalized = normalizeGame(game);
    await this.redis.set(gameKey(normalized.id), normalized, { ex: GAME_TTL_SECONDS });
    if (normalized.hostUserId) {
      await this.redis.zadd(userGamesKey(normalized.hostUserId), {
        score: Date.now(),
        member: normalized.id,
      });
    }
    return normalized;
  }

  async listUserGames(userId: string): Promise<{ hosted: GameSummary[]; saved: GameSummary[] }> {
    const [hostedIds, savedIds] = await Promise.all([
      this.redis.zrange<string[]>(userGamesKey(userId), 0, MAX_GAMES_PER_LIST - 1, { rev: true }),
      this.redis.zrange<string[]>(userSavedKey(userId), 0, MAX_GAMES_PER_LIST - 1, { rev: true }),
    ]);

    const hostedRecords =
      hostedIds && hostedIds.length > 0
        ? await this.redis.mget<(GameState | null)[]>(...hostedIds.map((id) => gameKey(id)))
        : [];

    const savedRecords =
      savedIds && savedIds.length > 0
        ? await this.redis.mget<(GameState | null)[]>(...savedIds.map((id) => gameKey(id)))
        : [];

    const hosted = sortGamesActiveFirst(
      hostedRecords
        .filter((g): g is GameState => Boolean(g))
        .map((g) => toSummary(g, 'host')),
    );

    const saved = sortGamesActiveFirst(
      savedRecords
        .filter((g): g is GameState => Boolean(g) && g!.hostUserId !== userId)
        .map((g) => toSummary(g, 'viewer')),
    );

    return { hosted, saved };
  }

  async getGameWithAccess(
    gameId: string,
    userId: string | null,
    inviteToken?: string | null,
  ): Promise<GameAccessResult> {
    const game = await this.getRawGame(gameId);
    if (!game) throw new StoreError('Game not found.', 404);

    if (userId && game.hostUserId === userId) {
      return { game, role: 'host', isSaved: false };
    }

    const savedScore = userId ? await this.redis.zscore(userSavedKey(userId), gameId) : null;
    const isSaved = savedScore !== null && savedScore !== undefined;
    const isFriend = userId ? await this.areFriends(userId, game.hostUserId) : false;
    const validInvite = inviteTokenMatches(game, inviteToken);

    if (validInvite || isSaved || isFriend) {
      return { game: stripInviteToken(game), role: 'viewer', isSaved };
    }

    throw new StoreError(
      'Private table. Sign in or use an invite link.',
      userId ? 403 : 401,
    );
  }

  async createGame(input: CreateGameInput, hostUser: AuthUser): Promise<GameState> {
    const game = buildInitialGame(input, hostUser);
    return this.saveGame(game);
  }

  async saveGameForUser(
    userId: string,
    gameId: string,
    inviteToken?: string | null,
  ): Promise<GameAccessResult> {
    const access = await this.getGameWithAccess(gameId, userId, inviteToken);
    if (access.role === 'host') {
      return access;
    }
    await this.redis.zadd(userSavedKey(userId), { score: Date.now(), member: gameId });
    return { ...access, isSaved: true };
  }

  async unsaveGameForUser(userId: string, gameId: string): Promise<void> {
    await this.redis.zrem(userSavedKey(userId), gameId);
  }

  async updateGame(id: string, patch: UpdateGameInput, actorUserId: string): Promise<GameState> {
    const existing = await this.getRawGame(id);
    if (!existing) throw new StoreError('Game not found.', 404);
    assertHost(existing, actorUserId);
    return this.saveGame(applyGamePatch(existing, patch));
  }

  async addRound(
    id: string,
    entries: Record<string, number>,
    actorUserId: string,
    tieBreak?: { lastManLoserId?: string | null; tieBreakDraw?: Record<string, string> | null },
  ): Promise<GameState> {
    const existing = await this.getRawGame(id);
    if (!existing) throw new StoreError('Game not found.', 404);
    assertHost(existing, actorUserId);
    return this.saveGame(applyAddRound(existing, entries, tieBreak));
  }

  async updateRound(
    id: string,
    roundId: string,
    entries: Record<string, number>,
    actorUserId: string,
    tieBreak?: { lastManLoserId?: string | null; tieBreakDraw?: Record<string, string> | null },
  ): Promise<GameState> {
    const existing = await this.getRawGame(id);
    if (!existing) throw new StoreError('Game not found.', 404);
    assertHost(existing, actorUserId);
    return this.saveGame(applyUpdateRound(existing, roundId, entries, tieBreak));
  }

  async deleteRound(id: string, actorUserId: string, roundId?: string): Promise<GameState> {
    const existing = await this.getRawGame(id);
    if (!existing) throw new StoreError('Game not found.', 404);
    assertHost(existing, actorUserId);
    return this.saveGame(applyDeleteRound(existing, roundId));
  }

  async settleGame(id: string, req: SettleRequest, actorUserId: string): Promise<SettleResult> {
    const existing = await this.getRawGame(id);
    if (!existing) throw new StoreError('Game not found.', 404);
    assertHost(existing, actorUserId);
    const result = applySettle(existing, req);
    await this.saveGame(result.game);
    return result;
  }

  async resetRounds(id: string, actorUserId: string): Promise<GameState> {
    const existing = await this.getRawGame(id);
    if (!existing) throw new StoreError('Game not found.', 404);
    assertHost(existing, actorUserId);
    assertActiveForRounds(existing);
    return this.saveGame({ ...existing, rounds: [], updatedAt: new Date().toISOString() });
  }

  async deleteGame(id: string, actorUserId: string): Promise<boolean> {
    const existing = await this.getRawGame(id);
    if (!existing) return false;
    assertHost(existing, actorUserId);
    const deleted = await this.redis.del(gameKey(id));
    await this.redis.zrem(userGamesKey(existing.hostUserId), id);
    return deleted > 0;
  }
}

export function getStore(): { store: GameStore; backend: StorageBackend } {
  const creds = getUpstashCredentials();
  if (creds) {
    return {
      store: new UpstashGameStore(getRedisClient(creds.url, creds.token)),
      backend: 'upstash',
    };
  }
  return { store: new MemoryGameStore(), backend: 'memory' };
}

export function clearMemoryStoreForTests(): void {
  const bucket = getMemoryBucket();
  bucket.games.clear();
  bucket.users.clear();
  bucket.usernames.clear();
  bucket.sessions.clear();
  bucket.userSessions.clear();
  bucket.userGames.clear();
  bucket.userSaved.clear();
  bucket.friends.clear();
  bucket.friendReqIn.clear();
  bucket.friendReqOut.clear();
  bucket.rateLimits.clear();
}
