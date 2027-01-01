import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_MAHJONG_RULES, type MahjongGameSummary } from '../shared/mahjong.ts';
import type { GameSummary } from '../shared/types.ts';
import {
  buildUnifiedRecords,
  computeRecordStats,
  deleteRecordsBatch,
  filterAndSortRecords,
  type RecordRemovalExecutors,
} from '../src/lib/records.ts';

function makeBigTwo(overrides: Partial<GameSummary> & { id: string }): GameSummary {
  return {
    title: 'Big Two Table',
    hostUserId: 'u1',
    hostName: 'Alice',
    role: 'host',
    status: 'active',
    startedAt: '2026-12-01T10:00:00Z',
    endedAt: null,
    playerNames: ['Alice', 'Bob', 'Carol', 'Dave'],
    totalPlayers: 4,
    roundCount: 5,
    rules: { enabled: true, doubleAt: 10, tripleAt: 13 },
    updatedAt: '2026-12-01T12:00:00Z',
    ...overrides,
  };
}

function makeMahjong(overrides: Partial<MahjongGameSummary> & { id: string }): MahjongGameSummary {
  return {
    title: 'Mahjong Table',
    hostUserId: 'u1',
    hostName: 'Alice',
    role: 'host',
    status: 'active',
    startedAt: '2026-12-02T10:00:00Z',
    endedAt: null,
    playerNames: ['East', 'South', 'West', 'North'],
    totalPlayers: 4,
    handCount: 8,
    rules: DEFAULT_MAHJONG_RULES,
    prevailingWind: 'east',
    updatedAt: '2026-12-02T12:00:00Z',
    ...overrides,
  };
}

