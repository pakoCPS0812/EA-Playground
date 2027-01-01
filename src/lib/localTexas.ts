import type {
  CreateTexasInput,
  TexasGameState,
  TexasGameSummary,
  TexasLedgerEntry,
  TexasPatchInput,
  TexasPlayer,
} from '../../shared/texas.ts';
import {
  DEFAULT_TEXAS_RULES,
  cashToChips,
  chipsToCash,
  getAdjacentActivePlayerId,
  normalizeTexasGame,
  shufflePlayerOrder,
  toTexasSummary,
  validateTexasRules,
} from '../../shared/texas.ts';

export const LOCAL_TEXAS_STORAGE_KEY = 'bigtwo:localTexas:v1';

export function isLocalTexasId(id?: string | null): boolean {
  return typeof id === 'string' && id.startsWith('local_tx_');
}

function generateId(prefix: string): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${ts}${rand}`;
}

function nextLocalPlayerId(players: readonly TexasPlayer[]): string {
  const existing = new Set(players.map((p) => p.id));
  let idx = players.length;
  while (existing.has(`p${idx}`)) idx += 1;
  return `p${idx}`;
}

function readLocalTexasGames(): TexasGameState[] {
  try {
    const raw = globalThis.localStorage?.getItem(LOCAL_TEXAS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is TexasGameState => Boolean(item && typeof item === 'object' && 'id' in item))
      .map((item) => normalizeTexasGame(item))
      .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  } catch {
    return [];
  }
}

function writeLocalTexasGames(games: TexasGameState[]): void {
  try {
    const sorted = [...games].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
    globalThis.localStorage?.setItem(LOCAL_TEXAS_STORAGE_KEY, JSON.stringify(sorted));
  } catch {
    // Ignore storage errors.
  }
}

function saveLocalTexasGame(game: TexasGameState): TexasGameState {
  const all = readLocalTexasGames();
  const idx = all.findIndex((g) => g.id === game.id);
  if (idx >= 0) all[idx] = game;
  else all.unshift(game);
  writeLocalTexasGames(all);
  return game;
}

export function listLocalTexasGames(): TexasGameSummary[] {
  return readLocalTexasGames().map((g) => toTexasSummary(g, 'host'));
}

export function getLocalTexasGame(id: string): TexasGameState | null {
  if (!isLocalTexasId(id)) return null;
  return readLocalTexasGames().find((g) => g.id === id) ?? null;
}

export function createLocalTexasGame(input: CreateTexasInput): TexasGameState {
  const rawNames = Array.isArray(input.playerNames) ? input.playerNames : [];
  if (rawNames.length > 12) {
    throw new Error('Maximum 12 players per Texas table.');
  }
  const playerCount = Math.max(2, Math.min(12, rawNames.length || 4));
  const names = Array.from({ length: playerCount }, (_, idx) => {
    const val = rawNames[idx];
    return typeof val === 'string' && val.trim() ? val.trim().slice(0, 24) : `玩家 ${idx + 1}`;
  });

  const rawRules = input.rules ?? DEFAULT_TEXAS_RULES;
  const rulesErr = validateTexasRules(rawRules);
  if (rulesErr) throw new Error(rulesErr);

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

  return saveLocalTexasGame({
    id: generateId('local_tx'),
    title: (input.title ?? '').trim().slice(0, 60) || '德州撲克',
    hostUserId: 'local',
    hostName: 'Local',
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
  });
}

export function patchLocalTexasGame(
  id: string,
  patch: Exclude<TexasPatchInput, { action: 'save' | 'unsave' | 'rotateInvite' }>,
): TexasGameState {
  const raw = getLocalTexasGame(id);
  if (!raw) throw new Error('Local Texas table not found.');
  const game = normalizeTexasGame(raw);
  const now = new Date().toISOString();

  if (patch.action === 'endSession') {
    return saveLocalTexasGame({
      ...game,
      status: 'ended',
      endedAt: game.endedAt ?? now,
      updatedAt: now,
    });
  }

  if (patch.action === 'reopenSession') {
    return saveLocalTexasGame({
      ...game,
      status: 'active',
      endedAt: null,
      updatedAt: now,
    });
  }

  if (patch.action === 'renamePlayer') {
    const clean = patch.name.trim().slice(0, 24);
    if (!clean) throw new Error('Player name cannot be empty.');
    const idx = game.players.findIndex((p) => p.id === patch.playerId);
    if (idx === -1) throw new Error('Player not found.');
    const nextPlayers = [...game.players];
    nextPlayers[idx] = { ...nextPlayers[idx], name: clean };
    return saveLocalTexasGame({ ...game, players: nextPlayers, updatedAt: now });
  }

  if (game.status === 'ended') {
    throw new Error('This session has ended. Reopen the table to record changes.');
  }

  if (patch.action === 'addPlayer') {
    const clean = patch.name.trim().slice(0, 24);
    if (!clean) throw new Error('Player name cannot be empty.');
    if (game.players.length >= 12) {
      throw new Error('Maximum 12 players per Texas table.');
    }
    const newPlayer: TexasPlayer = {
      id: nextLocalPlayerId(game.players),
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
    return saveLocalTexasGame({
      ...game,
      players: [...game.players, newPlayer],
      entries: nextEntries,
      updatedAt: now,
    });
  }

  if (patch.action === 'addRebuy') {
    const playerIdx = game.players.findIndex((p) => p.id === patch.playerId);
    if (playerIdx === -1) throw new Error('Player not found.');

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

    return saveLocalTexasGame({
      ...game,
      players: nextPlayers,
      entries: [...game.entries, entry],
      updatedAt: now,
    });
  }

  if (patch.action === 'deleteEntry') {
    const nextEntries = game.entries.filter((e) => e.id !== patch.entryId);
    if (nextEntries.length === game.entries.length) {
      throw new Error('Ledger entry not found.');
    }
    return saveLocalTexasGame({
      ...game,
      entries: nextEntries,
      updatedAt: now,
    });
  }

  if (patch.action === 'setChips') {
    const idx = game.players.findIndex((p) => p.id === patch.playerId);
    if (idx === -1) throw new Error('Player not found.');
    if (patch.chips !== null && (!Number.isFinite(patch.chips) || patch.chips < 0)) {
      throw new Error('Chip count must be a non-negative number.');
    }
    const nextPlayers = [...game.players];
    const shouldCashOut = patch.chips !== null && Boolean(patch.markCashedOut);
    nextPlayers[idx] = {
      ...nextPlayers[idx],
      finalChips: patch.chips,
      status: patch.chips === null ? 'playing' : shouldCashOut ? 'cashed_out' : nextPlayers[idx].status,
      cashedOutAt:
        patch.chips === null
          ? null
          : shouldCashOut
            ? (nextPlayers[idx].cashedOutAt ?? now)
            : nextPlayers[idx].cashedOutAt,
    };
    return saveLocalTexasGame({
      ...game,
      players: nextPlayers,
      updatedAt: now,
    });
  }

  if (patch.action === 'reenterPlayer') {
    const idx = game.players.findIndex((p) => p.id === patch.playerId);
    if (idx === -1) throw new Error('Player not found.');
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
    return saveLocalTexasGame({
      ...game,
      players: nextPlayers,
      entries: nextEntries,
      updatedAt: now,
    });
  }

  if (patch.action === 'advanceDealer') {
    const dir = patch.direction === 'prev' ? 'prev' : 'next';
    const nextDealer = getAdjacentActivePlayerId(game.players, game.dealerPlayerId, dir);
    if (!nextDealer) {
      throw new Error('No active players seated at the table.');
    }
    const nextHand = dir === 'prev' ? Math.max(1, game.handNumber - 1) : game.handNumber + 1;
    return saveLocalTexasGame({
      ...game,
      dealerPlayerId: nextDealer,
      handNumber: nextHand,
      updatedAt: now,
    });
  }

  if (patch.action === 'setDealer') {
    const player = game.players.find((p) => p.id === patch.playerId);
    if (!player) throw new Error('Player not found.');
    if (player.status !== 'playing') {
      throw new Error('Cannot assign dealer button to a cashed-out player.');
    }
    return saveLocalTexasGame({
      ...game,
      dealerPlayerId: player.id,
      updatedAt: now,
    });
  }

  if (patch.action === 'swapSeats') {
    if (patch.playerIdA === patch.playerIdB) {
      throw new Error('Select two different seats to swap.');
    }
    const idxA = game.players.findIndex((p) => p.id === patch.playerIdA);
    const idxB = game.players.findIndex((p) => p.id === patch.playerIdB);
    if (idxA === -1 || idxB === -1) throw new Error('Player not found.');
    const nextPlayers = [...game.players];
    const tmp = nextPlayers[idxA];
    nextPlayers[idxA] = nextPlayers[idxB];
    nextPlayers[idxB] = tmp;
    return saveLocalTexasGame({
      ...game,
      players: nextPlayers,
      updatedAt: now,
    });
  }

  if (patch.action === 'shuffleSeats') {
    const byId = new Map(game.players.map((p) => [p.id, p]));
    let nextOrder: string[];
    if (Array.isArray(patch.order)) {
      if (patch.order.length !== game.players.length) {
        throw new Error('Invalid seat permutation.');
      }
      const seen = new Set<string>();
      for (const id of patch.order) {
        if (!byId.has(id) || seen.has(id)) {
          throw new Error('Invalid seat permutation.');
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
    return saveLocalTexasGame({
      ...game,
      players: nextPlayers,
      dealerPlayerId,
      updatedAt: now,
    });
  }

  throw new Error('Unsupported Texas Hold’em action.');
}

export function deleteLocalTexasGame(id: string): boolean {
  if (!isLocalTexasId(id)) return false;
  const all = readLocalTexasGames();
  const next = all.filter((g) => g.id !== id);
  if (next.length === all.length) return false;
  writeLocalTexasGames(next);
  return true;
}
