import { describe, expect, it } from 'vitest';
import {
  applyAmountSettlement,
  computePlayerSummary,
  getCardMultiplier,
  getCellEffective,
  getCellRemaining,
  validateRoundEntries,
  validateRules,
} from '../shared/scoring.ts';
import type { MultiplierRules, RoundEntry } from '../shared/types.ts';

describe('validateRules', () => {
  it('accepts valid 雙炒 / 三炒 thresholds and disabled rules', () => {
    expect(validateRules({ enabled: true, doubleAt: 10, tripleAt: 13 })).toBeNull();
    expect(validateRules({ enabled: true, doubleAt: 8, tripleAt: 10 })).toBeNull();
    expect(validateRules({ enabled: true, doubleAt: 13, tripleAt: null })).toBeNull();
    expect(validateRules({ enabled: false, doubleAt: 99, tripleAt: 1 })).toBeNull();
  });

  it('rejects invalid thresholds when enabled', () => {
    expect(validateRules({ enabled: true, doubleAt: 1, tripleAt: 13 })).not.toBeNull();
    expect(validateRules({ enabled: true, doubleAt: 10, tripleAt: 10 })).not.toBeNull();
    expect(validateRules({ enabled: true, doubleAt: 10, tripleAt: 14 })).not.toBeNull();
  });
});

describe('multipliers and effective values', () => {
  it('supports custom 8+/11+ rules', () => {
    const rules: MultiplierRules = { enabled: true, doubleAt: 8, tripleAt: 11 };
    expect(getCardMultiplier(0, rules)).toBe(1);
    expect(getCardMultiplier(7, rules)).toBe(1);
    expect(getCardMultiplier(8, rules)).toBe(2);
    expect(getCardMultiplier(10, rules)).toBe(2);
    expect(getCardMultiplier(11, rules)).toBe(3);
    expect(getCardMultiplier(13, rules)).toBe(3);

    expect(getCellEffective(8, rules)).toBe(16);
    expect(getCellEffective(11, rules)).toBe(33);
  });

  it('supports disabled tripleAt and disabled multipliers', () => {
    const doubleOnly: MultiplierRules = { enabled: true, doubleAt: 9, tripleAt: null };
    expect(getCardMultiplier(13, doubleOnly)).toBe(2);
    expect(getCellEffective(13, doubleOnly)).toBe(26);

    const rawOnly: MultiplierRules = { enabled: false, doubleAt: 8, tripleAt: 10 };
    expect(getCardMultiplier(13, rawOnly)).toBe(1);
    expect(getCellEffective(13, rawOnly)).toBe(13);
  });
});

describe('validateRoundEntries', () => {
  it('requires exact 4 active players with integer cards 0..13', () => {
    expect(validateRoundEntries({ a: 0, b: 3, c: 10, d: 13 }, ['a', 'b', 'c', 'd'])).toBeNull();
    expect(validateRoundEntries({ a: 0, b: 3, c: 10 }, ['a', 'b', 'c', 'd'])).not.toBeNull();
    expect(validateRoundEntries({ a: 0, b: 3, c: 10, e: 2 }, ['a', 'b', 'c', 'd'])).not.toBeNull();
    expect(validateRoundEntries({ a: 0, b: -1, c: 10, d: 5 }, ['a', 'b', 'c', 'd'])).not.toBeNull();
    expect(validateRoundEntries({ a: 0, b: 14, c: 10, d: 5 }, ['a', 'b', 'c', 'd'])).not.toBeNull();
    expect(validateRoundEntries({ a: 0, b: 2.5, c: 10, d: 5 }, ['a', 'b', 'c', 'd'])).not.toBeNull();
  });
});

describe('sat-out players and 找數 settlement math', () => {
  const rules: MultiplierRules = { enabled: true, doubleAt: 10, tripleAt: 13 };
  const rounds: RoundEntry[] = [
    {
      id: 'r1',
      roundNumber: 1,
      entries: {
        p1: { cards: 0, settledPoints: 0 },
        p2: { cards: 10, settledPoints: 0 }, // effective 20
        p3: { cards: 5, settledPoints: 0 },
        p4: { cards: 3, settledPoints: 0 },
      },
      createdAt: '2026-12-31T00:00:00Z',
    },
    {
      id: 'r2',
      roundNumber: 2,
      entries: {
        p1: { cards: 4, settledPoints: 0 },
        p2: { cards: 6, settledPoints: 0 }, // effective 6
        p3: { cards: 0, settledPoints: 0 },
        p5: { cards: 13, settledPoints: 0 }, // p4 sat out, p5 subbed in (effective 39)
      },
      createdAt: '2026-12-31T00:05:00Z',
    },
  ];

  it('ignores sat-out rounds in player summary', () => {
    const p4 = computePlayerSummary('p4', rounds, rules);
    expect(p4.roundsPlayed).toBe(1);
    expect(p4.unpaidTotal).toBe(3);
    expect(p4.rawCardsTotal).toBe(3);

    const p5 = computePlayerSummary('p5', rounds, rules);
    expect(p5.roundsPlayed).toBe(1);
    expect(p5.unpaidTotal).toBe(39);
    expect(p5.rawCardsTotal).toBe(13);
  });

  it('applies oldest-first whole and partial 找數 and excludes settled points from total', () => {
    const settled = applyAmountSettlement(rounds, 'p2', 22, rules);
    expect(settled.settledNow).toBe(22);
    expect(settled.affectedRounds).toBe(2);

    expect(getCellRemaining(settled.rounds[0].entries.p2, rules)).toBe(0);
    expect(getCellRemaining(settled.rounds[1].entries.p2, rules)).toBe(4);

    const p2Summary = computePlayerSummary('p2', settled.rounds, rules);
    expect(p2Summary.grossTotal).toBe(26);
    expect(p2Summary.settledTotal).toBe(22);
    expect(p2Summary.unpaidTotal).toBe(4);
  });
});
