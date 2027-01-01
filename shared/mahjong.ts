import type { GameAccessRole, GameStatus, StorageBackend } from './types.js';

export type MahjongWind = 'east' | 'south' | 'west' | 'north';
export type MahjongScoringPreset = 'half_spicy' | 'full_spicy';
export type MahjongShooterRule = 'full_shooter' | 'half_shooter';
export type MahjongWinType = 'discard' | 'self_draw' | 'bao_self_draw' | 'draw' | 'false_win';

export const WIND_ORDER: readonly MahjongWind[] = ['east', 'south', 'west', 'north'] as const;

export const WIND_LABEL_ZH: Record<MahjongWind, string> = {
  east: '東',
  south: '南',
  west: '西',
  north: '北',
};

export const WIND_LABEL_EN: Record<MahjongWind, string> = {
  east: 'E',
  south: 'S',
  west: 'W',
  north: 'N',
};

export interface MahjongRules {
  /** 'half_spicy' = 半辣上, 'full_spicy' = 辣辣上 */
  preset: MahjongScoringPreset;
  /** 'full_shooter' = 全銃, 'half_shooter' = 半銃 */
  shooterRule: MahjongShooterRule;
  minFan: number;
  maxFan: number;
  /** Scalar multiplier for payout table (e.g. 0.5, 1, 2). */
  stakeMultiplier: number;
  drawKeepsDealer: boolean;
}

export const DEFAULT_MAHJONG_RULES: MahjongRules = {
  preset: 'half_spicy',
  shooterRule: 'full_shooter',
  minFan: 3,
  maxFan: 10,
  stakeMultiplier: 1,
  drawKeepsDealer: true,
};

/** Authentic HK Half-Spicy (半辣上) per-loser self-draw share indexed by fan 0..13. */
export const HALF_SPICY_HALF_SHARE: readonly number[] = [
  1, 2, 4, 8, 16, 24, 32, 48, 64, 96, 128, 192, 256, 384,
];

export interface MahjongFanPattern {
  id: string;
  zh: string;
  en: string;
  fan: number;
}

export const HK_FAN_PATTERNS: readonly MahjongFanPattern[] = [
  { id: 'ping_hu', zh: '平糊', en: 'All Chows', fan: 1 },
  { id: 'concealed', zh: '門前清', en: 'Concealed', fan: 1 },
  { id: 'self_draw', zh: '自摸', en: 'Self-Draw', fan: 1 },
  { id: 'flower', zh: '正花/無花', en: 'Flower', fan: 1 },
  { id: 'dragon_wind', zh: '番子', en: 'Dragon/Wind', fan: 1 },
  { id: 'bonus', zh: '搶槓/槓上開花/海底', en: 'Bonus Win', fan: 1 },
  { id: 'all_pungs', zh: '對對糊', en: 'All Pungs', fan: 3 },
  { id: 'mixed_flush', zh: '混一色', en: 'Mixed Flush', fan: 3 },
  { id: 'mixed_terminals', zh: '花么九', en: 'Mixed Terminals', fan: 4 },
  { id: 'small_dragons', zh: '小三元', en: 'Small Dragons', fan: 5 },
  { id: 'small_winds', zh: '小四喜', en: 'Small Winds', fan: 6 },
  { id: 'pure_flush', zh: '清一色', en: 'Pure Flush', fan: 7 },
  { id: 'big_dragons', zh: '大三元', en: 'Big Dragons', fan: 8 },
  { id: 'concealed_pungs', zh: '坎坎糊', en: '4 Concealed Pungs', fan: 8 },
  { id: 'all_honors', zh: '字一色', en: 'All Honors', fan: 10 },
  { id: 'limit_13', zh: '十三么/大四喜/天糊', en: 'Limit Hand', fan: 13 },
] as const;

export interface MahjongPlayer {
  id: string;
  name: string;
  seatIndex?: 0 | 1 | 2 | 3;
}

export type ActiveMahjongPlayer = MahjongPlayer & {
  seatIndex: 0 | 1 | 2 | 3;
};

export interface MahjongHand {
  id: string;
  handNumber: number;
  prevailingWind: MahjongWind;
  dealerSeat: 0 | 1 | 2 | 3;
  dealerStreak: number;
  winType: MahjongWinType;
  fan: number;
  winnerId: string | null;
  winnerSeat?: 0 | 1 | 2 | 3 | null;
  loserId: string | null;
  note?: string;
  deltas: Record<string, number>;
  createdAt: string;
}

