import { Redis } from '@upstash/redis';
import type {
  CreateGameInput,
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
  getCellEffective,
  validateRoundEntries,
  validateRules,
} from '../../shared/scoring.js';

const GAME_TTL_SECONDS = 60 * 60 * 24 * 90; // 90 days sliding TTL
const RECENT_GAMES_KEY = 'bigtwo:games:recent';
const MAX_RECENT_GAMES = 20;

function gameKey(id: string): string {
  return `bigtwo:game:${id}`;
}

function generateId(prefix = ''): string {
  const random = Math.random().toString(36).slice(2, 8);
  const time = Date.now().toString(36).slice(-4);
  return prefix ? `${prefix}_${time}${random}` : `${time}${random}`;
}

function toSummary(game: GameState): GameSummary {
  return {
    id: game.id,
    title: game.title,
    playerNames: game.players.map((p) => p.name),
    totalPlayers: game.players.length,
    roundCount: game.rounds.length,
    rules: game.rules,
    updatedAt: game.updatedAt,
  };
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

export interface GameStore {
  listRecentGames(): Promise<GameSummary[]>;
  getGame(id: string): Promise<GameState | null>;
  createGame(input: CreateGameInput): Promise<GameState>;
  updateGame(id: string, patch: UpdateGameInput): Promise<GameState>;
  addRound(id: string, entries: Record<string, number>): Promise<GameState>;
  updateRound(id: string, roundId: string, entries: Record<string, number>): Promise<GameState>;
  deleteRound(id: string, roundId?: string): Promise<GameState>;
  settleGame(id: string, req: SettleRequest): Promise<SettleResult>;
  resetRounds(id: string): Promise<GameState>;
  deleteGame(id: string): Promise<boolean>;
}

// Pure state mutation helpers shared by both Upstash and Memory stores.
function buildInitialGame(input: CreateGameInput): GameState {
  const rawNames = Array.isArray(input.playerNames) ? input.playerNames : [];
  const cleanedNames = rawNames
    .map((n, i) => (typeof n === 'string' && n.trim() ? n.trim().slice(0, 24) : `Player ${i + 1}`));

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
    players,
    activePlayerIds: [players[0].id, players[1].id, players[2].id, players[3].id],
    rules: {
      enabled: rules.enabled,
      doubleAt: rules.doubleAt,
      tripleAt: rules.tripleAt,
    },
    rounds: [],
    createdAt: now,
    updatedAt: now,
  };
}

function applyGamePatch(game: GameState, patch: UpdateGameInput): GameState {
  let next: GameState = {
    ...game,
    players: [...game.players],
    activePlayerIds: [...game.activePlayerIds] as [string, string, string, string],
    rules: { ...game.rules },
    rounds: game.rounds,
    updatedAt: new Date().toISOString(),
  };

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
    const trimmed = typeof patch.addPlayer.name === 'string' ? patch.addPlayer.name.trim().slice(0, 24) : '';
    if (!trimmed) throw new StoreError('Player name cannot be empty.', 400);
    if (next.players.length >= 12) throw new StoreError('Maximum 12 players per game.', 400);
    next.players.push({
      id: `p${next.players.length + 1}_${Math.random().toString(36).slice(2, 5)}`,
      name: trimmed,
    });
  }

  if (patch.swapPlayer) {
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
    };
    next.rounds = clampRoundsSettlement(next.rounds, next.rules);
  }

  return next;
}

function applyAddRound(game: GameState, entries: Record<string, number>): GameState {
  const err = validateRoundEntries(entries, game.activePlayerIds);
  if (err) throw new StoreError(err, 400);

  const cellEntries: Record<string, RoundCell> = {};
  for (const playerId of game.activePlayerIds) {
    cellEntries[playerId] = { cards: entries[playerId], settledPoints: 0 };
  }

  const newRound: RoundEntry = {
    id: generateId('r'),
    roundNumber: game.rounds.length + 1,
    entries: cellEntries,
    createdAt: new Date().toISOString(),
  };

  return {
    ...game,
    rounds: [...game.rounds, newRound],
    updatedAt: new Date().toISOString(),
  };
}

