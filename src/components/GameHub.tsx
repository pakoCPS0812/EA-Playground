import {
  ArrowRight,
  Bookmark,
  Clock,
  Database,
  HardDrive,
  LogIn,
  LogOut,
  Palette,
  Server,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameSummary, StorageBackend } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { useAuth } from '../lib/auth.tsx';
import { GAME_CATALOG, type GameSlug } from '../lib/gamesCatalog.ts';
import { useI18n } from '../lib/i18n.tsx';
import { deleteLocalGame, isLocalGameId, listLocalGames } from '../lib/localGames.ts';
import { THEMES, type ThemeId } from '../lib/themes.ts';
import { formatDateTime, formatDuration } from '../lib/time.ts';
import { AuthModal } from './AuthModal.tsx';
import { FriendsModal } from './FriendsModal.tsx';
import { AdminModal } from './AdminModal.tsx';

interface GameHubProps {
  theme: ThemeId;
  onChangeTheme: (theme: ThemeId) => void;
  onOpenGame: (slug: GameSlug, gameId?: string) => void;
}

export function GameHub({ theme, onChangeTheme, onOpenGame }: GameHubProps) {
  const { user, logout } = useAuth();
  const { lang, setLang, t } = useI18n();
  const [hostedGames, setHostedGames] = useState<GameSummary[]>([]);
  const [savedGames, setSavedGames] = useState<GameSummary[]>([]);
  const [localGames, setLocalGames] = useState<GameSummary[]>([]);
  const [pendingFriendsCount, setPendingFriendsCount] = useState(0);
  const [backend, setBackend] = useState<StorageBackend>('memory');
  const [themeOpen, setThemeOpen] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showFriendsModal, setShowFriendsModal] = useState(false);
  const [showAdminModal, setShowAdminModal] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement>(null);

  const loadHubData = useCallback(async () => {
    setLocalGames(listLocalGames());
    try {
      const res = await api.listGames();
      setHostedGames(res.hosted);
      setSavedGames(res.saved);
      setBackend(res.storageBackend);
    } catch {
      // Keep hub usable if fetch fails.
    }
    if (user) {
      try {
        const friendsRes = await api.listFriends();
        setPendingFriendsCount(friendsRes.incoming.length);
      } catch {
        setPendingFriendsCount(0);
      }
    } else {
      setHostedGames([]);
      setSavedGames([]);
      setPendingFriendsCount(0);
    }
  }, [user]);

  useEffect(() => {
    void loadHubData();
  }, [loadHubData]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target as Node)) {
        setThemeOpen(false);
      }
    }
    if (themeOpen) {
      window.addEventListener('mousedown', handleOutside);
    }
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [themeOpen]);

  function handleSelectCatalogGame(slug: GameSlug) {
    onOpenGame(slug);
  }

  function handleDeleteLocalGame(id: string) {
    deleteLocalGame(id);
    setLocalGames(listLocalGames());
  }

  function renderGameSummaryCard(item: GameSummary, isSavedSection = false) {
    const isEnded = item.status === 'ended';
    const isLocal = isLocalGameId(item.id);
    return (
      <div
        key={item.id}
        role="button"
        tabIndex={0}
        onClick={() => onOpenGame('big-two', item.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenGame('big-two', item.id);
          }
        }}
        className="theme-panel p-4 flex items-center justify-between gap-3 text-left cursor-pointer transition-transform hover:-translate-y-0.5"
      >
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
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
            <span>{item.totalPlayers}</span>
            <span>·</span>
            <span>{t.roundsPlayed(item.roundCount)}</span>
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
          {isLocal && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleDeleteLocalGame(item.id);
              }}
              className="theme-btn-secondary inline-flex items-center justify-center rounded-lg p-1.5 opacity-75 hover:opacity-100 cursor-pointer"
              title={t.deleteLocalTableAria}
              aria-label={t.deleteLocalTableAria}
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-400" />
            </button>
          )}
          <span className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold">
            {t.resumeTable}
            <ArrowRight className="w-3 h-3" style={{ color: 'var(--accent)' }} />
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="theme-header backdrop-blur sticky top-0 z-20 shadow-md">
        <div className="mx-auto max-w-6xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/favicon.svg"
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
            <div className="relative" ref={themeMenuRef}>
              <button
                type="button"
                onClick={() => setThemeOpen((prev) => !prev)}
                className="theme-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer"
                title={t.switchThemeTitle}
                aria-label={t.switchThemeTitle}
              >
                <Palette className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                <span className="hidden sm:inline">{t.themes[theme].name}</span>
              </button>

              {themeOpen && (
                <div className="theme-popover absolute right-0 top-full mt-2 w-[310px] sm:w-[370px] rounded-xl p-2 z-40">
                  <div
                    className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider mb-1"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {t.themeTitle(THEMES.length)}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {THEMES.map((item) => {
                      const isActive = item.id === theme;
                      const label = t.themes[item.id];
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            onChangeTheme(item.id);
                            setThemeOpen(false);
                          }}
                          className="w-full flex items-center justify-between gap-1.5 rounded-lg px-2 py-2 text-left cursor-pointer"
                          style={{
                            background: isActive ? 'var(--accent-soft)' : 'transparent',
                            border: isActive
                              ? '1px solid var(--border-accent)'
                              : '1px solid var(--border-subtle)',
                          }}
                        >
                          <div className="min-w-0">
                            <div
                              className="text-xs font-bold leading-tight truncate"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {label.name}
                            </div>
                            <div
                              className="text-[10px] truncate mt-0.5"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {label.tagline}
                            </div>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            {item.swatches.map((color, idx) => (
                              <span
                                key={idx}
                                className="h-3 w-3 rounded-full border border-black/20"
                                style={{ backgroundColor: color }}
                              />
                            ))}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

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
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {GAME_CATALOG.map((entry) => {
            const copy = t.catalog[entry.slug];

            if (entry.available) {
              return (
                <div
                  key={entry.slug}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleSelectCatalogGame(entry.slug)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSelectCatalogGame(entry.slug);
                    }
                  }}
                  className="theme-panel p-5 flex flex-col justify-between gap-5 cursor-pointer transition-transform hover:-translate-y-0.5"
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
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
                      {t.openTable}
                      <ArrowRight className="w-4 h-4" />
                    </span>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={entry.slug}
                className="theme-subcard rounded-2xl p-5 flex flex-col justify-between gap-5 opacity-65 select-none"
                style={{ borderStyle: 'dashed', borderColor: 'var(--border-panel)' }}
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
              <h3
                className="font-display text-sm font-bold uppercase tracking-wider"
                style={{ color: 'var(--text-secondary)' }}
              >
                {t.hostedTablesTitle} ({hostedGames.length})
              </h3>
              {hostedGames.length === 0 ? (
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
                  {hostedGames.map((item) => renderGameSummaryCard(item, false))}
                </div>
              )}
            </section>

            {savedGames.length > 0 && (
              <section className="space-y-3">
                <h3
                  className="font-display text-sm font-bold uppercase tracking-wider flex items-center gap-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <Bookmark className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  {t.savedTablesTitle} ({savedGames.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {savedGames.map((item) => renderGameSummaryCard(item, true))}
                </div>
              </section>
            )}

            {localGames.length > 0 && (
              <section className="space-y-3">
                <h3
                  className="font-display text-sm font-bold uppercase tracking-wider flex items-center gap-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <HardDrive className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  {t.localTablesTitle} ({localGames.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {localGames.map((item) => renderGameSummaryCard(item, false))}
                </div>
              </section>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {localGames.length > 0 && (
              <section className="space-y-3">
                <h3
                  className="font-display text-sm font-bold uppercase tracking-wider flex items-center gap-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <HardDrive className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  {t.localTablesTitle} ({localGames.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {localGames.map((item) => renderGameSummaryCard(item, false))}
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