describe('records helpers', () => {
  const sampleRecords = buildUnifiedRecords({
    hostedBigTwo: [
      makeBigTwo({
        id: 'bt1',
        title: 'Friday Dee',
        status: 'ended',
        endedAt: '2026-12-01T13:00:00Z',
        roundCount: 14,
        playerNames: ['Alice', 'Bob', 'Kevin', 'Mei'],
        updatedAt: '2026-12-01T13:00:00Z',
      }),
    ],
    savedBigTwo: [
      makeBigTwo({
        id: 'bt2',
        title: 'Club Night',
        hostUserId: 'u2',
        hostName: 'Sam',
        role: 'viewer',
        roundCount: 3,
        updatedAt: '2026-12-03T10:00:00Z',
      }),
    ],
    localBigTwo: [
      makeBigTwo({
        id: 'local_bt1',
        title: 'Offline Dee',
        hostUserId: 'local',
        hostName: 'Local',
        roundCount: 2,
        updatedAt: '2026-12-04T09:00:00Z',
      }),
    ],
    hostedMahjong: [
      makeMahjong({
        id: 'mj1',
        title: 'Sunday Mahjong',
        handCount: 16,
        playerNames: ['East', 'South', 'Wing', 'North', 'Sub1'],
        totalPlayers: 5,
        updatedAt: '2026-12-05T18:00:00Z',
      }),
    ],
    savedMahjong: [
      makeMahjong({
        id: 'mj2',
        title: 'Office MJ',
        hostUserId: 'u3',
        hostName: 'Grace',
        role: 'viewer',
        status: 'ended',
        endedAt: '2026-12-02T14:00:00Z',
        handCount: 6,
        updatedAt: '2026-12-02T14:00:00Z',
      }),
    ],
    localMahjong: [
      makeMahjong({
        id: 'local_mj1',
        title: 'Home Tile Night',
        hostUserId: 'local',
        hostName: 'Local',
        status: 'ended',
        endedAt: '2026-12-06T01:00:00Z',
        handCount: 10,
        updatedAt: '2026-12-06T01:00:00Z',
      }),
    ],
  });

  it('aggregates records newest-first and computes accurate stats', () => {
    expect(sampleRecords).toHaveLength(6);
    expect(sampleRecords[0].key).toBe('local:mahjong:local_mj1');
    expect(sampleRecords[sampleRecords.length - 1].key).toBe('hosted:big-two:bt1');

    expect(computeRecordStats(sampleRecords)).toEqual({
      total: 6,
      hosted: 2,
      saved: 2,
      local: 2,
      live: 3,
      ended: 3,
    });
  });

  it('filters by scope, game, status, search query (title, host, players) and sorts properly', () => {
    expect(
      filterAndSortRecords(sampleRecords, {
        scope: 'hosted',
        game: 'all',
        status: 'all',
        query: '',
        sort: 'newest',
      }).map((r) => r.item.id),
    ).toEqual(['mj1', 'bt1']);

    expect(
      filterAndSortRecords(sampleRecords, {
        scope: 'all',
        game: 'mahjong',
        status: 'ended',
        query: '',
        sort: 'newest',
      }).map((r) => r.item.id),
    ).toEqual(['local_mj1', 'mj2']);

    // Search by title
    expect(
      filterAndSortRecords(sampleRecords, {
        scope: 'all',
        game: 'all',
        status: 'all',
        query: 'friday',
        sort: 'newest',
      }).map((r) => r.item.id),
    ).toEqual(['bt1']);

    // Search by hostName
    expect(
      filterAndSortRecords(sampleRecords, {
        scope: 'all',
        game: 'all',
        status: 'all',
        query: 'grace',
        sort: 'newest',
      }).map((r) => r.item.id),
    ).toEqual(['mj2']);

    // Search by playerNames (including bench player)
    expect(
      filterAndSortRecords(sampleRecords, {
        scope: 'all',
        game: 'all',
        status: 'all',
        query: 'sub1',
        sort: 'newest',
      }).map((r) => r.item.id),
    ).toEqual(['mj1']);

    // Sort oldest
    expect(
      filterAndSortRecords(sampleRecords, {
        scope: 'all',
        game: 'all',
        status: 'all',
        query: '',
        sort: 'oldest',
      })[0].item.id,
    ).toBe('bt1');

    // Sort most_rounds (uses handCount for Mahjong, roundCount for Big Two)
    expect(
      filterAndSortRecords(sampleRecords, {
        scope: 'all',
        game: 'all',
        status: 'all',
        query: '',
        sort: 'most_rounds',
      }).map((r) => r.item.id),
    ).toEqual(['mj1', 'bt1', 'local_mj1', 'mj2', 'bt2', 'local_bt1']);
  });

  it('dispatches batch removals correctly and reports partial failures cleanly', async () => {
    const executors: RecordRemovalExecutors = {
      deleteBigTwoCloud: vi.fn().mockRejectedValue(new Error('Network down')),
      unsaveBigTwoCloud: vi.fn().mockResolvedValue({ ok: true }),
      deleteBigTwoLocal: vi.fn().mockReturnValue(true),
      deleteMahjongCloud: vi.fn().mockResolvedValue({ ok: true }),
      unsaveMahjongCloud: vi.fn().mockResolvedValue({ ok: true }),
      deleteMahjongLocal: vi.fn().mockReturnValue(true),
    };

    const result = await deleteRecordsBatch(sampleRecords, executors);

    expect(executors.deleteBigTwoCloud).toHaveBeenCalledWith('bt1');
    expect(executors.unsaveBigTwoCloud).toHaveBeenCalledWith('bt2');
    expect(executors.deleteBigTwoLocal).toHaveBeenCalledWith('local_bt1');
    expect(executors.deleteMahjongCloud).toHaveBeenCalledWith('mj1');
    expect(executors.unsaveMahjongCloud).toHaveBeenCalledWith('mj2');
    expect(executors.deleteMahjongLocal).toHaveBeenCalledWith('local_mj1');

    expect(result.succeededKeys).toHaveLength(5);
    expect(result.succeededKeys).not.toContain('hosted:big-two:bt1');
    expect(result.failed).toHaveLength(1);
    expect(result.failed[0].record.key).toBe('hosted:big-two:bt1');
    expect(result.failed[0].error).toBe('Network down');
  });
});
