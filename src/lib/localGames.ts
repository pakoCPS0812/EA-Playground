import type {
  CreateGameInput,
  GameState,
  GameSummary,
  Player,
  RoundCell,
  RoundEntry,
  SettleRequest,
  UpdateGameInput,
} from '../../shared/types.ts';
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
} from '../../shared/scoring.ts';

export const LOCAL_GAMES_STORAGE_KEY = 'bigtwo:localGames:v1';

export function isLocalGameId(id?: string | null): boolean {
  return typeof id === 'string' && id.startsWith('local_');
}

export function toGameSummary(game: GameState): GameSummary {
  return {
    id: game.id,
    title: game.title,
    hostUserId: game.hostUserId,
    hostName: game.hostName,
    role: 'host',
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

function generateId(prefix: string): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}${ts}_${rand}`;
}

function readLocalGames(): GameState[] {
  try {
    const raw = globalThis.localStorage?.getItem(LOCAL_GAMES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is GameState => Boolean(item && typeof item === 'object' && 'id' in item))
      .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  } catch {
    return [];
  }
}

function writeLocalGames(games: GameState[]): void {
  try {
    const sorted = [...games].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
    globalThis.localStorage?.setItem(LOCAL_GAMES_STORAGE_KEY, JSON.stringify(sorted));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

function saveLocalGame(game: GameState): GameState {
  const all = readLocalGames();
  const idx = all.findIndex((g) => g.id === game.id);
  if (idx >= 0) {
    all[idx] = game;
  } else {
    all.unshift(game);
  }
  writeLocalGames(all);
  return game;
}

function requireLocalGame(id: string): GameState {
  const game = getLocalGame(id);
  if (!game) {
    throw new Error('Local table not found.');
  }
  return game;
}

function assertNotEnded(game: GameState): void {
  if (game.status === 'ended') {
    throw new Error('Session has ended. Reopen the table to modify rounds or players.');
  }
}

export function listLocalGames(): GameSummary[] {
  return readLocalGames().map(toGameSummary);
}

export function getLocalGame(id: string): GameState | null {
  if (!isLocalGameId(id)) return null;
  return readLocalGames().find((g) => g.id === id) ?? null;
}

export function createLocalGame(input: CreateGameInput): GameState {
  const names = (input.playerNames ?? [])
    .map((n) => String(n ?? '').trim())
    .filter((n) => n.length > 0);

  if (names.length < 4 || names.length > 12) {
    throw new Error('Players must be between 4 and 12.');
  }

  const rules = input.rules ?? { ...DEFAULT_RULES };
  const rulesError = validateRules(rules);
  if (rulesError) {
    throw new Error(rulesError);
  }

  const now = new Date().toISOString();
  const players: Player[] = names.map((name, idx) => ({
    id: `p${idx + 1}`,
    name: name.slice(0, 32),
  }));

  const game: GameState = {
    id: generateId('local_'),
    title: (input.title ?? '').trim().slice(0, 60) || 'Big Two Night',
    hostUserId: 'local',
    hostName: 'Local',
    status: 'active',
    startedAt: now,
    endedAt: null,
    players,
    activePlayerIds: [players[0].id, players[1].id, players[2].id, players[3].id],
    rules: {
      enabled: Boolean(rules.enabled),
      doubleAt: rules.doubleAt,
      tripleAt: rules.tripleAt,
      scoringMode: getScoringMode(rules),
      lastManTieRule: getLastManTieRule(rules),
    },
    rounds: [],
    createdAt: now,
    updatedAt: now,
  };

  return saveLocalGame(game);
}

export function updateLocalGame(id: string, patch: UpdateGameInput): GameState {
  const game = requireLocalGame(id);
  const now = new Date().toISOString();
  const next: GameState = {
    ...game,
    players: game.players.map((p) => ({ ...p })),
    activePlayerIds: [...game.activePlayerIds] as [string, string, string, string],
    rules: { ...game.rules },
    rounds: game.rounds,
    updatedAt: now,
  };

  if (typeof patch.title === 'string') {
    const trimmed = patch.title.trim();
    if (trimmed) next.title = trimmed.slice(0, 60);
  }

  if (patch.renamePlayer) {
    const target = next.players.find((p) => p.id === patch.renamePlayer?.playerId);
    if (!target) {
      throw new Error('Player not found.');
    }
    const cleanName = patch.renamePlayer.name.trim().slice(0, 32);
    if (!cleanName) {
      throw new Error('Player name cannot be empty.');
    }
    target.name = cleanName;
  }

  if (patch.swapPlayer) {
    assertNotEnded(game);
    const { activePlayerId, benchPlayerId } = patch.swapPlayer;
    const activeIdx = next.activePlayerIds.indexOf(activePlayerId);
    if (activeIdx === -1) {
      throw new Error('Selected player is not currently seated.');
    }
    const benchExists = next.players.some((p) => p.id === benchPlayerId);
    if (!benchExists) {
      throw new Error('Bench player not found.');
    }
    if (next.activePlayerIds.includes(benchPlayerId)) {
      throw new Error('That player is already seated.');
    }
    next.activePlayerIds[activeIdx] = benchPlayerId;
  }

  if (patch.addPlayer) {
    assertNotEnded(game);
    if (next.players.length >= 12) {
      throw new Error('Maximum 12 players per table.');
    }
    const cleanName = patch.addPlayer.name.trim().slice(0, 32);
    if (!cleanName) {
      throw new Error('Player name cannot be empty.');
    }
    let nextNum = next.players.length + 1;
    let newId = `p${nextNum}`;
    const existingIds = new Set(next.players.map((p) => p.id));
    while (existingIds.has(newId)) {
      nextNum += 1;
      newId = `p${nextNum}`;
    }
    next.players.push({ id: newId, name: cleanName });
  }

  if (patch.rules) {
    const rulesError = validateRules(patch.rules);
    if (rulesError) {
      throw new Error(rulesError);
    }
    next.rules = {
      enabled: Boolean(patch.rules.enabled),
      doubleAt: patch.rules.doubleAt,
      tripleAt: patch.rules.tripleAt,
      scoringMode: getScoringMode(patch.rules),
      lastManTieRule: getLastManTieRule(patch.rules),
    };
    next.rounds = clampRoundsSettlement(next.rounds, next.rules);
  }

  if (patch.endSession) {
    next.status = 'ended';
    next.endedAt = next.endedAt ?? now;
  } else if (patch.reopenSession) {
    next.status = 'active';
    next.endedAt = null;
  }

  return saveLocalGame(next);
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

export function addLocalRound(
  id: string,
  entries: Record<string, number>,
  tieBreak?: { lastManLoserId?: string | null; tieBreakDraw?: Record<string, string> | null },
): GameState {
  const game = requireLocalGame(id);
  assertNotEnded(game);

  const validationError = validateRoundEntries(entries, game.activePlayerIds);
  if (validationError) {
    throw new Error(validationError);
  }

  const tiedIds = getRoundTiedMaxPlayerIds(entries);
  let lastManLoserId: string | undefined;
  let tieBreakDraw: Record<string, string> | undefined;

  if (getScoringMode(game.rules) === 'last_man_losing' && tiedIds.length > 1) {
    if (tieBreak?.lastManLoserId) {
      if (!tiedIds.includes(tieBreak.lastManLoserId)) {
        throw new Error('Tie-break loser must be one of the tied players.');
      }
      lastManLoserId = tieBreak.lastManLoserId;
      tieBreakDraw = sanitizeTieBreakDraw(tieBreak.tieBreakDraw, tiedIds);
    }
  }

  const now = new Date().toISOString();
  const roundEntries: Record<string, RoundCell> = {};
  for (const playerId of game.activePlayerIds) {
    roundEntries[playerId] = {
      cards: entries[playerId],
      settledPoints: 0,
    };
  }

  const newRound: RoundEntry = {
    id: generateId('r_'),
    roundNumber: game.rounds.length + 1,
    entries: roundEntries,
    ...(lastManLoserId ? { lastManLoserId } : {}),
    ...(tieBreakDraw ? { tieBreakDraw } : {}),
    createdAt: now,
  };

  return saveLocalGame({
    ...game,
    rounds: [...game.rounds, newRound],
    updatedAt: now,
  });
}

export function updateLocalRound(
  id: string,
  roundId: string,
  entries: Record<string, number>,
  tieBreak?: { lastManLoserId?: string | null; tieBreakDraw?: Record<string, string> | null },
): GameState {
  const game = requireLocalGame(id);
  assertNotEnded(game);

  const roundIdx = game.rounds.findIndex((r) => r.id === roundId);
  if (roundIdx === -1) {
    throw new Error('Round not found.');
  }

  const existing = game.rounds[roundIdx];
  const expectedIds = Object.keys(existing.entries);
  const validationError = validateRoundEntries(entries, expectedIds);
  if (validationError) {
    throw new Error(validationError);
  }

  const now = new Date().toISOString();
  const draftEntries: Record<string, RoundCell> = {};
  for (const playerId of expectedIds) {
    draftEntries[playerId] = {
      cards: entries[playerId],
      settledPoints: existing.entries[playerId]?.settledPoints ?? 0,
    };
  }

  const tiedIds = getRoundTiedMaxPlayerIds(entries);
  let nextLoserId: string | undefined;
  let nextDraw: Record<string, string> | undefined;
  if (getScoringMode(game.rules) === 'last_man_losing' && tiedIds.length > 1) {
    const candidate =
      tieBreak?.lastManLoserId !== undefined ? tieBreak.lastManLoserId : existing.lastManLoserId;
    if (candidate && tiedIds.includes(candidate)) {
      nextLoserId = candidate;
      const drawSource =
        tieBreak?.tieBreakDraw !== undefined ? tieBreak.tieBreakDraw : existing.tieBreakDraw;
      nextDraw = sanitizeTieBreakDraw(drawSource, tiedIds);
    }
  }

  const nextEntries: Record<string, RoundCell> = {};
  for (const playerId of expectedIds) {
    const cards = draftEntries[playerId].cards;
    const effective = getRoundCellEffective(
      { entries: draftEntries, lastManLoserId: nextLoserId },
      playerId,
      game.rules,
    );
    const prevSettled = draftEntries[playerId].settledPoints;
    nextEntries[playerId] = {
      cards,
      settledPoints: Math.min(Math.max(0, prevSettled), effective),
    };
  }

  const nextRounds = game.rounds.map((r, i) =>
    i === roundIdx
      ? {
          id: r.id,
          roundNumber: r.roundNumber,
          entries: nextEntries,
          ...(nextLoserId ? { lastManLoserId: nextLoserId } : {}),
          ...(nextDraw ? { tieBreakDraw: nextDraw } : {}),
          createdAt: r.createdAt,
          updatedAt: now,
        }
      : r,
  );

  return saveLocalGame({
    ...game,
    rounds: nextRounds,
    updatedAt: now,
  });
}

export function deleteLocalRound(id: string, roundId?: string): GameState {
  const game = requireLocalGame(id);
  assertNotEnded(game);

  if (game.rounds.length === 0) {
    return game;
  }

  let filtered: RoundEntry[];
  if (roundId) {
    filtered = game.rounds.filter((r) => r.id !== roundId);
    if (filtered.length === game.rounds.length) {
      throw new Error('Round not found.');
    }
  } else {
    filtered = game.rounds.slice(0, -1);
  }

  const renumbered = filtered.map((r, idx) => ({
    ...r,
    roundNumber: idx + 1,
  }));

  return saveLocalGame({
    ...game,
    rounds: renumbered,
    updatedAt: new Date().toISOString(),
  });
}

export function resetLocalRounds(id: string): GameState {
  const game = requireLocalGame(id);
  assertNotEnded(game);

  return saveLocalGame({
    ...game,
    rounds: [],
    updatedAt: new Date().toISOString(),
  });
}

export function settleLocalGame(
  id: string,
  payload: SettleRequest,
): { game: GameState; meta: { settledNow: number; affectedRounds: number } } {
  const game = requireLocalGame(id);
  const now = new Date().toISOString();

  if (payload.mode === 'amount') {
    if (!Number.isFinite(payload.amount) || payload.amount <= 0) {
      throw new Error('Settlement amount must be a positive integer.');
    }
    const result = applyAmountSettlement(game.rounds, payload.playerId, payload.amount, game.rules);
    const updated = saveLocalGame({
      ...game,
      rounds: result.rounds,
      updatedAt: now,
    });
    return {
      game: updated,
      meta: { settledNow: result.settledNow, affectedRounds: result.affectedRounds },
    };
  }

  if (payload.mode === 'player_all') {
    let settledNow = 0;
    let affectedRounds = 0;
    const nextRounds = game.rounds.map((round) => {
      const cell = round.entries[payload.playerId];
      if (!cell) return round;
      const effective = getRoundCellEffective(round, payload.playerId, game.rules);
      const prevSettled = Math.min(Math.max(0, cell.settledPoints), effective);
      const delta = Math.max(0, effective - prevSettled);
      if (delta <= 0) return round;
      settledNow += delta;
      affectedRounds += 1;
      return {
        ...round,
        entries: {
          ...round.entries,
          [payload.playerId]: {
            cards: cell.cards,
            settledPoints: effective,
          },
        },
      };
    });

    const updated = saveLocalGame({
      ...game,
      rounds: nextRounds,
      updatedAt: now,
    });
    return {
      game: updated,
      meta: { settledNow, affectedRounds },
    };
  }

  if (payload.mode === 'cells') {
    let settledNow = 0;
    const touched = new Set<string>();
    const byRound = new Map<string, Array<{ playerId: string; settled: boolean }>>();
    for (const change of payload.changes) {
      const list = byRound.get(change.roundId) ?? [];
      list.push({ playerId: change.playerId, settled: change.settled });
      byRound.set(change.roundId, list);
    }

    const nextRounds = game.rounds.map((round) => {
      const updates = byRound.get(round.id);
      if (!updates) return round;
      const nextEntries = { ...round.entries };
      for (const { playerId, settled } of updates) {
        const cell = nextEntries[playerId];
        if (!cell) continue;
        const effective = getRoundCellEffective(round, playerId, game.rules);
        const prev = Math.min(Math.max(0, cell.settledPoints), effective);
        const target = settled ? effective : 0;
        if (target !== prev) {
          settledNow += target - prev;
          touched.add(round.id);
        }
        nextEntries[playerId] = { cards: cell.cards, settledPoints: target };
      }
      return { ...round, entries: nextEntries };
    });

    const updated = saveLocalGame({
      ...game,
      rounds: nextRounds,
      updatedAt: now,
    });
    return {
      game: updated,
      meta: { settledNow, affectedRounds: touched.size },
    };
  }

  throw new Error('Invalid settle request payload.');
}

export function deleteLocalGame(id: string): boolean {
  if (!isLocalGameId(id)) return false;
  const all = readLocalGames();
  const next = all.filter((g) => g.id !== id);
  if (next.length === all.length) return false;
  writeLocalGames(next);
  return true;
}
