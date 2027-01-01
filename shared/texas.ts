import type { GameAccessRole, GameStatus, StorageBackend } from './types.js';

export interface TexasRules {
  smallBlind: number;
  bigBlind: number;
  buyInChips: number;
  buyInCash: number;
  currency: string;
}

export const DEFAULT_TEXAS_RULES: TexasRules = {
  smallBlind: 5,
  bigBlind: 10,
  buyInChips: 1000,
  buyInCash: 100,
  currency: 'HK$',
};

export interface TexasPlayer {
  id: string;
  name: string;
  status: 'playing' | 'cashed_out';
  finalChips: number | null;
  cashedOutAt: string | null;
}

export interface TexasLedgerEntry {
  id: string;
  playerId: string;
  type: 'buy_in' | 'rebuy';
  chips: number;
  cash: number;
  note?: string;
  createdAt: string;
}

export interface TexasGameState {
  id: string;
  title: string;
  hostUserId: string;
  hostName: string;
  inviteToken?: string;
  status: GameStatus;
  startedAt: string;
  endedAt: string | null;
  players: TexasPlayer[];
  entries: TexasLedgerEntry[];
  rules: TexasRules;
  dealerPlayerId: string | null;
  handNumber: number;
  createdAt: string;
  updatedAt: string;
}

export interface TexasSeatPositions {
  dealerId: string | null;
  smallBlindId: string | null;
  bigBlindId: string | null;
  utgId: string | null;
  activeCount: number;
}

export interface TexasGameSummary {
  id: string;
  title: string;
  hostUserId: string;
  hostName: string;
  role: GameAccessRole;
  status: GameStatus;
  startedAt: string;
  endedAt: string | null;
  playerNames: string[];
  totalPlayers: number;
  buyInCount: number;
  totalPotCash: number;
  rules: TexasRules;
  updatedAt: string;
}

export interface TexasPlayerStats {
  playerId: string;
  buyInCount: number;
  totalBuyInChips: number;
  totalBuyInCash: number;
  finalChips: number | null;
  cashOutValue: number | null;
  netChips: number | null;
  netCash: number | null;
}

export interface TexasTableTotals {
  totalBuyInCount: number;
  totalBuyInChips: number;
  totalBuyInCash: number;
  countedPlayers: number;
  uncountedPlayers: number;
  totalCountedChips: number;
  totalCountedCash: number;
  discrepancyChips: number;
  discrepancyCash: number;
  isBalanced: boolean;
}

export interface TexasTransfer {
  fromId: string;
  toId: string;
  amount: number;
}

export interface CreateTexasInput {
  title?: string;
  playerNames: string[];
  rules?: TexasRules;
  initialBuyIn?: boolean;
}

export type TexasPatchInput =
  | { action: 'addRebuy'; playerId: string; chips?: number; cash?: number; note?: string }
  | { action: 'deleteEntry'; entryId: string }
  | { action: 'setChips'; playerId: string; chips: number | null; markCashedOut?: boolean }
  | { action: 'reenterPlayer'; playerId: string; addBuyIn?: boolean }
  | { action: 'addPlayer'; name: string; initialBuyIn?: boolean }
  | { action: 'renamePlayer'; playerId: string; name: string }
  | { action: 'advanceDealer'; direction?: 'next' | 'prev' }
  | { action: 'setDealer'; playerId: string }
  | { action: 'swapSeats'; playerIdA: string; playerIdB: string }
  | { action: 'shuffleSeats'; order?: string[] }
  | { action: 'endSession' }
  | { action: 'reopenSession' }
  | { action: 'rotateInvite' }
  | { action: 'save'; inviteToken?: string | null }
  | { action: 'unsave' };

export interface TexasListResponse {
  hosted: TexasGameSummary[];
  saved: TexasGameSummary[];
  storageBackend: StorageBackend;
}

