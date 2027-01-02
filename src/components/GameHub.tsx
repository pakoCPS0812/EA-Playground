import {
  ArrowRight,
  Bookmark,
  ClipboardList,
  Clock,
  Database,
  HardDrive,
  LogIn,
  LogOut,
  Server,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type {
  FriendsListResponse,
  GameSummary,
  GamesListResponse,
  StorageBackend,
} from '../../shared/types.ts';
import type { MahjongGameSummary, MahjongListResponse } from '../../shared/mahjong.ts';
import type { TexasGameSummary, TexasListResponse } from '../../shared/texas.ts';
import { api, prefetchGame } from '../lib/api.ts';
import { useAuth } from '../lib/auth.tsx';
import { getCached, isCacheFresh, patchCached } from '../lib/cache.ts';
import { GAME_CATALOG, type GameSlug } from '../lib/gamesCatalog.ts';
import { useI18n } from '../lib/i18n.tsx';
import { deleteLocalGame, isLocalGameId, listLocalGames } from '../lib/localGames.ts';
import {
  deleteLocalMahjongGame,
  isLocalMahjongId,
  listLocalMahjongGames,
} from '../lib/localMahjong.ts';
import {
  deleteLocalTexasGame,
  isLocalTexasId,
  listLocalTexasGames,
} from '../lib/localTexas.ts';
import { preloadRoute } from '../lib/preload.ts';
import { type ThemeId } from '../lib/themes.ts';
import { formatDateTime, formatDuration } from '../lib/time.ts';
import { AuthModal } from './AuthModal.tsx';
import { FriendsModal } from './FriendsModal.tsx';
import { AdminModal } from './AdminModal.tsx';
import { HubTablesSkeleton, TopLoadingBar } from './LoadingSkeleton.tsx';
import { ThemePicker } from './ThemePicker.tsx';

interface GameHubProps {
  theme: ThemeId;
  onChangeTheme: (theme: ThemeId) => void;
  onOpenGame: (slug: GameSlug, gameId?: string) => void;
  onOpenRecords: () => void;
}

type UnifiedSummary =
  | { slug: 'big-two'; item: GameSummary }
  | { slug: 'mahjong'; item: MahjongGameSummary }
  | { slug: 'texas-holdem'; item: TexasGameSummary };

export function GameHub({ theme, onChangeTheme, onOpenGame, onOpenRecords }: GameHubProps) {
  const { user, logout } = useAuth();
  const { lang, setLang, t } = useI18n();
  const initialBt = user ? getCached<GamesListResponse>('games:list') : null;
  const initialMj = user ? getCached<MahjongListResponse>('mahjong:list') : null;
  const initialTx = user ? getCached<TexasListResponse>('texas:list') : null;
  const initialFriends = user ? getCached<FriendsListResponse>('friends:list') : null;

  const [hostedTables, setHostedTables] = useState<UnifiedSummary[]>(() =>
    [
      ...(initialBt?.hosted ?? []).map((item) => ({ slug: 'big-two' as const, item })),
      ...(initialMj?.hosted ?? []).map((item) => ({ slug: 'mahjong' as const, item })),
      ...(initialTx?.hosted ?? []).map((item) => ({ slug: 'texas-holdem' as const, item })),
    ].sort((a, b) => b.item.updatedAt.localeCompare(a.item.updatedAt)),
  );
  const [savedTables, setSavedTables] = useState<UnifiedSummary[]>(() =>
    [
      ...(initialBt?.saved ?? []).map((item) => ({ slug: 'big-two' as const, item })),
      ...(initialMj?.saved ?? []).map((item) => ({ slug: 'mahjong' as const, item })),
      ...(initialTx?.saved ?? []).map((item) => ({ slug: 'texas-holdem' as const, item })),
    ].sort((a, b) => b.item.updatedAt.localeCompare(a.item.updatedAt)),
  );
  const [localTables, setLocalTables] = useState<UnifiedSummary[]>(() =>
    [
      ...listLocalGames().map((item) => ({ slug: 'big-two' as const, item })),
      ...listLocalMahjongGames().map((item) => ({ slug: 'mahjong' as const, item })),
      ...listLocalTexasGames().map((item) => ({ slug: 'texas-holdem' as const, item })),
    ].sort((a, b) => b.item.updatedAt.localeCompare(a.item.updatedAt)),
  );
  const [pendingFriendsCount, setPendingFriendsCount] = useState(
    () => initialFriends?.incoming.length ?? 0,
  );
  const [backend, setBackend] = useState<StorageBackend>(
    () =>
      initialBt?.storageBackend ??
      initialMj?.storageBackend ??
      initialTx?.storageBackend ??
      'memory',
  );
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showFriendsModal, setShowFriendsModal] = useState(false);
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [isHubLoading, setIsHubLoading] = useState(false);
  const [hubError, setHubError] = useState<string | null>(null);
  const [hubNotice, setHubNotice] = useState<string | null>(null);

  const showHubNotice = useCallback((msg: string) => {
    setHubNotice(msg);
    window.setTimeout(() => {
      setHubNotice((prev) => (prev === msg ? null : prev));
    }, 2800);
  }, []);

  const loadLocalTables = useCallback(() => {
    const merged: UnifiedSummary[] = [
      ...listLocalGames().map((item) => ({ slug: 'big-two' as const, item })),
      ...listLocalMahjongGames().map((item) => ({ slug: 'mahjong' as const, item })),
      ...listLocalTexasGames().map((item) => ({ slug: 'texas-holdem' as const, item })),
    ].sort((a, b) => b.item.updatedAt.localeCompare(a.item.updatedAt));
    setLocalTables(merged);
  }, []);

  const loadHubData = useCallback(async () => {
    loadLocalTables();
    const shouldFetchFriends = Boolean(user && !isCacheFresh('friends:list', 30_000));
    const hasCachedCloud = Boolean(
      getCached<GamesListResponse>('games:list') ||
        getCached<MahjongListResponse>('mahjong:list') ||
        getCached<TexasListResponse>('texas:list'),
    );
    if (user && !hasCachedCloud) setIsHubLoading(true);
    try {
      const [btRes, mjRes, txRes, friendsRes] = await Promise.all([
        api.listGames(),
        api.mahjongList(),
        api.texasList(),
        shouldFetchFriends ? api.listFriends().catch(() => null) : Promise.resolve(null),
      ]);
      const hosted: UnifiedSummary[] = [
        ...btRes.hosted.map((item) => ({ slug: 'big-two' as const, item })),
        ...mjRes.hosted.map((item) => ({ slug: 'mahjong' as const, item })),
        ...txRes.hosted.map((item) => ({ slug: 'texas-holdem' as const, item })),
      ].sort((a, b) => b.item.updatedAt.localeCompare(a.item.updatedAt));
      const saved: UnifiedSummary[] = [
        ...btRes.saved.map((item) => ({ slug: 'big-two' as const, item })),
        ...mjRes.saved.map((item) => ({ slug: 'mahjong' as const, item })),
        ...txRes.saved.map((item) => ({ slug: 'texas-holdem' as const, item })),
      ].sort((a, b) => b.item.updatedAt.localeCompare(a.item.updatedAt));
      if (user) {
        setHostedTables(hosted);
        setSavedTables(saved);
        if (friendsRes) setPendingFriendsCount(friendsRes.incoming.length);
      } else {
        setHostedTables([]);
        setSavedTables([]);
        setPendingFriendsCount(0);
      }
      setBackend(btRes.storageBackend);
    } catch {
      // Keep hub usable if fetch fails.
    } finally {
      setIsHubLoading(false);
    }
  }, [user, loadLocalTables]);

  useEffect(() => {
    void loadHubData();
  }, [loadHubData]);

  function handleSelectCatalogGame(slug: GameSlug) {
    onOpenGame(slug);
  }

  async function handleDeleteOrRemoveEntry(entry: UnifiedSummary, isSavedSection: boolean) {
    const cardKey = `${entry.slug}:${entry.item.id}`;
    const isLocal =
      entry.slug === 'mahjong'
        ? isLocalMahjongId(entry.item.id)
        : entry.slug === 'texas-holdem'
          ? isLocalTexasId(entry.item.id)
          : isLocalGameId(entry.item.id);
    setDeletingKey(cardKey);
    setHubError(null);
    try {
      if (isLocal) {
        if (entry.slug === 'mahjong') deleteLocalMahjongGame(entry.item.id);
        else if (entry.slug === 'texas-holdem') deleteLocalTexasGame(entry.item.id);
        else deleteLocalGame(entry.item.id);
        loadLocalTables();
        showHubNotice(t.noticeTableDeleted(entry.item.title));
      } else if (isSavedSection) {
        if (entry.slug === 'mahjong') {
          await api.mahjongPatch(entry.item.id, { action: 'unsave' });
          patchCached<MahjongListResponse>('mahjong:list', (prev) => ({
            ...prev,
            saved: prev.saved.filter((g) => g.id !== entry.item.id),
          }));
        } else if (entry.slug === 'texas-holdem') {
          await api.texasPatch(entry.item.id, { action: 'unsave' });
          patchCached<TexasListResponse>('texas:list', (prev) => ({
            ...prev,
            saved: prev.saved.filter((g) => g.id !== entry.item.id),
          }));
        } else {
          await api.unsaveGame(entry.item.id);
          patchCached<GamesListResponse>('games:list', (prev) => ({
            ...prev,
            saved: prev.saved.filter((g) => g.id !== entry.item.id),
          }));
        }
        setSavedTables((prev) =>
          prev.filter((row) => !(row.slug === entry.slug && row.item.id === entry.item.id)),
        );
        showHubNotice(t.noticeUnsaved);
      } else {
        if (entry.slug === 'mahjong') {
          await api.mahjongDelete(entry.item.id);
          patchCached<MahjongListResponse>('mahjong:list', (prev) => ({
            ...prev,
            hosted: prev.hosted.filter((g) => g.id !== entry.item.id),
          }));
        } else if (entry.slug === 'texas-holdem') {
          await api.texasDelete(entry.item.id);
          patchCached<TexasListResponse>('texas:list', (prev) => ({
            ...prev,
            hosted: prev.hosted.filter((g) => g.id !== entry.item.id),
          }));
        } else {
          await api.deleteGame(entry.item.id);
          patchCached<GamesListResponse>('games:list', (prev) => ({
            ...prev,
            hosted: prev.hosted.filter((g) => g.id !== entry.item.id),
          }));
        }
        setHostedTables((prev) =>
          prev.filter((row) => !(row.slug === entry.slug && row.item.id === entry.item.id)),
        );
        showHubNotice(t.noticeTableDeleted(entry.item.title));
      }
      setConfirmDeleteKey(null);
    } catch (err) {
      setHubError(err instanceof Error ? err.message : 'Failed to delete record.');
    } finally {
      setDeletingKey(null);
    }
  }

  function renderGameSummaryCard(entry: UnifiedSummary, isSavedSection = false, idx = 0) {
    const { slug, item } = entry;
    const cardKey = `${slug}:${item.id}`;
    const isEnded = item.status === 'ended';
    const isLocal =
      slug === 'mahjong'
        ? isLocalMahjongId(item.id)
        : slug === 'texas-holdem'
          ? isLocalTexasId(item.id)
          : isLocalGameId(item.id);
    const isConfirming = confirmDeleteKey === cardKey;
    const isDeleting = deletingKey === cardKey;
    const totalPlayers =
      slug === 'big-two' ? item.totalPlayers : (item.totalPlayers ?? item.playerNames.length);
    const countLabel =
      slug === 'mahjong'
        ? t.mj.handCountMeta(item.handCount)
        : slug === 'texas-holdem'
          ? t.tx.buyInCountMeta(item.buyInCount)
          : t.roundsPlayed(item.roundCount);
    const deleteAria = isSavedSection
      ? t.removeSavedTableAria
      : isLocal
        ? t.deleteLocalTableAria
        : t.deleteTableBtn;
    return (
      <div
        key={`${slug}:${item.id}`}
        role="button"
        tabIndex={0}
        onClick={() => onOpenGame(slug, item.id)}
        onPointerEnter={() => {
          preloadRoute(slug);
          if (!isLocal) prefetchGame(slug, item.id);
        }}
        onFocus={() => {
          preloadRoute(slug);
          if (!isLocal) prefetchGame(slug, item.id);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenGame(slug, item.id);
          }
        }}
        className="theme-panel card-enter p-4 flex items-center justify-between gap-3 text-left cursor-pointer hover:-translate-y-0.5"
        style={{ animationDelay: `${Math.min(idx, 5) * 35}ms` }}
      >
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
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
            <span
              className="text-sm font-bold truncate"
              style={{ color: 'var(--text-primary)' }}
            >
              {item.title}
            </span>
            {isLocal && (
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
            className="text-xs flex items-center gap-1.5 flex-wrap tabular-nums"
            style={{ color: 'var(--text-muted)' }}
          >
            {isSavedSection && item.hostName && (
              <>
                <span>{t.hostLabel(item.hostName)}</span>
                <span>·</span>
              </>
            )}
            <Users className="w-3 h-3 shrink-0" />
            <span>{totalPlayers}</span>
            <span>·</span>
            <span>{countLabel}</span>
          </div>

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
        </div>

        <div className="shrink-0 flex items-center gap-1.5">
          {isConfirming ? (
            <div
              className="theme-danger-box inline-flex items-center gap-1 rounded-lg px-2 py-1"
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
            >
              <span className="text-[11px] font-medium whitespace-nowrap">
                {isSavedSection ? t.confirmRemoveSaved : t.confirmDeleteTableShort}
              </span>
              <button
                type="button"
                disabled={isDeleting}
                onClick={(e) => {
                  e.stopPropagation();
                  void handleDeleteOrRemoveEntry(entry, isSavedSection);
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
                  setConfirmDeleteKey(null);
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
                  setConfirmDeleteKey(cardKey);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
                }}
                className="theme-btn-secondary inline-flex items-center justify-center rounded-lg p-1.5 opacity-75 hover:opacity-100 cursor-pointer"
                title={deleteAria}
                aria-label={deleteAria}
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-400" />
              </button>
              <span className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold">
                {t.resumeTable}
                <ArrowRight className="w-3 h-3" style={{ color: 'var(--accent)' }} />
              </span>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <TopLoadingBar active={isHubLoading} />
      <header className="theme-header backdrop-blur sticky top-0 z-20 shadow-md">
        <div className="mx-auto max-w-6xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/icon-192.png?v=5"
              alt="EA Playground"
              className="h-10 w-10 shrink-0 rounded-xl shadow-md select-none"
            />

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1
                  className="font-display text-base sm:text-lg font-bold tracking-wide truncate"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {t.hubTitle}
                </h1>
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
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

          <div className="flex items-center gap-2 flex-wrap">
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

            {/* Theme Switcher */}
            <ThemePicker
              theme={theme}
              onChangeTheme={onChangeTheme}
              labelBreakpoint="sm"
            />

            <button
              type="button"
              onClick={onOpenRecords}
              onPointerEnter={() => preloadRoute('records')}
              onFocus={() => preloadRoute('records')}
              className="theme-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
              title={t.records.pageTitle}
            >
              <ClipboardList className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              <span>{t.records.navBtn}</span>
              {hostedTables.length + savedTables.length + localTables.length > 0 && (
                <span
                  className="rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums leading-none"
                  style={{
                    background: 'var(--accent-soft)',
                    color: 'var(--accent)',
                  }}
                >
                  {hostedTables.length + savedTables.length + localTables.length}
                </span>
              )}
            </button>

            {user && (
              <button
                type="button"
                onClick={() => setShowFriendsModal(true)}
                className="theme-btn-secondary relative inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                <span>{t.friendsBtn}</span>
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
                className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                title={t.adminBtn}
              >
                <Shield className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                <span className="hidden sm:inline">{t.adminBtn}</span>
              </button>
            )}

            {user ? (
              <button
                type="button"
                onClick={() => void logout()}
                className="theme-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
              >
                <span className="max-w-[90px] truncate">{user.displayName}</span>
                <LogOut className="w-3.5 h-3.5 opacity-75" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="theme-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                {t.signIn}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-6xl px-4 py-8 sm:py-10 space-y-10">
        {hubError && (
          <div className="theme-danger-box toast-enter rounded-xl px-4 py-2.5 text-sm flex items-center justify-between gap-3">
            <span>{hubError}</span>
            <button
              type="button"
              onClick={() => setHubError(null)}
              className="text-xs font-bold cursor-pointer"
            >
              {t.dismiss}
            </button>
          </div>
        )}

        {hubNotice && (
          <div
            className="theme-panel toast-enter px-4 py-2 text-xs font-bold"
            style={{ color: 'var(--accent)', borderColor: 'var(--border-accent)' }}
          >
            {hubNotice}
          </div>
        )}

        {/* Hero */}
        <section className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-xs tracking-widest opacity-80 select-none">
            <span className="suit-dark">♠</span>
            <span className="suit-red">♥</span>
            <span className="suit-dark">♣</span>
            <span className="suit-red">♦</span>
          </div>
          <h2
            className="font-display text-3xl sm:text-4xl font-bold tracking-tight"
            style={{ color: 'var(--text-primary)' }}
          >
            {t.hubTitle}
          </h2>
          <p className="text-sm sm:text-base" style={{ color: 'var(--text-secondary)' }}>
            {t.hubSubtitle}
          </p>
        </section>

        {/* Game Catalog Grid */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {GAME_CATALOG.map((entry, idx) => {
            const copy = t.catalog[entry.slug];

            if (entry.available) {
              return (
                <div
                  key={entry.slug}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleSelectCatalogGame(entry.slug)}
                  onPointerEnter={() => {
                    preloadRoute(entry.slug);
                  }}
                  onFocus={() => {
                    preloadRoute(entry.slug);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSelectCatalogGame(entry.slug);
                    }
                  }}
                  className="theme-panel card-enter p-5 flex flex-col justify-between gap-5 cursor-pointer hover:-translate-y-0.5"
                  style={{ animationDelay: `${Math.min(idx, 5) * 35}ms` }}
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      {entry.iconType === 'spin-wheel' ? (
                        <div className="relative h-14 w-14 shrink-0 select-none flex items-center justify-center" aria-hidden="true">
                          <svg viewBox="0 0 64 64" className="h-14 w-14 drop-shadow-md">
                            <circle cx="32" cy="34" r="26" fill="#0f172a" stroke="rgba(255,255,255,0.22)" strokeWidth="2.5" />
                            <path d="M32 34 L32 8 A26 26 0 0 1 54.5 21 Z" fill="#6366f1" />
                            <path d="M32 34 L54.5 21 A26 26 0 0 1 54.5 47 Z" fill="#06b6d4" />
                            <path d="M32 34 L54.5 47 A26 26 0 0 1 32 60 Z" fill="#10b981" />
                            <path d="M32 34 L32 60 A26 26 0 0 1 9.5 47 Z" fill="#f59e0b" />
                            <path d="M32 34 L9.5 47 A26 26 0 0 1 9.5 21 Z" fill="#f43f5e" />
                            <path d="M32 34 L9.5 21 A26 26 0 0 1 32 8 Z" fill="#a855f7" />
                            <circle cx="32" cy="34" r="7" fill="#f8fafc" stroke="#0f172a" strokeWidth="2" />
                            <polygon points="32,12 27,2 37,2" fill="#facc15" stroke="#0f172a" strokeWidth="1.2" />
                          </svg>
                        </div>
                      ) : entry.iconType === 'mahjong-tile' ? (
                        <div className="relative h-14 w-11 shrink-0 select-none" aria-hidden="true">
                          {/* Jade 3D tile back/depth rim */}
                          <div
                            className="absolute inset-0 rounded-[9px] translate-x-[3px] translate-y-[4px] bg-gradient-to-br from-emerald-600 via-emerald-700 to-emerald-900 shadow-lg"
                            style={{ border: '1px solid rgba(5, 46, 22, 0.55)' }}
                          />
                          {/* Ivory beveled tile face */}
                          <div
                            className="playing-card-mini relative h-full w-full rounded-[9px] flex items-center justify-center"
                            style={{
                              boxShadow:
                                'inset 0 1px 0 rgba(255,255,255,0.95), inset 0 -2px 3px rgba(180,165,130,0.45), 0 1px 2px rgba(0,0,0,0.2)',
                            }}
                          >
                            <div
                              className="h-[calc(100%-6px)] w-[calc(100%-6px)] rounded-[6px] flex items-center justify-center"
                              style={{
                                border: entry.isRed
                                  ? '1px solid rgba(185, 28, 28, 0.14)'
                                  : '1px solid rgba(4, 120, 87, 0.18)',
                              }}
                            >
                              <span
                                className={`font-display text-[26px] font-black leading-none select-none ${
                                  entry.isRed ? 'text-[#c81e1e]' : 'text-[#047857]'
                                }`}
                                style={{ textShadow: '0 1px 0 rgba(255,255,255,0.7)' }}
                              >
                                {entry.cardRank}
                              </span>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="relative h-14 w-11 shrink-0 select-none">
                          <div className="playing-card-mini absolute inset-0 rounded-lg -rotate-6 opacity-65" />
                          <div className="playing-card-mini absolute inset-0 rounded-lg rotate-3 flex flex-col items-center justify-center leading-none">
                            <span
                              className={`text-base font-black ${
                                entry.isRed ? 'text-rose-600' : 'text-stone-900'
                              }`}
                            >
                              {entry.cardRank}
                            </span>
                            <span
                              className={`text-sm -mt-0.5 ${
                                entry.isRed ? 'text-rose-600' : 'text-stone-900'
                              }`}
                            >
                              {entry.cardSuit}
                            </span>
                          </div>
                        </div>
                      )}

                      <span
                        className="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                        style={{
                          background: 'var(--accent-soft)',
                          color: 'var(--accent)',
                          border: '1px solid var(--border-accent)',
                        }}
                      >
                        {t.playableBadge}
                      </span>
                    </div>

                    <div>
                      <h3
                        className="font-display text-2xl font-bold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {copy.name}
                      </h3>
                      <p
                        className="text-sm mt-1.5 leading-relaxed"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {copy.subtitle}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {copy.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md px-2 py-0.5 text-[11px] font-medium"
                          style={{
                            background: 'var(--surface-subtle)',
                            color: 'var(--text-secondary)',
                            border: '1px solid var(--border-subtle)',
                          }}
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="pt-1">
                    <span className="theme-btn-primary w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold">
                      {entry.slug === 'spin-wheel' ? t.openSpinWheel : t.openTable}
                      <ArrowRight className="w-4 h-4" />
                    </span>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={entry.slug}
                className="theme-subcard card-enter rounded-2xl p-5 flex flex-col justify-between gap-5 opacity-65 select-none"
                style={{
                  borderStyle: 'dashed',
                  borderColor: 'var(--border-panel)',
                  animationDelay: `${Math.min(idx, 5) * 35}ms`,
                }}
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className="h-14 w-11 rounded-lg flex flex-col items-center justify-center leading-none border border-dashed opacity-70"
                      style={{
                        borderColor: 'var(--border-panel)',
                        background: 'var(--surface-control)',
                      }}
                    >
                      <span className={`text-base font-bold ${entry.isRed ? 'suit-red' : 'suit-dark'}`}>
                        {entry.cardRank}
                      </span>
                      <span className={`text-xs -mt-0.5 ${entry.isRed ? 'suit-red' : 'suit-dark'}`}>
                        {entry.cardSuit}
                      </span>
                    </div>

                    <span
                      className="rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                      style={{
                        background: 'var(--surface-control)',
                        color: 'var(--text-muted)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      {t.comingSoonBadge}
                    </span>
                  </div>

                  <div>
                    <h3
                      className="font-display text-2xl font-bold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {copy.name}
                    </h3>
                    <p
                      className="text-sm mt-1.5 leading-relaxed"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {copy.subtitle}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {copy.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md px-2 py-0.5 text-[11px]"
                      style={{
                        color: 'var(--text-muted)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </section>

        {/* User's Hosted, Saved & Local Tables */}
        {user ? (
          <div className="space-y-8">
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3
                  className="font-display text-sm font-bold uppercase tracking-wider"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {t.hostedTablesTitle} ({hostedTables.length})
                </h3>
                <button
                  type="button"
                  onClick={onOpenRecords}
                  className="inline-flex items-center gap-1 text-xs font-semibold cursor-pointer hover:opacity-80"
                  style={{ color: 'var(--accent)' }}
                >
                  {t.records.manageAllLink}
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
              {isHubLoading && hostedTables.length === 0 ? (
                <HubTablesSkeleton />
              ) : hostedTables.length === 0 ? (
                <div
                  className="rounded-xl px-4 py-6 text-center text-xs"
                  style={{
                    border: '1px dashed var(--border-panel)',
                    color: 'var(--text-muted)',
                  }}
                >
                  {t.noHostedTables}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {hostedTables.map((entry, idx) => renderGameSummaryCard(entry, false, idx))}
                </div>
              )}
            </section>

            {savedTables.length > 0 && (
              <section className="space-y-3">
                <h3
                  className="font-display text-sm font-bold uppercase tracking-wider flex items-center gap-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <Bookmark className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  {t.savedTablesTitle} ({savedTables.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {savedTables.map((entry, idx) => renderGameSummaryCard(entry, true, idx))}
                </div>
              </section>
            )}

            {localTables.length > 0 && (
              <section className="space-y-3">
                <h3
                  className="font-display text-sm font-bold uppercase tracking-wider flex items-center gap-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <HardDrive className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  {t.localTablesTitle} ({localTables.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {localTables.map((entry, idx) => renderGameSummaryCard(entry, false, idx))}
                </div>
              </section>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {localTables.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3
                    className="font-display text-sm font-bold uppercase tracking-wider flex items-center gap-1.5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <HardDrive className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                    {t.localTablesTitle} ({localTables.length})
                  </h3>
                  <button
                    type="button"
                    onClick={onOpenRecords}
                    className="inline-flex items-center gap-1 text-xs font-semibold cursor-pointer hover:opacity-80"
                    style={{ color: 'var(--accent)' }}
                  >
                    {t.records.manageAllLink}
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {localTables.map((entry, idx) => renderGameSummaryCard(entry, false, idx))}
                </div>
              </section>
            )}

            <section
              className="theme-subcard rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3"
              style={{ borderStyle: 'dashed', borderColor: 'var(--border-panel)' }}
            >
              <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                {t.guestHubHint}
              </p>
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="theme-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                {t.signIn} / {t.signUp}
              </button>
            </section>
          </div>
        )}
      </main>

      {showAuthModal && (
        <AuthModal onClose={() => setShowAuthModal(false)} />
      )}

      {showFriendsModal && (
        <FriendsModal
          onOpenGame={(gameId) => onOpenGame('big-two', gameId)}
          onPendingCountChange={setPendingFriendsCount}
          onClose={() => setShowFriendsModal(false)}
        />
      )}

      {showAdminModal && (
        <AdminModal onClose={() => setShowAdminModal(false)} />
      )}
    </div>
  );
}
