import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CheckSquare,
  ClipboardList,
  Clock,
  Database,
  HardDrive,
  LogIn,
  LogOut,
  RefreshCw,
  Search,
  Server,
  Shield,
  Square,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { MahjongGameSummary, MahjongListResponse } from '../../shared/mahjong.ts';
import type { TexasGameSummary, TexasListResponse } from '../../shared/texas.ts';
import type {
  FriendsListResponse,
  GamesListResponse,
  GameSummary,
  StorageBackend,
} from '../../shared/types.ts';
import { AdminModal } from '../components/AdminModal.tsx';
import { AuthModal } from '../components/AuthModal.tsx';
import { FriendsModal } from '../components/FriendsModal.tsx';
import { RecordsLoadingSkeleton, TopLoadingBar } from '../components/LoadingSkeleton.tsx';
import { ThemePicker } from '../components/ThemePicker.tsx';
import { api, prefetchGame } from '../lib/api.ts';
import { useAuth } from '../lib/auth.tsx';
import { getCached, isCacheFresh, patchCached } from '../lib/cache.ts';
import type { GameSlug } from '../lib/gamesCatalog.ts';
import { useI18n } from '../lib/i18n.tsx';
import { deleteLocalGame, listLocalGames } from '../lib/localGames.ts';
import { deleteLocalMahjongGame, listLocalMahjongGames } from '../lib/localMahjong.ts';
import { deleteLocalTexasGame, listLocalTexasGames } from '../lib/localTexas.ts';
import { preloadRoute } from '../lib/preload.ts';
import {
  buildUnifiedRecords,
  computeRecordStats,
  deleteRecordsBatch,
  filterAndSortRecords,
  type RecordGameFilter,
  type RecordScopeFilter,
  type RecordSort,
  type RecordStatusFilter,
  type UnifiedRecord,
} from '../lib/records.ts';
import { type ThemeId } from '../lib/themes.ts';
import { formatDateTime, formatDuration } from '../lib/time.ts';

interface RecordsPageProps {
  theme: ThemeId;
  onChangeTheme: (theme: ThemeId) => void;
  onBackToHub: () => void;
  onOpenGame: (slug: GameSlug, gameId?: string) => void;
}

const REMOVAL_EXECUTORS = {
  deleteBigTwoCloud: (id: string) => api.deleteGame(id),
  unsaveBigTwoCloud: (id: string) => api.unsaveGame(id),
  deleteBigTwoLocal: (id: string) => deleteLocalGame(id),
  deleteMahjongCloud: (id: string) => api.mahjongDelete(id),
  unsaveMahjongCloud: (id: string) => api.mahjongPatch(id, { action: 'unsave' }),
  deleteMahjongLocal: (id: string) => deleteLocalMahjongGame(id),
  deleteTexasCloud: (id: string) => api.texasDelete(id),
  unsaveTexasCloud: (id: string) => api.texasPatch(id, { action: 'unsave' }),
  deleteTexasLocal: (id: string) => deleteLocalTexasGame(id),
};

