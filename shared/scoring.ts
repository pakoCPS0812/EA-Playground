import type {
  MultiplierRules,
  PlayerSummary,
  RoundCell,
  RoundEntry,
  ScoringMode,
} from './types.js';

export const DEFAULT_RULES: MultiplierRules = {
  enabled: true,
  doubleAt: 10,
  tripleAt: 13,
  scoringMode: 'place_winning',
};

export function getScoringMode(rules?: MultiplierRules): ScoringMode {
  return rules?.scoringMode === 'last_man_losing' ? 'last_man_losing' : 'place_winning';
}

export const RULE_PRESETS: Array<{ label: string; sublabel: string; rules: MultiplierRules }> = [
  {
    label: '10+ 雙炒 / 13 三炒',
    sublabel: '2× at 10–12 · 3× at 13',
    rules: { enabled: true, doubleAt: 10, tripleAt: 13 },
  },
  {
    label: '8+ 雙炒 / 10+ 三炒',
    sublabel: '2× at 8–9 · 3× at 10–13',
    rules: { enabled: true, doubleAt: 8, tripleAt: 10 },
  },
  {
    label: '無炒 (Raw 1×)',
    sublabel: 'Card counts only',
    rules: { enabled: false, doubleAt: 10, tripleAt: 13 },
  },
];

export function formatRulesLabel(rules: MultiplierRules): string {
  const modeSuffix = getScoringMode(rules) === 'last_man_losing' ? ' · 包尾獨輸' : '';
  if (!rules.enabled) return `無炒 (1×)${modeSuffix}`;
  const dbl = `雙炒 ≥${rules.doubleAt} (2×)`;
  if (rules.tripleAt === null) return `${dbl}${modeSuffix}`;
  return `${dbl} · 三炒 ≥${rules.tripleAt} (3×)${modeSuffix}`;
}

export function validateRules(rules: MultiplierRules): string | null {
  if (!rules || typeof rules.enabled !== 'boolean') {
    return 'Multiplier rules are invalid.';
  }
  if (
    rules.scoringMode !== undefined &&
    rules.scoringMode !== 'place_winning' &&
    rules.scoringMode !== 'last_man_losing'
  ) {
    return 'Scoring mode must be either place_winning or last_man_losing.';
  }
  if (!rules.enabled) {
    return null;
  }
  if (!Number.isInteger(rules.doubleAt) || rules.doubleAt < 2 || rules.doubleAt > 13) {
    return '雙炒 (2×) threshold must be an integer between 2 and 13.';
  }
  if (rules.tripleAt !== null) {
    if (!Number.isInteger(rules.tripleAt) || rules.tripleAt <= rules.doubleAt || rules.tripleAt > 13) {
      return `三炒 (3×) threshold must be an integer between ${rules.doubleAt + 1} and 13.`;
    }
  }
  return null;
}

export function getCardMultiplier(cards: number, rules: MultiplierRules): 1 | 2 | 3 {
  if (!rules.enabled || cards <= 0) return 1;
  if (rules.tripleAt !== null && cards >= rules.tripleAt) return 3;
  if (cards >= rules.doubleAt) return 2;
  return 1;
}

export function getCellEffective(cards: number, rules: MultiplierRules): number {
  return cards * getCardMultiplier(cards, rules);
}

export function getCellRemaining(cell: RoundCell, rules: MultiplierRules): number {
  const effective = getCellEffective(cell.cards, rules);
  const clampedSettled = Math.min(Math.max(0, cell.settledPoints), effective);
  return Math.max(0, effective - clampedSettled);
}

export function isCellFullySettled(cell: RoundCell, rules: MultiplierRules): boolean {
  const effective = getCellEffective(cell.cards, rules);
  return effective > 0 && cell.settledPoints >= effective;
}

export function isCellPartiallySettled(cell: RoundCell, rules: MultiplierRules): boolean {
  const effective = getCellEffective(cell.cards, rules);
  return cell.settledPoints > 0 && cell.settledPoints < effective;
}

export function getRoundMaxCards(entries: Record<string, RoundCell | number>): number {
  let max = 0;
  for (const val of Object.values(entries)) {
    const cards = typeof val === 'number' ? val : val?.cards ?? 0;
    if (cards > max) max = cards;
  }
  return max;
}

export function isPlayerCountedInRound(
  cards: number,
  entries: Record<string, RoundCell | number>,
  rules: MultiplierRules,
): boolean {
  if (cards <= 0) return false;
  if (getScoringMode(rules) === 'last_man_losing') {
    const maxCards = getRoundMaxCards(entries);
    return maxCards > 0 && cards === maxCards;
  }
  return true;
}

export function getRoundCellEffective(
  round: Pick<RoundEntry, 'entries'>,
  playerId: string,
  rules: MultiplierRules,
): number {
  const cell = round.entries[playerId];
  if (!cell) return 0;
  if (!isPlayerCountedInRound(cell.cards, round.entries, rules)) return 0;
  return getCellEffective(cell.cards, rules);
}

