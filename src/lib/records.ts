import type { MahjongGameSummary } from '../../shared/mahjong.ts';
import type { TexasGameSummary } from '../../shared/texas.ts';
import type { GameSummary } from '../../shared/types.ts';

export type RecordScope = 'hosted' | 'saved' | 'local';
export type RecordScopeFilter = 'all' | RecordScope;
export type RecordGameFilter = 'all' | 'big-two' | 'mahjong' | 'texas-holdem';
export type RecordStatusFilter = 'all' | 'active' | 'ended';
export type RecordSort = 'newest' | 'oldest' | 'most_rounds';

export type UnifiedRecord =
  | { key: string; slug: 'big-two'; scope: RecordScope; item: GameSummary }
  | { key: string; slug: 'mahjong'; scope: RecordScope; item: MahjongGameSummary }
  | { key: string; slug: 'texas-holdem'; scope: RecordScope; item: TexasGameSummary };

export interface RecordFilters {
  scope: RecordScopeFilter;
  game: RecordGameFilter;
  status: RecordStatusFilter;
  query: string;
  sort: RecordSort;
}

export interface RecordStats {
  total: number;
  hosted: number;
  saved: number;
  local: number;
  live: number;
  ended: number;
}

export interface RecordRemovalExecutors {
  deleteBigTwoCloud: (id: string) => Promise<unknown>;
  unsaveBigTwoCloud: (id: string) => Promise<unknown>;
  deleteBigTwoLocal: (id: string) => boolean | void;
  deleteMahjongCloud: (id: string) => Promise<unknown>;
  unsaveMahjongCloud: (id: string) => Promise<unknown>;
  deleteMahjongLocal: (id: string) => boolean | void;
  deleteTexasCloud?: (id: string) => Promise<unknown>;
  unsaveTexasCloud?: (id: string) => Promise<unknown>;
  deleteTexasLocal?: (id: string) => boolean | void;
}

export interface BuildRecordsInput {
  hostedBigTwo: readonly GameSummary[];
  savedBigTwo: readonly GameSummary[];
  localBigTwo: readonly GameSummary[];
  hostedMahjong: readonly MahjongGameSummary[];
  savedMahjong: readonly MahjongGameSummary[];
  localMahjong: readonly MahjongGameSummary[];
  hostedTexas?: readonly TexasGameSummary[];
  savedTexas?: readonly TexasGameSummary[];
  localTexas?: readonly TexasGameSummary[];
}

export function buildUnifiedRecords(input: BuildRecordsInput): UnifiedRecord[] {
  const records: UnifiedRecord[] = [
    ...input.hostedBigTwo.map(
      (item): UnifiedRecord => ({
        key: `hosted:big-two:${item.id}`,
        slug: 'big-two',
        scope: 'hosted',
        item,
      }),
    ),
    ...input.savedBigTwo.map(
      (item): UnifiedRecord => ({
        key: `saved:big-two:${item.id}`,
        slug: 'big-two',
        scope: 'saved',
        item,
      }),
    ),
    ...input.localBigTwo.map(
      (item): UnifiedRecord => ({
        key: `local:big-two:${item.id}`,
        slug: 'big-two',
        scope: 'local',
        item,
      }),
    ),
    ...input.hostedMahjong.map(
      (item): UnifiedRecord => ({
        key: `hosted:mahjong:${item.id}`,
        slug: 'mahjong',
        scope: 'hosted',
        item,
      }),
    ),
    ...input.savedMahjong.map(
      (item): UnifiedRecord => ({
        key: `saved:mahjong:${item.id}`,
        slug: 'mahjong',
        scope: 'saved',
        item,
      }),
    ),
    ...input.localMahjong.map(
      (item): UnifiedRecord => ({
        key: `local:mahjong:${item.id}`,
        slug: 'mahjong',
        scope: 'local',
        item,
      }),
    ),
    ...(input.hostedTexas ?? []).map(
      (item): UnifiedRecord => ({
        key: `hosted:texas-holdem:${item.id}`,
        slug: 'texas-holdem',
        scope: 'hosted',
        item,
      }),
    ),
    ...(input.savedTexas ?? []).map(
      (item): UnifiedRecord => ({
        key: `saved:texas-holdem:${item.id}`,
        slug: 'texas-holdem',
        scope: 'saved',
        item,
      }),
    ),
    ...(input.localTexas ?? []).map(
      (item): UnifiedRecord => ({
        key: `local:texas-holdem:${item.id}`,
        slug: 'texas-holdem',
        scope: 'local',
        item,
      }),
    ),
  ];

  return records.sort((a, b) => (b.item.updatedAt ?? '').localeCompare(a.item.updatedAt ?? ''));
}