function applyUpdateRound(
  game: GameState,
  roundId: string,
  entries: Record<string, number>,
): GameState {
  const roundIndex = game.rounds.findIndex((r) => r.id === roundId);
  if (roundIndex === -1) throw new StoreError('Round not found.', 404);

  const existingRound = game.rounds[roundIndex];
  const originalPlayerIds = Object.keys(existingRound.entries);
  const err = validateRoundEntries(entries, originalPlayerIds);
  if (err) throw new StoreError(err, 400);

  const nextEntries: Record<string, RoundCell> = {};
  for (const playerId of originalPlayerIds) {
    const newCards = entries[playerId];
    const oldSettled = existingRound.entries[playerId].settledPoints;
    const newEffective = getCellEffective(newCards, game.rules);
    nextEntries[playerId] = {
      cards: newCards,
      settledPoints: Math.min(Math.max(0, oldSettled), newEffective),
    };
  }

  const nextRounds = [...game.rounds];
  nextRounds[roundIndex] = {
    ...existingRound,
    entries: nextEntries,
    updatedAt: new Date().toISOString(),
  };

  return {
    ...game,
    rounds: nextRounds,
    updatedAt: new Date().toISOString(),
  };
}

function applyDeleteRound(game: GameState, roundId?: string): GameState {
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

function applySettle(game: GameState, req: SettleRequest): SettleResult {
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
        const effective = getCellEffective(cell.cards, game.rules);
        const newSettled = targetSettled ? effective : 0;

        if (newSettled !== cell.settledPoints) {
          settledNow += newSettled - cell.settledPoints;
          nextEntries[playerId] = { cards: cell.cards, settledPoints: newSettled };
          modified = true;
          touchedRounds.add(round.id);
        }
      }

      return modified ? { ...round, entries: nextEntries, updatedAt: new Date().toISOString() } : round;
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
      const effective = getCellEffective(cell.cards, game.rules);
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

// In-Memory Fallback Store (persisted across Vite HMR via globalThis)
interface MemoryBucket {
  games: Map<string, GameState>;
}

const globalForMemory = globalThis as typeof globalThis & {
  __bigTwoMemoryStore?: MemoryBucket;
};

function getMemoryBucket(): MemoryBucket {
  if (!globalForMemory.__bigTwoMemoryStore) {
    globalForMemory.__bigTwoMemoryStore = { games: new Map() };
  }
  return globalForMemory.__bigTwoMemoryStore;
}

class MemoryGameStore implements GameStore {
  async listRecentGames(): Promise<GameSummary[]> {
    const bucket = getMemoryBucket();
    return Array.from(bucket.games.values())
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
      .slice(0, MAX_RECENT_GAMES)
      .map(toSummary);
  }

  async getGame(id: string): Promise<GameState | null> {
    const game = getMemoryBucket().games.get(id);
    return game ? structuredClone(game) : null;
  }

  private async save(game: GameState): Promise<GameState> {
    getMemoryBucket().games.set(game.id, structuredClone(game));
    return game;
  }

  async createGame(input: CreateGameInput): Promise<GameState> {
    const game = buildInitialGame(input);
    return this.save(game);
  }

  async updateGame(id: string, patch: UpdateGameInput): Promise<GameState> {
    const existing = await this.getGame(id);
    if (!existing) throw new StoreError('Game not found.', 404);
    return this.save(applyGamePatch(existing, patch));
  }

  async addRound(id: string, entries: Record<string, number>): Promise<GameState> {
    const existing = await this.getGame(id);
    if (!existing) throw new StoreError('Game not found.', 404);
    return this.save(applyAddRound(existing, entries));
  }

  async updateRound(id: string, roundId: string, entries: Record<string, number>): Promise<GameState> {
    const existing = await this.getGame(id);
    if (!existing) throw new StoreError('Game not found.', 404);
    return this.save(applyUpdateRound(existing, roundId, entries));
  }

  async deleteRound(id: string, roundId?: string): Promise<GameState> {
    const existing = await this.getGame(id);
    if (!existing) throw new StoreError('Game not found.', 404);
    return this.save(applyDeleteRound(existing, roundId));
  }

  async settleGame(id: string, req: SettleRequest): Promise<SettleResult> {
    const existing = await this.getGame(id);
    if (!existing) throw new StoreError('Game not found.', 404);
    const result = applySettle(existing, req);
    await this.save(result.game);
    return result;
  }

  async resetRounds(id: string): Promise<GameState> {
    const existing = await this.getGame(id);
    if (!existing) throw new StoreError('Game not found.', 404);
    return this.save({ ...existing, rounds: [], updatedAt: new Date().toISOString() });
  }

  async deleteGame(id: string): Promise<boolean> {
    return getMemoryBucket().games.delete(id);
  }
}

// Upstash Redis Store (lazily initialized only when env vars exist)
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

  async listRecentGames(): Promise<GameSummary[]> {
    const ids = await this.redis.zrange<string[]>(RECENT_GAMES_KEY, 0, MAX_RECENT_GAMES - 1, {
      rev: true,
    });
    if (!ids || ids.length === 0) return [];

    const keys = ids.map((id) => gameKey(id));
    const records = await this.redis.mget<(GameState | null)[]>(...keys);
    const summaries: GameSummary[] = [];

    for (const record of records) {
      if (record) summaries.push(toSummary(record));
    }
    return summaries;
  }

  async getGame(id: string): Promise<GameState | null> {
    const data = await this.redis.get<GameState>(gameKey(id));
    return data ?? null;
  }

  private async save(game: GameState): Promise<GameState> {
    await this.redis.set(gameKey(game.id), game, { ex: GAME_TTL_SECONDS });
    await this.redis.zadd(RECENT_GAMES_KEY, {
      score: Date.now(),
      member: game.id,
    });
    return game;
  }

  async createGame(input: CreateGameInput): Promise<GameState> {
    const game = buildInitialGame(input);
    return this.save(game);
  }

  async updateGame(id: string, patch: UpdateGameInput): Promise<GameState> {
    const existing = await this.getGame(id);
    if (!existing) throw new StoreError('Game not found.', 404);
    return this.save(applyGamePatch(existing, patch));
  }

  async addRound(id: string, entries: Record<string, number>): Promise<GameState> {
    const existing = await this.getGame(id);
    if (!existing) throw new StoreError('Game not found.', 404);
    return this.save(applyAddRound(existing, entries));
  }

  async updateRound(id: string, roundId: string, entries: Record<string, number>): Promise<GameState> {
    const existing = await this.getGame(id);
    if (!existing) throw new StoreError('Game not found.', 404);
    return this.save(applyUpdateRound(existing, roundId, entries));
  }

  async deleteRound(id: string, roundId?: string): Promise<GameState> {
    const existing = await this.getGame(id);
    if (!existing) throw new StoreError('Game not found.', 404);
    return this.save(applyDeleteRound(existing, roundId));
  }

  async settleGame(id: string, req: SettleRequest): Promise<SettleResult> {
    const existing = await this.getGame(id);
    if (!existing) throw new StoreError('Game not found.', 404);
    const result = applySettle(existing, req);
    await this.save(result.game);
    return result;
  }

  async resetRounds(id: string): Promise<GameState> {
    const existing = await this.getGame(id);
    if (!existing) throw new StoreError('Game not found.', 404);
    return this.save({ ...existing, rounds: [], updatedAt: new Date().toISOString() });
  }

  async deleteGame(id: string): Promise<boolean> {
    const deleted = await this.redis.del(gameKey(id));
    await this.redis.zrem(RECENT_GAMES_KEY, id);
    return deleted > 0;
  }
}

export function getStore(): { store: GameStore; backend: StorageBackend } {
  const creds = getUpstashCredentials();
  if (creds) {
    return { store: new UpstashGameStore(getRedisClient(creds.url, creds.token)), backend: 'upstash' };
  }
  return { store: new MemoryGameStore(), backend: 'memory' };
}

export function clearMemoryStoreForTests(): void {
  getMemoryBucket().games.clear();
}