export function getRoundCellMultiplier(
  round: Pick<RoundEntry, 'entries'>,
  playerId: string,
  rules: MultiplierRules,
): 1 | 2 | 3 {
  const cell = round.entries[playerId];
  if (!cell) return 1;
  if (!isPlayerCountedInRound(cell.cards, round.entries, rules)) return 1;
  return getCardMultiplier(cell.cards, rules);
}

export function getRoundCellRemaining(
  round: Pick<RoundEntry, 'entries'>,
  playerId: string,
  rules: MultiplierRules,
): number {
  const cell = round.entries[playerId];
  if (!cell) return 0;
  const effective = getRoundCellEffective(round, playerId, rules);
  const clampedSettled = Math.min(Math.max(0, cell.settledPoints), effective);
  return Math.max(0, effective - clampedSettled);
}

export function isRoundCellFullySettled(
  round: Pick<RoundEntry, 'entries'>,
  playerId: string,
  rules: MultiplierRules,
): boolean {
  const cell = round.entries[playerId];
  if (!cell) return false;
  const effective = getRoundCellEffective(round, playerId, rules);
  return effective > 0 && cell.settledPoints >= effective;
}

export function isRoundCellPartiallySettled(
  round: Pick<RoundEntry, 'entries'>,
  playerId: string,
  rules: MultiplierRules,
): boolean {
  const cell = round.entries[playerId];
  if (!cell) return false;
  const effective = getRoundCellEffective(round, playerId, rules);
  return cell.settledPoints > 0 && cell.settledPoints < effective;
}

export function validateRoundEntries(
  entries: unknown,
  expectedPlayerIds: readonly string[],
): string | null {
  if (!entries || typeof entries !== 'object' || Array.isArray(entries)) {
    return 'Round entries must be an object mapping each active player ID to card count.';
  }
  const record = entries as Record<string, unknown>;
  const keys = Object.keys(record);

  if (keys.length !== expectedPlayerIds.length) {
    return `Round must include exactly ${expectedPlayerIds.length} active players.`;
  }

  for (const playerId of expectedPlayerIds) {
    if (!(playerId in record)) {
      return `Missing card count for active player "${playerId}".`;
    }
    const value = record[playerId];
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 13) {
      return `Card count must be an integer between 0 and 13.`;
    }
  }

  return null;
}

export function clampRoundsSettlement(rounds: RoundEntry[], rules: MultiplierRules): RoundEntry[] {
  return rounds.map((round) => {
    const nextEntries: Record<string, RoundCell> = {};
    for (const [playerId, cell] of Object.entries(round.entries)) {
      const effective = getRoundCellEffective(round, playerId, rules);
      nextEntries[playerId] = {
        cards: cell.cards,
        settledPoints: Math.min(Math.max(0, cell.settledPoints), effective),
      };
    }
    return { ...round, entries: nextEntries };
  });
}

export function computePlayerSummary(
  playerId: string,
  rounds: RoundEntry[],
  rules: MultiplierRules,
): PlayerSummary {
  let unpaidTotal = 0;
  let settledTotal = 0;
  let grossTotal = 0;
  let rawCardsTotal = 0;
  let wins = 0;
  let roundsPlayed = 0;

  for (const round of rounds) {
    const cell = round.entries[playerId];
    if (!cell) continue;

    roundsPlayed += 1;
    rawCardsTotal += cell.cards;
    if (cell.cards === 0) {
      wins += 1;
    }

    const effective = getRoundCellEffective(round, playerId, rules);
    const settled = Math.min(Math.max(0, cell.settledPoints), effective);
    grossTotal += effective;
    settledTotal += settled;
    unpaidTotal += Math.max(0, effective - settled);
  }

  return {
    playerId,
    unpaidTotal,
    settledTotal,
    grossTotal,
    rawCardsTotal,
    wins,
    roundsPlayed,
  };
}

export function applyAmountSettlement(
  rounds: RoundEntry[],
  playerId: string,
  amount: number,
  rules: MultiplierRules,
): { rounds: RoundEntry[]; settledNow: number; affectedRounds: number } {
  let remainingToSettle = Math.max(0, Math.floor(amount));
  let settledNow = 0;
  let affectedRounds = 0;

  const nextRounds = rounds.map((round) => {
    if (remainingToSettle <= 0) return round;
    const cell = round.entries[playerId];
    if (!cell) return round;

    const effective = getRoundCellEffective(round, playerId, rules);
    const currentSettled = Math.min(Math.max(0, cell.settledPoints), effective);
    const cellRemaining = Math.max(0, effective - currentSettled);
    if (cellRemaining <= 0) return round;

    const take = Math.min(cellRemaining, remainingToSettle);
    remainingToSettle -= take;
    settledNow += take;
    affectedRounds += 1;

    return {
      ...round,
      entries: {
        ...round.entries,
        [playerId]: {
          cards: cell.cards,
          settledPoints: currentSettled + take,
        },
      },
    };
  });

  return { rounds: nextRounds, settledNow, affectedRounds };
}