export function computeRecordStats(records: readonly UnifiedRecord[]): RecordStats {
  const stats: RecordStats = {
    total: records.length,
    hosted: 0,
    saved: 0,
    local: 0,
    live: 0,
    ended: 0,
  };

  for (const record of records) {
    if (record.scope === 'hosted') stats.hosted += 1;
    else if (record.scope === 'saved') stats.saved += 1;
    else stats.local += 1;

    if (record.item.status === 'ended') stats.ended += 1;
    else stats.live += 1;
  }

  return stats;
}

export function getRecordActivityCount(record: UnifiedRecord): number {
  if (record.slug === 'big-two') return record.item.roundCount;
  if (record.slug === 'mahjong') return record.item.handCount;
  return record.item.buyInCount;
}

export function filterAndSortRecords(
  records: readonly UnifiedRecord[],
  filters: RecordFilters,
): UnifiedRecord[] {
  const needle = filters.query.trim().toLowerCase();

  const filtered = records.filter((record) => {
    if (filters.scope !== 'all' && record.scope !== filters.scope) return false;
    if (filters.game !== 'all' && record.slug !== filters.game) return false;
    if (filters.status !== 'all') {
      const status = record.item.status === 'ended' ? 'ended' : 'active';
      if (status !== filters.status) return false;
    }
    if (needle) {
      const haystack = [
        record.item.title ?? '',
        record.item.hostName ?? '',
        ...(record.item.playerNames ?? []),
      ];
      const matches = haystack.some((val) => val.toLowerCase().includes(needle));
      if (!matches) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  if (filters.sort === 'oldest') {
    sorted.sort((a, b) => (a.item.updatedAt ?? '').localeCompare(b.item.updatedAt ?? ''));
  } else if (filters.sort === 'most_rounds') {
    sorted.sort((a, b) => {
      const diff = getRecordActivityCount(b) - getRecordActivityCount(a);
      if (diff !== 0) return diff;
      return (b.item.updatedAt ?? '').localeCompare(a.item.updatedAt ?? '');
    });
  } else {
    sorted.sort((a, b) => (b.item.updatedAt ?? '').localeCompare(a.item.updatedAt ?? ''));
  }

  return sorted;
}

export async function deleteRecordsBatch(
  targets: readonly UnifiedRecord[],
  executors: RecordRemovalExecutors,
): Promise<{
  succeededKeys: string[];
  failed: Array<{ record: UnifiedRecord; error: string }>;
}> {
  const results = await Promise.allSettled(
    targets.map(async (record) => {
      if (record.scope === 'local') {
        if (record.slug === 'mahjong') {
          executors.deleteMahjongLocal(record.item.id);
        } else if (record.slug === 'texas-holdem') {
          executors.deleteTexasLocal?.(record.item.id);
        } else {
          executors.deleteBigTwoLocal(record.item.id);
        }
      } else if (record.scope === 'saved') {
        if (record.slug === 'mahjong') {
          await executors.unsaveMahjongCloud(record.item.id);
        } else if (record.slug === 'texas-holdem') {
          await executors.unsaveTexasCloud?.(record.item.id);
        } else {
          await executors.unsaveBigTwoCloud(record.item.id);
        }
      } else if (record.slug === 'mahjong') {
        await executors.deleteMahjongCloud(record.item.id);
      } else if (record.slug === 'texas-holdem') {
        await executors.deleteTexasCloud?.(record.item.id);
      } else {
        await executors.deleteBigTwoCloud(record.item.id);
      }
      return record.key;
    }),
  );

  const succeededKeys: string[] = [];
  const failed: Array<{ record: UnifiedRecord; error: string }> = [];

  for (let idx = 0; idx < results.length; idx++) {
    const res = results[idx];
    const record = targets[idx];
    if (res.status === 'fulfilled') {
      succeededKeys.push(res.value);
    } else {
      const err = res.reason;
      failed.push({
        record,
        error: err instanceof Error ? err.message : String(err ?? 'Failed to remove record.'),
      });
    }
  }

  return { succeededKeys, failed };
}