export interface TexasGameResponse {
  game: TexasGameState;
  role: GameAccessRole;
  isSaved: boolean;
  storageBackend: StorageBackend;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function validateTexasRules(rules: TexasRules): string | null {
  if (!rules) return 'Texas Hold’em rules are required.';
  if (!Number.isFinite(rules.smallBlind) || rules.smallBlind <= 0 || rules.smallBlind > 1_000_000) {
    return 'Small blind must be a positive number.';
  }
  if (
    !Number.isFinite(rules.bigBlind) ||
    rules.bigBlind < rules.smallBlind ||
    rules.bigBlind > 1_000_000
  ) {
    return 'Big blind must be greater than or equal to small blind.';
  }
  if (!Number.isFinite(rules.buyInChips) || rules.buyInChips <= 0 || rules.buyInChips > 100_000_000) {
    return 'Buy-in chips must be a positive number.';
  }
  if (!Number.isFinite(rules.buyInCash) || rules.buyInCash <= 0 || rules.buyInCash > 10_000_000) {
    return 'Buy-in cash must be a positive number.';
  }
  return null;
}

export function chipsToCash(chips: number, rules: TexasRules): number {
  if (!Number.isFinite(chips) || rules.buyInChips <= 0) return 0;
  return roundMoney((chips * rules.buyInCash) / rules.buyInChips);
}

export function cashToChips(cash: number, rules: TexasRules): number {
  if (!Number.isFinite(cash) || rules.buyInCash <= 0) return 0;
  return roundMoney((cash * rules.buyInChips) / rules.buyInCash);
}

export function normalizeTexasGame(raw: TexasGameState): TexasGameState {
  const players: TexasPlayer[] = Array.isArray(raw.players)
    ? raw.players.map((p) => ({
        id: p.id,
        name: p.name,
        status: p.status === 'cashed_out' ? 'cashed_out' : 'playing',
        finalChips:
          typeof p.finalChips === 'number' && Number.isFinite(p.finalChips) ? p.finalChips : null,
        cashedOutAt: p.cashedOutAt ?? null,
      }))
    : [];

  const entries: TexasLedgerEntry[] = Array.isArray(raw.entries)
    ? raw.entries.map((e) => ({
        id: e.id,
        playerId: e.playerId,
        type: e.type === 'rebuy' ? 'rebuy' : 'buy_in',
        chips: Number.isFinite(e.chips) ? e.chips : 0,
        cash: Number.isFinite(e.cash) ? e.cash : 0,
        ...(e.note ? { note: e.note } : {}),
        createdAt: e.createdAt,
      }))
    : [];

  const rules: TexasRules = {
    smallBlind: raw.rules?.smallBlind ?? DEFAULT_TEXAS_RULES.smallBlind,
    bigBlind: raw.rules?.bigBlind ?? DEFAULT_TEXAS_RULES.bigBlind,
    buyInChips: raw.rules?.buyInChips ?? DEFAULT_TEXAS_RULES.buyInChips,
    buyInCash: raw.rules?.buyInCash ?? DEFAULT_TEXAS_RULES.buyInCash,
    currency:
      typeof raw.rules?.currency === 'string' && raw.rules.currency.trim()
        ? raw.rules.currency.trim().slice(0, 6)
        : DEFAULT_TEXAS_RULES.currency,
  };

  const handNumber =
    typeof raw.handNumber === 'number' && Number.isFinite(raw.handNumber) && raw.handNumber >= 1
      ? Math.floor(raw.handNumber)
      : 1;

  const hasValidDealer =
    typeof raw.dealerPlayerId === 'string' && players.some((p) => p.id === raw.dealerPlayerId);
  const dealerPlayerId = hasValidDealer
    ? raw.dealerPlayerId
    : (players.find((p) => p.status === 'playing')?.id ?? players[0]?.id ?? null);

  return {
    ...raw,
    players,
    entries,
    rules,
    dealerPlayerId,
    handNumber,
  };
}

export function computeTexasSeatPositions(game: TexasGameState): TexasSeatPositions {
  const active = game.players.filter((p) => p.status === 'playing');
  const activeCount = active.length;
  if (activeCount === 0) {
    return {
      dealerId: null,
      smallBlindId: null,
      bigBlindId: null,
      utgId: null,
      activeCount: 0,
    };
  }

  let anchorIdx = game.dealerPlayerId
    ? game.players.findIndex((p) => p.id === game.dealerPlayerId)
    : -1;
  if (anchorIdx === -1) anchorIdx = 0;

  let resolvedDealerId: string | null = null;
  for (let step = 0; step < game.players.length; step += 1) {
    const candidate = game.players[(anchorIdx + step) % game.players.length];
    if (candidate.status === 'playing') {
      resolvedDealerId = candidate.id;
      break;
    }
  }

  const dealerIdxInActive = Math.max(
    0,
    active.findIndex((p) => p.id === resolvedDealerId),
  );
  const dealerId = active[dealerIdxInActive].id;

  if (activeCount === 1) {
    return {
      dealerId,
      smallBlindId: null,
      bigBlindId: null,
      utgId: null,
      activeCount: 1,
    };
  }

  if (activeCount === 2) {
    return {
      dealerId,
      smallBlindId: dealerId,
      bigBlindId: active[(dealerIdxInActive + 1) % 2].id,
      utgId: dealerId,
      activeCount: 2,
    };
  }

  return {
    dealerId,
    smallBlindId: active[(dealerIdxInActive + 1) % activeCount].id,
    bigBlindId: active[(dealerIdxInActive + 2) % activeCount].id,
    utgId: active[(dealerIdxInActive + 3) % activeCount].id,
    activeCount,
  };
}

export function getAdjacentActivePlayerId(
  players: readonly TexasPlayer[],
  currentDealerId: string | null,
  direction: 'next' | 'prev',
): string | null {
  if (players.length === 0) return null;
  const startIdx = currentDealerId ? players.findIndex((p) => p.id === currentDealerId) : -1;
  if (startIdx === -1) {
    return players.find((p) => p.status === 'playing')?.id ?? null;
  }

  for (let step = 1; step <= players.length; step += 1) {
    const idx =
      (startIdx + (direction === 'prev' ? -step : step) + players.length * 2) % players.length;
    if (players[idx].status === 'playing') {
      return players[idx].id;
    }
  }
  return null;
}

export function shufflePlayerOrder(playerIds: readonly string[]): string[] {
  const copy = [...playerIds];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export function computeTexasStats(game: TexasGameState): Record<string, TexasPlayerStats> {
  const stats: Record<string, TexasPlayerStats> = {};
  for (const p of game.players) {
    stats[p.id] = {
      playerId: p.id,
      buyInCount: 0,
      totalBuyInChips: 0,
      totalBuyInCash: 0,
      finalChips: p.finalChips,
      cashOutValue: p.finalChips !== null ? chipsToCash(p.finalChips, game.rules) : null,
      netChips: null,
      netCash: null,
    };
  }

  for (const entry of game.entries) {
    const st = stats[entry.playerId];
    if (!st) continue;
    st.buyInCount += 1;
    st.totalBuyInChips = roundMoney(st.totalBuyInChips + entry.chips);
    st.totalBuyInCash = roundMoney(st.totalBuyInCash + entry.cash);
  }

  for (const p of game.players) {
    const st = stats[p.id];
    if (st.finalChips !== null && st.cashOutValue !== null) {
      st.netChips = roundMoney(st.finalChips - st.totalBuyInChips);
      st.netCash = roundMoney(st.cashOutValue - st.totalBuyInCash);
    }
  }

  return stats;
}

export function computeTexasTableTotals(
  game: TexasGameState,
  stats: Record<string, TexasPlayerStats>,
): TexasTableTotals {
  let totalBuyInCount = 0;
  let totalBuyInChips = 0;
  let totalBuyInCash = 0;
  let countedPlayers = 0;
  let uncountedPlayers = 0;
  let totalCountedChips = 0;
  let totalCountedCash = 0;

  for (const p of game.players) {
    const st = stats[p.id];
    if (!st) continue;
    totalBuyInCount += st.buyInCount;
    totalBuyInChips = roundMoney(totalBuyInChips + st.totalBuyInChips);
    totalBuyInCash = roundMoney(totalBuyInCash + st.totalBuyInCash);
    if (st.finalChips !== null && st.cashOutValue !== null) {
      countedPlayers += 1;
      totalCountedChips = roundMoney(totalCountedChips + st.finalChips);
      totalCountedCash = roundMoney(totalCountedCash + st.cashOutValue);
    } else {
      uncountedPlayers += 1;
    }
  }

  const discrepancyChips = roundMoney(totalCountedChips - totalBuyInChips);
  const discrepancyCash = roundMoney(totalCountedCash - totalBuyInCash);
  const isBalanced = uncountedPlayers === 0 && Math.abs(discrepancyChips) < 0.001;

  return {
    totalBuyInCount,
    totalBuyInChips,
    totalBuyInCash,
    countedPlayers,
    uncountedPlayers,
    totalCountedChips,
    totalCountedCash,
    discrepancyChips,
    discrepancyCash,
    isBalanced,
  };
}

export function computeTexasTransfers(
  players: readonly TexasPlayer[],
  stats: Record<string, TexasPlayerStats>,
): TexasTransfer[] {
  const debtors: Array<{ id: string; amount: number }> = [];
  const creditors: Array<{ id: string; amount: number }> = [];

  for (const p of players) {
    const net = stats[p.id]?.netCash;
    if (net === null || net === undefined) continue;
    const rounded = roundMoney(net);
    if (rounded < -0.001) {
      debtors.push({ id: p.id, amount: -rounded });
    } else if (rounded > 0.001) {
      creditors.push({ id: p.id, amount: rounded });
    }
  }

  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  const transfers: TexasTransfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const amount = roundMoney(Math.min(debtors[i].amount, creditors[j].amount));
    if (amount > 0.001) {
      transfers.push({ fromId: debtors[i].id, toId: creditors[j].id, amount });
    }
    debtors[i].amount = roundMoney(debtors[i].amount - amount);
    creditors[j].amount = roundMoney(creditors[j].amount - amount);
    if (debtors[i].amount <= 0.001) i += 1;
    if (creditors[j].amount <= 0.001) j += 1;
  }

  return transfers;
}

export function toTexasSummary(game: TexasGameState, role: GameAccessRole): TexasGameSummary {
  const totalPotCash = roundMoney(game.entries.reduce((acc, e) => acc + e.cash, 0));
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
    buyInCount: game.entries.length,
    totalPotCash,
    rules: game.rules,
    updatedAt: game.updatedAt,
  };
}