export interface MahjongGameState {
  id: string;
  title: string;
  hostUserId: string;
  hostName: string;
  inviteToken?: string;
  status: GameStatus;
  startedAt: string;
  endedAt: string | null;
  players: MahjongPlayer[];
  activePlayerIds: [string, string, string, string];
  rules: MahjongRules;
  prevailingWind: MahjongWind;
  dealerSeat: 0 | 1 | 2 | 3;
  dealerStreak: number;
  hands: MahjongHand[];
  createdAt: string;
  updatedAt: string;
}

export interface MahjongGameSummary {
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
  handCount: number;
  rules: MahjongRules;
  prevailingWind: MahjongWind;
  updatedAt: string;
}

export interface MahjongPlayerStats {
  playerId: string;
  handsPlayed: number;
  netScore: number;
  wins: number;
  selfDraws: number;
  discardLosses: number;
  baoLosses: number;
}

export interface MahjongTransfer {
  fromId: string;
  toId: string;
  amount: number;
}

export interface CreateMahjongInput {
  title?: string;
  playerNames: [string, string, string, string] | string[];
  rules?: MahjongRules;
}

export interface AddMahjongHandInput {
  winType: MahjongWinType;
  fan: number;
  winnerId: string | null;
  loserId: string | null;
  note?: string;
}

export type MahjongPatchInput =
  | { action: 'addHand'; hand: AddMahjongHandInput }
  | { action: 'deleteHand'; handId?: string }
  | { action: 'resetHands' }
  | { action: 'renamePlayer'; playerId: string; name: string }
  | { action: 'swapPlayer'; activePlayerId: string; benchPlayerId: string }
  | { action: 'addPlayer'; name: string }
  | { action: 'setDealer'; dealerSeat: 0 | 1 | 2 | 3; prevailingWind?: MahjongWind }
  | { action: 'endSession' }
  | { action: 'reopenSession' }
  | { action: 'rotateInvite' }
  | { action: 'save'; inviteToken?: string | null }
  | { action: 'unsave' };

export interface MahjongListResponse {
  hosted: MahjongGameSummary[];
  saved: MahjongGameSummary[];
  storageBackend: StorageBackend;
}

export interface MahjongGameResponse {
  game: MahjongGameState;
  role: GameAccessRole;
  isSaved: boolean;
  storageBackend: StorageBackend;
}