export function RecordsPage({
  theme,
  onChangeTheme,
  onBackToHub,
  onOpenGame,
}: RecordsPageProps) {
  const { user, isAuthLoading, logout } = useAuth();
  const { lang, setLang, t } = useI18n();

  const initialBt = user ? getCached<GamesListResponse>('games:list') : null;
  const initialMj = user ? getCached<MahjongListResponse>('mahjong:list') : null;
  const initialTx = user ? getCached<TexasListResponse>('texas:list') : null;
  const initialFriends = user ? getCached<FriendsListResponse>('friends:list') : null;

  const [backend, setBackend] = useState<StorageBackend>(
    () =>
      initialBt?.storageBackend ??
      initialMj?.storageBackend ??
      initialTx?.storageBackend ??
      'memory',
  );
  const [hostedBigTwo, setHostedBigTwo] = useState<GameSummary[]>(() => initialBt?.hosted ?? []);
  const [savedBigTwo, setSavedBigTwo] = useState<GameSummary[]>(() => initialBt?.saved ?? []);
  const [localBigTwo, setLocalBigTwo] = useState<GameSummary[]>(() => listLocalGames());
  const [hostedMahjong, setHostedMahjong] = useState<MahjongGameSummary[]>(
    () => initialMj?.hosted ?? [],
  );
  const [savedMahjong, setSavedMahjong] = useState<MahjongGameSummary[]>(
    () => initialMj?.saved ?? [],
  );
  const [localMahjong, setLocalMahjong] = useState<MahjongGameSummary[]>(() =>
    listLocalMahjongGames(),
  );
  const [hostedTexas, setHostedTexas] = useState<TexasGameSummary[]>(() => initialTx?.hosted ?? []);
  const [savedTexas, setSavedTexas] = useState<TexasGameSummary[]>(() => initialTx?.saved ?? []);
  const [localTexas, setLocalTexas] = useState<TexasGameSummary[]>(() => listLocalTexasGames());
  const [pendingFriendsCount, setPendingFriendsCount] = useState(
    () => initialFriends?.incoming.length ?? 0,
  );

  const [isLoading, setIsLoading] = useState(() =>
    Boolean(user && !initialBt && !initialMj && !initialTx),
  );
  const [isMutating, setIsMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [scope, setScope] = useState<RecordScopeFilter>('all');
  const [gameFilter, setGameFilter] = useState<RecordGameFilter>('all');
  const [statusFilter, setStatusFilter] = useState<RecordStatusFilter>('all');
  const [sort, setSort] = useState<RecordSort>('newest');
  const [query, setQuery] = useState('');

  const [manageMode, setManageMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [confirmSingleKey, setConfirmSingleKey] = useState<string | null>(null);
  const [deletingSingleKey, setDeletingSingleKey] = useState<string | null>(null);

  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showFriendsModal, setShowFriendsModal] = useState(false);
  const [showAdminModal, setShowAdminModal] = useState(false);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  const loadLocal = useCallback(() => {
    setLocalBigTwo(listLocalGames());
    setLocalMahjong(listLocalMahjongGames());
    setLocalTexas(listLocalTexasGames());
  }, []);

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    loadLocal();
    const shouldFetchFriends = Boolean(user && !isCacheFresh('friends:list', 30_000));
    try {
      const [btRes, mjRes, txRes, frRes] = await Promise.all([
        api.listGames(),
        api.mahjongList(),
        api.texasList(),
        shouldFetchFriends ? api.listFriends().catch(() => null) : Promise.resolve(null),
      ]);
      setHostedBigTwo(btRes.hosted);
      setSavedBigTwo(btRes.saved);
      setHostedMahjong(mjRes.hosted);
      setSavedMahjong(mjRes.saved);
      setHostedTexas(txRes.hosted);
      setSavedTexas(txRes.saved);
      setBackend(btRes.storageBackend);
      if (!user) {
        setPendingFriendsCount(0);
      } else if (frRes) {
        setPendingFriendsCount(frRes.incoming.length);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load records.');
    } finally {
      setIsLoading(false);
    }
  }, [user, loadLocal]);

  useEffect(() => {
    if (isAuthLoading) return;
    void loadAll();
  }, [isAuthLoading, user?.id, loadAll]);

  const allRecords = useMemo(
    () =>
      buildUnifiedRecords({
        hostedBigTwo: user ? hostedBigTwo : [],
        savedBigTwo: user ? savedBigTwo : [],
        localBigTwo,
        hostedMahjong: user ? hostedMahjong : [],
        savedMahjong: user ? savedMahjong : [],
        localMahjong,
        hostedTexas: user ? hostedTexas : [],
        savedTexas: user ? savedTexas : [],
        localTexas,
      }),
    [
      user,
      hostedBigTwo,
      savedBigTwo,
      localBigTwo,
      hostedMahjong,
      savedMahjong,
      localMahjong,
      hostedTexas,
      savedTexas,
      localTexas,
    ],
  );

  const stats = useMemo(() => computeRecordStats(allRecords), [allRecords]);

  const filteredRecords = useMemo(
    () =>
      filterAndSortRecords(allRecords, {
        scope,
        game: gameFilter,
        status: statusFilter,
        query,
        sort,
      }),
    [allRecords, scope, gameFilter, statusFilter, query, sort],
  );

  const selectedRecords = useMemo(
    () => allRecords.filter((r) => selectedKeys.has(r.key)),
    [allRecords, selectedKeys],
  );

  const selectedDeleteCount = useMemo(
    () => selectedRecords.filter((r) => r.scope === 'hosted' || r.scope === 'local').length,
    [selectedRecords],
  );

  const selectedUnsaveCount = useMemo(
    () => selectedRecords.filter((r) => r.scope === 'saved').length,
    [selectedRecords],
  );

  const hasActiveFilters =
    scope !== 'all' || gameFilter !== 'all' || statusFilter !== 'all' || query.trim() !== '';

  function applyRemovedKeysToState(removedKeys: Set<string>) {
    if (removedKeys.size === 0) return;
    setHostedBigTwo((prev) => prev.filter((item) => !removedKeys.has(`hosted:big-two:${item.id}`)));
    setSavedBigTwo((prev) => prev.filter((item) => !removedKeys.has(`saved:big-two:${item.id}`)));
    setLocalBigTwo((prev) => prev.filter((item) => !removedKeys.has(`local:big-two:${item.id}`)));
    setHostedMahjong((prev) => prev.filter((item) => !removedKeys.has(`hosted:mahjong:${item.id}`)));
    setSavedMahjong((prev) => prev.filter((item) => !removedKeys.has(`saved:mahjong:${item.id}`)));
    setLocalMahjong((prev) => prev.filter((item) => !removedKeys.has(`local:mahjong:${item.id}`)));
    setHostedTexas((prev) =>
      prev.filter((item) => !removedKeys.has(`hosted:texas-holdem:${item.id}`)),
    );
    setSavedTexas((prev) =>
      prev.filter((item) => !removedKeys.has(`saved:texas-holdem:${item.id}`)),
    );
    setLocalTexas((prev) =>
      prev.filter((item) => !removedKeys.has(`local:texas-holdem:${item.id}`)),
    );

    patchCached<GamesListResponse>('games:list', (prev) => ({
      ...prev,
      hosted: prev.hosted.filter((item) => !removedKeys.has(`hosted:big-two:${item.id}`)),
      saved: prev.saved.filter((item) => !removedKeys.has(`saved:big-two:${item.id}`)),
    }));
    patchCached<MahjongListResponse>('mahjong:list', (prev) => ({
      ...prev,
      hosted: prev.hosted.filter((item) => !removedKeys.has(`hosted:mahjong:${item.id}`)),
      saved: prev.saved.filter((item) => !removedKeys.has(`saved:mahjong:${item.id}`)),
    }));
    patchCached<TexasListResponse>('texas:list', (prev) => ({
      ...prev,
      hosted: prev.hosted.filter((item) => !removedKeys.has(`hosted:texas-holdem:${item.id}`)),
      saved: prev.saved.filter((item) => !removedKeys.has(`saved:texas-holdem:${item.id}`)),
    }));
  }

  function toggleSelect(key: string) {
    setConfirmBulk(false);
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function handleSelectShown() {
    setConfirmBulk(false);
    setSelectedKeys(new Set(filteredRecords.map((r) => r.key)));
  }

  function handleSelectEndedHosted() {
    setConfirmBulk(false);
    const endedKeys = allRecords
      .filter((r) => (r.scope === 'hosted' || r.scope === 'local') && r.item.status === 'ended')
      .map((r) => r.key);
    setSelectedKeys(new Set(endedKeys));
  }

  function handleResetFilters() {
    setScope('all');
    setGameFilter('all');
    setStatusFilter('all');
    setSort('newest');
    setQuery('');
  }

  async function handleSingleRemove(record: UnifiedRecord) {
    setDeletingSingleKey(record.key);
    setError(null);
    try {
      const result = await deleteRecordsBatch([record], REMOVAL_EXECUTORS);
      if (result.succeededKeys.length > 0) {
        const removedSet = new Set(result.succeededKeys);
        applyRemovedKeysToState(removedSet);
        setSelectedKeys((prev) => {
          const next = new Set(prev);
          for (const k of result.succeededKeys) next.delete(k);
          return next;
        });
        setConfirmSingleKey(null);
        showNotice(
          record.scope === 'saved' ? t.noticeUnsaved : t.noticeTableDeleted(record.item.title),
        );
      } else if (result.failed.length > 0) {
        setError(result.failed[0].error);
      }
    } finally {
      setDeletingSingleKey(null);
    }
  }

  async function handleBulkRemove() {
    if (selectedRecords.length === 0) return;
    setIsMutating(true);
    setError(null);
    try {
      const result = await deleteRecordsBatch(selectedRecords, REMOVAL_EXECUTORS);
      const removedSet = new Set(result.succeededKeys);
      applyRemovedKeysToState(removedSet);

      const failedKeys = new Set(result.failed.map((f) => f.record.key));
      setSelectedKeys(failedKeys);
      setConfirmBulk(false);

      if (result.failed.length === 0) {
        showNotice(t.records.bulkSuccessNotice(result.succeededKeys.length));
        if (allRecords.length - result.succeededKeys.length === 0) {
          setManageMode(false);
        }
      } else {
        setError(t.records.bulkPartialError(result.succeededKeys.length, result.failed.length));
      }
    } finally {
      setIsMutating(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      <TopLoadingBar active={isLoading || isMutating} />
      <header className="theme-header backdrop-blur sticky top-0 z-20 shadow-md">
        <div className="mx-auto max-w-6xl px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBackToHub}
              className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold shrink-0 cursor-pointer"
              title={t.backToHubTitle}
            >
              <ArrowLeft className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              <span className="hidden sm:inline">{t.backToHub}</span>
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1
                  className="font-display text-base sm:text-lg font-bold tracking-wide truncate inline-flex items-center gap-1.5"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <ClipboardList className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
                  {t.records.pageTitle}
                </h1>
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium"
                  style={{
                    background: 'var(--accent-soft)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-panel)',
                  }}
                >
                  {backend === 'upstash' ? (
                    <Database className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                  ) : (
                    <Server className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                  )}
                  {backend === 'upstash' ? t.storageUpstash : t.storageMemory}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {/* Language Switcher */}
            <div
              className="inline-flex items-center rounded-lg overflow-hidden"
              style={{
                background: 'var(--surface-control)',
                border: '1px solid var(--border-panel)',
              }}
              role="group"
              aria-label="Language"
            >
              <button
                type="button"
                onClick={() => setLang('zh')}
                className="px-2 py-1.5 text-xs font-bold cursor-pointer"
                style={
                  lang === 'zh'
                    ? { background: 'var(--cta-bg)', color: 'var(--cta-text)' }
                    : { color: 'var(--text-secondary)' }
                }
              >
                中
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className="px-2 py-1.5 text-xs font-bold cursor-pointer"
                style={
                  lang === 'en'
                    ? { background: 'var(--cta-bg)', color: 'var(--cta-text)' }
                    : { color: 'var(--text-secondary)' }
                }
              >
                EN
              </button>
            </div>

            <ThemePicker theme={theme} onChangeTheme={onChangeTheme} labelBreakpoint="md" />

            <button
              type="button"
              disabled={isLoading}
              onClick={() => void loadAll()}
              className="theme-btn-secondary inline-flex items-center justify-center rounded-lg px-2 py-1.5 cursor-pointer disabled:opacity-50"
              title={t.refreshTitle}
              aria-label={t.refreshTitle}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
                style={{ color: 'var(--accent)' }}
              />
            </button>

            {user && (
              <button
                type="button"
                onClick={() => setShowFriendsModal(true)}
                className="theme-btn-secondary relative inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold cursor-pointer"
                title={t.friendsBtn}
              >
                <Users className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                <span className="hidden lg:inline">{t.friendsBtn}</span>
                {pendingFriendsCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 rounded-full bg-rose-500 text-white text-[10px] font-bold h-4 min-w-4 px-1 inline-flex items-center justify-center leading-none">
                    {pendingFriendsCount}
                  </span>
                )}
              </button>
            )}

            {user?.isAdmin && (
              <button
                type="button"
                onClick={() => setShowAdminModal(true)}
                className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold cursor-pointer"
                title={t.adminBtn}
              >
                <Shield className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              </button>
            )}

            {user ? (
              <button
                type="button"
                onClick={() => void logout()}
                className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold cursor-pointer"
                title={`${user.displayName} — ${t.signOut}`}
              >
                <span className="hidden sm:inline max-w-[90px] truncate">{user.displayName}</span>
                <LogOut className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="theme-btn-primary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                {t.signIn}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-6xl px-3 sm:px-4 py-5 space-y-5">
        <section className="space-y-1">
          <h2
            className="font-display text-2xl sm:text-3xl font-bold tracking-tight"
            style={{ color: 'var(--text-primary)' }}
          >
            {t.records.pageTitle}
          </h2>
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            {t.records.pageSubtitle}
          </p>
        </section>

        {error && (
          <div className="theme-danger-box toast-enter rounded-xl px-4 py-2.5 text-sm flex items-center justify-between gap-3">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-xs font-bold cursor-pointer"
            >
              {t.dismiss}
            </button>
          </div>
        )}

        {notice && (
          <div
            className="theme-panel toast-enter px-4 py-2 text-xs font-bold"
            style={{ color: 'var(--accent)', borderColor: 'var(--border-accent)' }}
          >
            {notice}
          </div>
        )}

        {!user && (
          <section
            className="theme-subcard rounded-2xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
            style={{ borderStyle: 'dashed', borderColor: 'var(--border-panel)' }}
          >
            <p className="text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
              {t.records.guestBanner}
            </p>
            <button
              type="button"
              onClick={() => setShowAuthModal(true)}
              className="theme-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold cursor-pointer shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              {t.signIn}
            </button>
          </section>
        )}

        {/* Summary Stats */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
          <div className="theme-panel p-3.5 sm:p-4 space-y-1">
            <div className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
              {t.records.statTotal}
            </div>
            <div
              className="text-2xl font-extrabold tabular-nums"
              style={{ color: 'var(--text-primary)' }}
            >
              {stats.total}
            </div>
          </div>

          <div className="theme-panel p-3.5 sm:p-4 space-y-1">
            <div className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
              {t.records.statHosted}
            </div>
            <div
              className="text-2xl font-extrabold tabular-nums"
              style={{ color: 'var(--accent)' }}
            >
              {stats.hosted}
            </div>
          </div>

          <div className="theme-panel p-3.5 sm:p-4 space-y-1">
            <div className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
              {t.records.statLiveEnded}
            </div>
            <div
              className="text-2xl font-extrabold tabular-nums"
              style={{ color: 'var(--text-primary)' }}
            >
              {stats.live}
              <span className="text-sm font-semibold opacity-50 mx-1">/</span>
              {stats.ended}
            </div>
          </div>

          <div className="theme-panel p-3.5 sm:p-4 space-y-1">
            <div className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
              {t.records.statLocal}
            </div>
            <div
              className="text-2xl font-extrabold tabular-nums"
              style={{ color: 'var(--text-secondary)' }}
            >
              {stats.local}
            </div>
          </div>
        </section>

        {/* Filter & Management Toolbar */}
        <section className="theme-panel p-3.5 sm:p-4 space-y-3">
          {/* Scope Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  { id: 'all' as const, label: t.records.scopeAll, count: stats.total },
                  { id: 'hosted' as const, label: t.records.scopeHosted, count: stats.hosted },
                  { id: 'saved' as const, label: t.records.scopeSaved, count: stats.saved },
                  { id: 'local' as const, label: t.records.scopeLocal, count: stats.local },
                ]
              ).map((tab) => {
                const active = scope === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setScope(tab.id);
                      setConfirmBulk(false);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold cursor-pointer"
                    style={
                      active
                        ? { background: 'var(--cta-bg)', color: 'var(--cta-text)' }
                        : {
                            background: 'var(--surface-control)',
                            color: 'var(--text-secondary)',
                            border: '1px solid var(--border-subtle)',
                          }
                    }
                  >
                    <span>{tab.label}</span>
                    <span className="tabular-nums opacity-80">{tab.count}</span>
                  </button>
                );
              })}
            </div>

            {allRecords.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setManageMode((prev) => {
                    const next = !prev;
                    if (!next) {
                      setSelectedKeys(new Set());
                      setConfirmBulk(false);
                    }
                    setConfirmSingleKey(null);
                    return next;
                  });
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
                  manageMode ? 'theme-btn-primary' : 'theme-btn-secondary'
                }`}
              >
                <CheckSquare className="w-3.5 h-3.5" />
                {manageMode ? t.records.doneManagingBtn : t.records.bulkManageBtn}
              </button>
            )}
          </div>

          {/* Search, Game, Status, Sort */}
          <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto] gap-2.5 items-center">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 opacity-55 pointer-events-none"
                style={{ color: 'var(--text-secondary)' }}
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.records.searchPlaceholder}
                className="theme-input w-full rounded-xl pl-9 pr-8 py-2 text-xs sm:text-sm"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 opacity-60 hover:opacity-100 cursor-pointer"
                  aria-label={t.clear}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <select
                value={gameFilter}
                onChange={(e) => setGameFilter(e.target.value as RecordGameFilter)}
                className="theme-input rounded-lg px-2.5 py-2 text-xs font-semibold"
                aria-label={t.records.gameAll}
              >
                <option value="all">{t.records.gameAll}</option>
                <option value="big-two">{t.catalog['big-two'].name}</option>
                <option value="mahjong">{t.catalog.mahjong.name}</option>
                <option value="texas-holdem">{t.catalog['texas-holdem'].name}</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as RecordStatusFilter)}
                className="theme-input rounded-lg px-2.5 py-2 text-xs font-semibold"
                aria-label={t.records.statusAll}
              >
                <option value="all">{t.records.statusAll}</option>
                <option value="active">{t.statusLive}</option>
                <option value="ended">{t.statusEnded}</option>
              </select>

              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as RecordSort)}
                className="theme-input rounded-lg px-2.5 py-2 text-xs font-semibold"
                aria-label={t.records.sortNewest}
              >
                <option value="newest">{t.records.sortNewest}</option>
                <option value="oldest">{t.records.sortOldest}</option>
                <option value="most_rounds">{t.records.sortMostRounds}</option>
              </select>
            </div>
          </div>

          {/* Quick-select controls in bulk manage mode */}
          {manageMode && (
            <div
              className="panel-expand pt-2.5 flex flex-wrap items-center gap-2"
              style={{ borderTop: '1px solid var(--border-subtle)' }}
            >
              <button
                type="button"
                disabled={filteredRecords.length === 0}
                onClick={handleSelectShown}
                className="theme-btn-secondary rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer disabled:opacity-40"
              >
                {t.records.selectAllFiltered} ({filteredRecords.length})
              </button>
              <button
                type="button"
                disabled={
                  !allRecords.some(
                    (r) => (r.scope === 'hosted' || r.scope === 'local') && r.item.status === 'ended',
                  )
                }
                onClick={handleSelectEndedHosted}
                className="theme-btn-secondary rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer disabled:opacity-40"
              >
                {t.records.selectEndedHosted}
              </button>
              {selectedKeys.size > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedKeys(new Set());
                    setConfirmBulk(false);
                  }}
                  className="text-xs underline cursor-pointer px-1"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {t.records.clearSelection}
                </button>
              )}
            </div>
          )}
        </section>

        {/* Bulk Action Bar */}
        {manageMode && selectedKeys.size > 0 && (
          <section
            className="theme-panel panel-expand px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 sticky top-16 z-10 shadow-lg"
            style={{ borderColor: 'var(--border-accent)' }}
          >
            <div className="text-xs sm:text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
              {t.records.selectedSummary(
                selectedRecords.length,
                selectedDeleteCount,
                selectedUnsaveCount,
              )}
            </div>

            {confirmBulk ? (
              <div className="theme-danger-box inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 flex-wrap">
                <span className="text-xs font-semibold">
                  {t.records.confirmBulkPrompt(selectedDeleteCount, selectedUnsaveCount)}
                </span>
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={() => void handleBulkRemove()}
                  className="rounded bg-rose-600 hover:bg-rose-500 px-2.5 py-1 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                >
                  {t.yes}
                </button>
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={() => setConfirmBulk(false)}
                  className="theme-btn-secondary rounded px-2 py-1 text-xs cursor-pointer"
                >
                  {t.no}
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={isMutating}
                onClick={() => setConfirmBulk(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 px-3 py-1.5 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t.records.removeSelectedBtn(selectedRecords.length)}
              </button>
            )}
          </section>
        )}

        {/* Record Cards */}
        {isLoading && allRecords.length === 0 ? (
          <RecordsLoadingSkeleton />
        ) : filteredRecords.length === 0 ? (
          <div
            className="theme-subcard rounded-2xl px-6 py-12 text-center space-y-3"
            style={{ borderStyle: 'dashed', borderColor: 'var(--border-panel)' }}
          >
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              {allRecords.length === 0 ? t.records.emptyAll : t.records.emptyFiltered}
            </p>
            {allRecords.length > 0 && hasActiveFilters ? (
              <button
                type="button"
                onClick={handleResetFilters}
                className="theme-btn-secondary rounded-xl px-4 py-2 text-xs font-bold cursor-pointer"
              >
                {t.records.resetFilters}
              </button>
            ) : (
              <button
                type="button"
                onClick={onBackToHub}
                className="theme-btn-primary rounded-xl px-4 py-2 text-xs font-bold cursor-pointer"
              >
                {t.backToHub}
              </button>
            )}
          </div>
        ) : (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredRecords.map((record, idx) => {
              const { slug, scope: recScope, item } = record;
              const isEnded = item.status === 'ended';
              const isSelected = selectedKeys.has(record.key);
              const isConfirming = confirmSingleKey === record.key;
              const isDeleting = deletingSingleKey === record.key;

              const totalPlayers =
                slug === 'big-two'
                  ? item.totalPlayers
                  : (item.totalPlayers ?? item.playerNames.length);
              const activityLabel =
                slug === 'mahjong'
                  ? t.mj.handCountMeta(item.handCount)
                  : slug === 'texas-holdem'
                    ? t.tx.buyInCountMeta(item.buyInCount)
                    : t.roundsPlayed(item.roundCount);
              const rulesSummary =
                slug === 'mahjong'
                  ? t.mj.formatSummary(
                      item.rules.preset === 'half_spicy' ? t.mj.halfSpicy : t.mj.fullSpicy,
                      item.rules.shooterRule === 'full_shooter'
                        ? t.mj.fullShooter
                        : t.mj.halfShooter,
                      item.rules.minFan,
                      item.rules.maxFan,
                    )
                  : slug === 'texas-holdem'
                    ? t.tx.formatSummary(
                        item.rules.smallBlind,
                        item.rules.bigBlind,
                        item.rules.buyInChips,
                        item.rules.buyInCash,
                        item.rules.currency,
                      )
                    : t.formatRules(item.rules);

              const previewNames = (item.playerNames ?? []).slice(0, 4);
              const extraNamesCount = Math.max(0, (item.playerNames?.length ?? 0) - 4);
              const deleteAria =
                recScope === 'saved'
                  ? t.removeSavedTableAria
                  : recScope === 'local'
                    ? t.deleteLocalTableAria
                    : t.deleteTableBtn;

              return (
                <div
                  key={record.key}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (manageMode) toggleSelect(record.key);
                    else onOpenGame(slug, item.id);
                  }}
                  onPointerEnter={() => {
                    preloadRoute(slug);
                    if (recScope !== 'local') prefetchGame(slug, item.id);
                  }}
                  onFocus={() => {
                    preloadRoute(slug);
                    if (recScope !== 'local') prefetchGame(slug, item.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (manageMode) toggleSelect(record.key);
                      else onOpenGame(slug, item.id);
                    }
                  }}
                  className="theme-panel card-enter p-4 flex flex-col justify-between gap-3 text-left cursor-pointer"
                  style={{
                    animationDelay: `${Math.min(idx, 6) * 28}ms`,
                    ...(manageMode && isSelected
                      ? {
                          borderColor: 'var(--border-accent)',
                          boxShadow: '0 0 0 1px var(--border-accent)',
                        }
                      : {}),
                  }}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {manageMode && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSelect(record.key);
                        }}
                        className="mt-0.5 shrink-0 cursor-pointer"
                        aria-label={item.title}
                      >
                        {isSelected ? (
                          <CheckSquare className="w-5 h-5" style={{ color: 'var(--accent)' }} />
                        ) : (
                          <Square className="w-5 h-5 opacity-55" style={{ color: 'var(--text-secondary)' }} />
                        )}
                      </button>
                    )}

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className="rounded-md px-1.5 py-0.5 text-[10px] font-bold shrink-0"
                          style={{
                            background: 'var(--surface-control)',
                            color: 'var(--accent)',
                            border: '1px solid var(--border-panel)',
                          }}
                        >
                          {t.catalog[slug].name}
                        </span>

                        {recScope === 'local' ? (
                          <span
                            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0"
                            style={{
                              background: 'var(--surface-control)',
                              color: 'var(--text-secondary)',
                              border: '1px solid var(--border-subtle)',
                            }}
                          >
                            <HardDrive className="w-2.5 h-2.5" style={{ color: 'var(--accent)' }} />
                            {t.localTableBadge}
                          </span>
                        ) : recScope === 'saved' ? (
                          <span
                            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0"
                            style={{
                              background: 'var(--surface-control)',
                              color: 'var(--text-secondary)',
                              border: '1px solid var(--border-subtle)',
                            }}
                          >
                            <Bookmark className="w-2.5 h-2.5" style={{ color: 'var(--accent)' }} />
                            {t.records.scopeSaved}
                          </span>
                        ) : (
                          <span
                            className="rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0"
                            style={{
                              background: 'var(--accent-soft)',
                              color: 'var(--accent)',
                              border: '1px solid var(--border-accent)',
                            }}
                          >
                            {t.roleHostBadge}
                          </span>
                        )}

                        <span
                          className="rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0"
                          style={
                            isEnded
                              ? {
                                  background: 'var(--surface-control)',
                                  color: 'var(--text-muted)',
                                  border: '1px solid var(--border-subtle)',
                                }
                              : {
                                  background: 'var(--accent-soft)',
                                  color: 'var(--accent)',
                                  border: '1px solid var(--border-accent)',
                                }
                          }
                        >
                          {isEnded ? t.statusEnded : t.statusLive}
                        </span>
                      </div>

                      <div
                        className="text-sm sm:text-base font-bold truncate"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {item.title}
                      </div>

                      <div className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                        {rulesSummary}
                      </div>

                      <div
                        className="text-xs flex items-center gap-1.5 flex-wrap tabular-nums"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {recScope === 'saved' && item.hostName && (
                          <>
                            <span>{t.hostLabel(item.hostName)}</span>
                            <span>·</span>
                          </>
                        )}
                        <Users className="w-3 h-3 shrink-0" />
                        <span>{totalPlayers}</span>
                        <span>·</span>
                        <span>{activityLabel}</span>
                      </div>

                      {previewNames.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {previewNames.map((name, i) => (
                            <span
                              key={`${name}-${i}`}
                              className="rounded px-1.5 py-0.5 text-[10px] max-w-[100px] truncate"
                              style={{
                                background: 'var(--surface-subtle)',
                                color: 'var(--text-secondary)',
                                border: '1px solid var(--border-subtle)',
                              }}
                            >
                              {name}
                            </span>
                          ))}
                          {extraNamesCount > 0 && (
                            <span
                              className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {t.records.playersPreviewMore(extraNamesCount)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div
                    className="pt-2.5 flex flex-wrap items-center justify-between gap-2"
                    style={{ borderTop: '1px solid var(--border-subtle)' }}
                  >
                    <div
                      className="text-[11px] flex items-center gap-1.5 flex-wrap tabular-nums"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Clock className="w-3 h-3 shrink-0" />
                      <span>{formatDateTime(item.startedAt, lang)}</span>
                      {isEnded && item.endedAt && (
                        <>
                          <span>→ {formatDateTime(item.endedAt, lang)}</span>
                          <span>· {formatDuration(item.startedAt, item.endedAt, lang)}</span>
                        </>
                      )}
                    </div>

                    {!manageMode && (
                      <div className="shrink-0 flex items-center gap-1.5">
                        {isConfirming ? (
                          <div
                            className="theme-danger-box inline-flex items-center gap-1 rounded-lg px-2 py-1"
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => e.stopPropagation()}
                          >
                            <span className="text-[11px] font-medium whitespace-nowrap">
                              {recScope === 'saved'
                                ? t.confirmRemoveSaved
                                : t.confirmDeleteTableShort}
                            </span>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleSingleRemove(record);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
                              }}
                              className="rounded bg-rose-600 hover:bg-rose-500 px-1.5 py-0.5 text-[11px] font-bold text-white cursor-pointer disabled:opacity-50"
                            >
                              {t.yes}
                            </button>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmSingleKey(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
                              }}
                              className="theme-btn-secondary rounded px-1.5 py-0.5 text-[11px] cursor-pointer disabled:opacity-50"
                            >
                              {t.no}
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmSingleKey(record.key);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
                              }}
                              className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold opacity-85 hover:opacity-100 cursor-pointer"
                              title={deleteAria}
                              aria-label={deleteAria}
                            >
                              <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                              <span className="hidden sm:inline">
                                {recScope === 'saved' ? t.removeFriendBtn : t.deleteTableBtn}
                              </span>
                            </button>
                            <span className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold">
                              {t.records.openBtn}
                              <ArrowRight className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                            </span>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        )}
      </main>

      {showAuthModal && <AuthModal onClose={() => setShowAuthModal(false)} />}
      {showFriendsModal && (
        <FriendsModal
          onOpenGame={(id) => onOpenGame('big-two', id)}
          onPendingCountChange={setPendingFriendsCount}
          onClose={() => setShowFriendsModal(false)}
        />
      )}
      {showAdminModal && <AdminModal onClose={() => setShowAdminModal(false)} />}
    </div>
  );
}
