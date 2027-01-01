import { describe, expect, it } from 'vitest';
import {
  applyAmountSettlement,
  computePlayerSummary,
  drawTieBreakCards,
  getCardMultiplier,
  getCellEffective,
  getCellRemaining,
  getRoundCellEffective,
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

describe('last_man_losing scoring mode', () => {
  const lastManRules: MultiplierRules = {
    enabled: true,
    doubleAt: 10,
    tripleAt: 13,
    scoringMode: 'last_man_losing',
  };

  it('validates scoringMode values', () => {
    expect(validateRules(lastManRules)).toBeNull();
    expect(
      validateRules({
        enabled: true,
        doubleAt: 10,
        tripleAt: 13,
        scoringMode: 'place_winning',
      }),
    ).toBeNull();
    expect(
      validateRules({
        enabled: true,
        doubleAt: 10,
        tripleAt: 13,
        scoringMode: 'invalid' as MultiplierRules['scoringMode'],
      }),
    ).not.toBeNull();
  });

  it('counts only the player(s) with the most cards in each round, including ties', () => {
    const rounds: RoundEntry[] = [
      {
        id: 'r1',
        roundNumber: 1,
        entries: {
          p1: { cards: 0, settledPoints: 0 },
          p2: { cards: 10, settledPoints: 0 }, // safe (p3 has 13)
          p3: { cards: 13, settledPoints: 0 }, // counted -> 39
          p4: { cards: 4, settledPoints: 0 }, // safe
        },
        createdAt: '2026-12-31T00:00:00Z',
      },
      {
        id: 'r2',
        roundNumber: 2,
        entries: {
          p1: { cards: 0, settledPoints: 0 },
          p2: { cards: 9, settledPoints: 0 }, // tied max -> counted 9
          p3: { cards: 4, settledPoints: 0 }, // safe
          p4: { cards: 9, settledPoints: 0 }, // tied max -> counted 9
        },
        createdAt: '2026-12-31T00:05:00Z',
      },
    ];

    expect(getRoundCellEffective(rounds[0], 'p2', lastManRules)).toBe(0);
    expect(getRoundCellEffective(rounds[0], 'p3', lastManRules)).toBe(39);
    expect(getRoundCellEffective(rounds[1], 'p2', lastManRules)).toBe(9);
    expect(getRoundCellEffective(rounds[1], 'p4', lastManRules)).toBe(9);

    expect(computePlayerSummary('p2', rounds, lastManRules).unpaidTotal).toBe(9);
    expect(computePlayerSummary('p3', rounds, lastManRules).unpaidTotal).toBe(39);
    expect(computePlayerSummary('p4', rounds, lastManRules).unpaidTotal).toBe(9);

    // Amount settlement skips safe round r1 for p2 and settles r2 only
    const settled = applyAmountSettlement(rounds, 'p2', 9, lastManRules);
    expect(settled.settledNow).toBe(9);
    expect(settled.affectedRounds).toBe(1);
    expect(settled.rounds[0].entries.p2.settledPoints).toBe(0);
    expect(settled.rounds[1].entries.p2.settledPoints).toBe(9);
  });

  it('draws unique Big Two cards and picks lowest power as loser', () => {
    const result = drawTieBreakCards(['p2', 'p3', 'p4']);
    const drawnCards = [result.draws.p2, result.draws.p3, result.draws.p4];
    const labels = new Set(drawnCards.map((c) => c.label));
    expect(labels.size).toBe(3);

    const minPower = Math.min(...drawnCards.map((c) => c.power));
    expect(result.draws[result.loserPlayerId].power).toBe(minPower);
  });

  it('counts only lastManLoserId when tied under draw_card sub-rule', () => {
    const drawRules: MultiplierRules = {
      enabled: true,
      doubleAt: 10,
      tripleAt: 13,
      scoringMode: 'last_man_losing',
      lastManTieRule: 'draw_card',
    };
    expect(validateRules(drawRules)).toBeNull();

    const round: RoundEntry = {
      id: 'rtie',
      roundNumber: 1,
      entries: {
        p1: { cards: 0, settledPoints: 0 },
        p2: { cards: 10, settledPoints: 0 },
        p3: { cards: 10, settledPoints: 0 },
        p4: { cards: 4, settledPoints: 0 },
      },
      lastManLoserId: 'p3',
      tieBreakDraw: { p2: 'K♠', p3: '4♦' },
      createdAt: '2027-01-01T00:00:00Z',
    };

    expect(getRoundCellEffective(round, 'p2', drawRules)).toBe(0);
    expect(getRoundCellEffective(round, 'p3', drawRules)).toBe(20);
    expect(computePlayerSummary('p2', [round], drawRules).unpaidTotal).toBe(0);
    expect(computePlayerSummary('p3', [round], drawRules).unpaidTotal).toBe(20);
  });
});