export function validateMahjongRules(rules: MahjongRules): string | null {
  if (!rules) return 'Mahjong rules are required.';
  if (rules.preset !== 'half_spicy' && rules.preset !== 'full_spicy') {
    return 'Invalid scoring preset.';
  }
  if (rules.shooterRule !== 'full_shooter' && rules.shooterRule !== 'half_shooter') {
    return 'Invalid shooter rule.';
  }
  if (!Number.isInteger(rules.minFan) || rules.minFan < 0 || rules.minFan > 13) {
    return 'Min fan must be an integer between 0 and 13.';
  }
  if (!Number.isInteger(rules.maxFan) || rules.maxFan < rules.minFan || rules.maxFan > 13) {
    return 'Max fan must be an integer between minFan and 13.';
  }
  if (!Number.isFinite(rules.stakeMultiplier) || rules.stakeMultiplier <= 0 || rules.stakeMultiplier > 100_000) {
    return 'Stake multiplier must be a positive number.';
  }
  return null;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function getBaseHalfShare(fan: number, preset: MahjongScoringPreset): number {
  const maxIdx = HALF_SPICY_HALF_SHARE.length - 1;
  const clamped = Math.max(0, Math.min(maxIdx, Math.floor(fan)));
  return preset === 'half_spicy' ? HALF_SPICY_HALF_SHARE[clamped] : 2 ** clamped;
}

export function getHalfShare(fan: number, rules: MahjongRules): number {
  const maxIdx = Math.min(HALF_SPICY_HALF_SHARE.length - 1, Math.max(0, rules.maxFan));
  const clamped = Math.max(0, Math.min(maxIdx, Math.floor(fan)));
  const base = getBaseHalfShare(clamped, rules.preset);
  return roundMoney(base * rules.stakeMultiplier);
}

export function computeStakeMultiplierFromStartingScore(
  startingScore: number,
  minFan: number,
  preset: MahjongScoringPreset,
): number {
  const baseHalf = getBaseHalfShare(minFan, preset);
  if (!Number.isFinite(startingScore) || startingScore <= 0 || baseHalf <= 0) {
    return 1;
  }
  return startingScore / (2 * baseHalf);
}

export function getStartingScore(rules: MahjongRules): number {
  return roundMoney(2 * getHalfShare(rules.minFan, rules));
}

export interface MahjongFanPayoutRow {
  fan: number;
  discardWin: number;
  discardShooterPays: number;
  discardOtherPays: number;
  selfDrawEachPays: number;
  selfDrawWin: number;
  isStart: boolean;
  isLimit: boolean;
}

export function getMahjongPayoutTable(rules: MahjongRules): MahjongFanPayoutRow[] {
  const rows: MahjongFanPayoutRow[] = [];
  for (let fan = rules.minFan; fan <= rules.maxFan; fan++) {
    const halfShare = getHalfShare(fan, rules);
    const discardWin = roundMoney(2 * halfShare);
    const otherPay = rules.shooterRule === 'half_shooter' ? roundMoney(halfShare / 2) : 0;
    const shooterPay =
      rules.shooterRule === 'half_shooter' ? roundMoney(discardWin - 2 * otherPay) : discardWin;
    rows.push({
      fan,
      discardWin,
      discardShooterPays: shooterPay,
      discardOtherPays: otherPay,
      selfDrawEachPays: halfShare,
      selfDrawWin: roundMoney(3 * halfShare),
      isStart: fan === rules.minFan,
      isLimit: fan === rules.maxFan,
    });
  }
  return rows;
}

export function validateMahjongHandInput(
  players: readonly MahjongPlayer[],
  input: AddMahjongHandInput,
  rules: MahjongRules,
): string | null {
  const playerIds = new Set(players.map((p) => p.id));
  const { winType, winnerId, loserId, fan } = input;

  if (winType === 'draw') {
    return null;
  }

  if (winType === 'false_win') {
    if (!loserId || !playerIds.has(loserId)) {
      return 'Please select the player who declared a false win.';
    }
    if (!Number.isInteger(fan) || fan < 0 || fan > rules.maxFan) {
      return `Fan must be between 0 and ${rules.maxFan}.`;
    }
    return null;
  }

  if (!winnerId || !playerIds.has(winnerId)) {
    return 'Please select the winner.';
  }
  if (!Number.isInteger(fan) || fan < rules.minFan || fan > rules.maxFan) {
    return `Fan must be between ${rules.minFan} and ${rules.maxFan}.`;
  }

  if (winType === 'discard' || winType === 'bao_self_draw') {
    if (!loserId || !playerIds.has(loserId)) {
      return 'Please select the losing/responsible player.';
    }
    if (loserId === winnerId) {
      return 'Winner and loser cannot be the same player.';
    }
  }

  return null;
}

export function computeMahjongHandDeltas(
  players: readonly MahjongPlayer[],
  input: AddMahjongHandInput,
  rules: MahjongRules,
): Record<string, number> {
  const deltas: Record<string, number> = {};
  for (const p of players) deltas[p.id] = 0;

  if (input.winType === 'draw') {
    return deltas;
  }

  const effectiveFan = input.winType === 'false_win' ? input.fan || rules.maxFan : input.fan;
  const halfShare = getHalfShare(effectiveFan, rules);

  if (input.winType === 'self_draw' && input.winnerId) {
    for (const p of players) {
      deltas[p.id] = p.id === input.winnerId ? roundMoney(3 * halfShare) : roundMoney(-halfShare);
    }
    return deltas;
  }

  if (input.winType === 'bao_self_draw' && input.winnerId && input.loserId) {
    deltas[input.winnerId] = roundMoney(3 * halfShare);
    deltas[input.loserId] = roundMoney(-3 * halfShare);
    return deltas;
  }

  if (input.winType === 'discard' && input.winnerId && input.loserId) {
    const winTotal = roundMoney(2 * halfShare);
    if (rules.shooterRule === 'full_shooter') {
      deltas[input.winnerId] = winTotal;
      deltas[input.loserId] = -winTotal;
    } else {
      const otherPay = roundMoney(halfShare / 2);
      const shooterPay = roundMoney(winTotal - 2 * otherPay);
      deltas[input.winnerId] = winTotal;
      deltas[input.loserId] = -shooterPay;
      for (const p of players) {
        if (p.id !== input.winnerId && p.id !== input.loserId) {
          deltas[p.id] = -otherPay;
        }
      }
    }
    return deltas;
  }

  if (input.winType === 'false_win' && input.loserId) {
    for (const p of players) {
      deltas[p.id] = p.id === input.loserId ? roundMoney(-3 * halfShare) : roundMoney(halfShare);
    }
    return deltas;
  }

  return deltas;
}

export function advanceDealer(
  prevailingWind: MahjongWind,
  dealerSeat: 0 | 1 | 2 | 3,
): { prevailingWind: MahjongWind; dealerSeat: 0 | 1 | 2 | 3; dealerStreak: number } {
  const nextSeat = ((dealerSeat + 1) % 4) as 0 | 1 | 2 | 3;
  if (nextSeat === 0) {
    const windIdx = WIND_ORDER.indexOf(prevailingWind);
    const nextWind = WIND_ORDER[(windIdx + 1) % WIND_ORDER.length];
    return { prevailingWind: nextWind, dealerSeat: nextSeat, dealerStreak: 0 };
  }
  return { prevailingWind, dealerSeat: nextSeat, dealerStreak: 0 };
}

export function normalizeMahjongGame(raw: MahjongGameState): MahjongGameState {
  const players = Array.isArray(raw.players) ? raw.players : [];
  const validIds = new Set(players.map((p) => p.id));
  const activeIds: string[] = [];

  if (Array.isArray(raw.activePlayerIds)) {
    for (const id of raw.activePlayerIds) {
      if (validIds.has(id) && !activeIds.includes(id)) {
        activeIds.push(id);
        if (activeIds.length === 4) break;
      }
    }
  }
  if (activeIds.length < 4) {
    for (const p of players) {
      if (!activeIds.includes(p.id)) {
        activeIds.push(p.id);
        if (activeIds.length === 4) break;
      }
    }
  }

  const normalizedPlayers: MahjongPlayer[] = players.map((p) => {
    const seatIdx = activeIds.indexOf(p.id);
    if (seatIdx >= 0 && seatIdx < 4) {
      return { id: p.id, name: p.name, seatIndex: seatIdx as 0 | 1 | 2 | 3 };
    }
    return { id: p.id, name: p.name };
  });

  return {
    ...raw,
    players: normalizedPlayers,
    activePlayerIds: [activeIds[0], activeIds[1], activeIds[2], activeIds[3]] as [
      string,
      string,
      string,
      string,
    ],
  };
}

export function getActiveMahjongPlayers(
  game: Pick<MahjongGameState, 'players' | 'activePlayerIds'>,
): ActiveMahjongPlayer[] {
  const normalized =
    Array.isArray(game.activePlayerIds) && game.activePlayerIds.length === 4
      ? game
      : normalizeMahjongGame(game as MahjongGameState);

  const byId = new Map(normalized.players.map((p) => [p.id, p]));
  const result: ActiveMahjongPlayer[] = [];
  for (let seat = 0; seat < 4; seat++) {
    const p = byId.get(normalized.activePlayerIds[seat]);
    if (p) {
      result.push({ id: p.id, name: p.name, seatIndex: seat as 0 | 1 | 2 | 3 });
    }
  }
  return result;
}

export function getBenchMahjongPlayers(
  game: Pick<MahjongGameState, 'players' | 'activePlayerIds'>,
): MahjongPlayer[] {
  const normalized =
    Array.isArray(game.activePlayerIds) && game.activePlayerIds.length === 4
      ? game
      : normalizeMahjongGame(game as MahjongGameState);
  const activeSet = new Set(normalized.activePlayerIds);
  return normalized.players.filter((p) => !activeSet.has(p.id));
}

export function computeDealerStateAfterHands(
  players: readonly MahjongPlayer[],
  hands: readonly MahjongHand[],
  rules: MahjongRules,
): { prevailingWind: MahjongWind; dealerSeat: 0 | 1 | 2 | 3; dealerStreak: number } {
  let prevailingWind: MahjongWind = 'east';
  let dealerSeat: 0 | 1 | 2 | 3 = 0;
  let dealerStreak = 0;

  for (const hand of hands) {
    if (hand.winType === 'false_win') {
      continue;
    }
    if (hand.winType === 'draw') {
      if (rules.drawKeepsDealer) {
        dealerStreak += 1;
      } else {
        const next = advanceDealer(prevailingWind, dealerSeat);
        prevailingWind = next.prevailingWind;
        dealerSeat = next.dealerSeat;
        dealerStreak = next.dealerStreak;
      }
      continue;
    }

    const winnerSeat =
      hand.winnerSeat !== undefined && hand.winnerSeat !== null
        ? hand.winnerSeat
        : players.find((p) => p.id === hand.winnerId)?.seatIndex ?? null;
    if (winnerSeat !== null && winnerSeat === dealerSeat) {
      dealerStreak += 1;
    } else {
      const next = advanceDealer(prevailingWind, dealerSeat);
      prevailingWind = next.prevailingWind;
      dealerSeat = next.dealerSeat;
      dealerStreak = next.dealerStreak;
    }
  }

  return { prevailingWind, dealerSeat, dealerStreak };
}

export function computeMahjongStats(game: MahjongGameState): Record<string, MahjongPlayerStats> {
  const stats: Record<string, MahjongPlayerStats> = {};
  for (const p of game.players) {
    stats[p.id] = {
      playerId: p.id,
      handsPlayed: 0,
      netScore: 0,
      wins: 0,
      selfDraws: 0,
      discardLosses: 0,
      baoLosses: 0,
    };
  }

  for (const hand of game.hands) {
    for (const p of game.players) {
      if (Object.prototype.hasOwnProperty.call(hand.deltas, p.id)) {
        stats[p.id].handsPlayed += 1;
        stats[p.id].netScore = roundMoney(stats[p.id].netScore + (hand.deltas[p.id] ?? 0));
      }
    }
    if (hand.winType === 'self_draw' && hand.winnerId && stats[hand.winnerId]) {
      stats[hand.winnerId].wins += 1;
      stats[hand.winnerId].selfDraws += 1;
    } else if (hand.winType === 'bao_self_draw') {
      if (hand.winnerId && stats[hand.winnerId]) {
        stats[hand.winnerId].wins += 1;
        stats[hand.winnerId].selfDraws += 1;
      }
      if (hand.loserId && stats[hand.loserId]) {
        stats[hand.loserId].baoLosses += 1;
      }
    } else if (hand.winType === 'discard') {
      if (hand.winnerId && stats[hand.winnerId]) {
        stats[hand.winnerId].wins += 1;
      }
      if (hand.loserId && stats[hand.loserId]) {
        stats[hand.loserId].discardLosses += 1;
      }
    }
  }

  return stats;
}

export function computeMinTransfers(
  players: readonly MahjongPlayer[],
  stats: Record<string, MahjongPlayerStats>,
): MahjongTransfer[] {
  const debtors: Array<{ id: string; amount: number }> = [];
  const creditors: Array<{ id: string; amount: number }> = [];

  for (const p of players) {
    const net = roundMoney(stats[p.id]?.netScore ?? 0);
    if (net < -0.001) {
      debtors.push({ id: p.id, amount: -net });
    } else if (net > 0.001) {
      creditors.push({ id: p.id, amount: net });
    }
  }

  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  const transfers: MahjongTransfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const transferAmt = roundMoney(Math.min(debtors[i].amount, creditors[j].amount));
    if (transferAmt > 0.001) {
      transfers.push({
        fromId: debtors[i].id,
        toId: creditors[j].id,
        amount: transferAmt,
      });
    }
    debtors[i].amount = roundMoney(debtors[i].amount - transferAmt);
    creditors[j].amount = roundMoney(creditors[j].amount - transferAmt);
    if (debtors[i].amount <= 0.001) i += 1;
    if (creditors[j].amount <= 0.001) j += 1;
  }

  return transfers;
}

export function toMahjongSummary(
  game: MahjongGameState,
  role: GameAccessRole,
): MahjongGameSummary {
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
    handCount: game.hands.length,
    rules: game.rules,
    prevailingWind: game.prevailingWind,
    updatedAt: game.updatedAt,
  };
}
