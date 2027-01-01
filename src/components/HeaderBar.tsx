import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Check,
  ClipboardList,
  Copy,
  Database,
  HardDrive,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  RotateCw,
  Server,
  Shield,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { GameAccessRole, GameState, GameSummary, StorageBackend } from '../../shared/types.ts';
import { useAuth } from '../lib/auth.tsx';
import { useI18n } from '../lib/i18n.tsx';
import { type ThemeId } from '../lib/themes.ts';
import { ThemePicker } from './ThemePicker.tsx';

interface HeaderBarProps {
  game: GameState | null;
  role: GameAccessRole;
  isSaved: boolean;
  hostedGames: GameSummary[];
  savedGames: GameSummary[];
  localGames: GameSummary[];
  isLocalGame: boolean;
  backend: StorageBackend;
  theme: ThemeId;
  sfxMuted?: boolean;
  pendingFriendsCount: number;
  isLoading: boolean;
  onBackToHub?: () => void;
  onChangeTheme: (theme: ThemeId) => void;
  onToggleSfx?: () => void;
  onSelectGame: (id: string) => void;
  onNewGame: () => void;
  onRefresh: () => void;
  onToggleSave: () => void;
  onRotateInvite: () => void;
  onOpenAuth: () => void;
  onOpenRecords?: () => void;
  onOpenFriends: () => void;
  onOpenAdmin: () => void;
}

export function HeaderBar({
  game,
  role,
  isSaved,
  hostedGames,
  savedGames,
  localGames,
  isLocalGame,
  backend,
  theme,
  sfxMuted = false,
  pendingFriendsCount,
  isLoading,
  onBackToHub,
  onChangeTheme,
  onToggleSfx,
  onSelectGame,
  onNewGame,
  onRefresh,
  onToggleSave,
  onRotateInvite,
  onOpenAuth,
  onOpenRecords,
  onOpenFriends,
  onOpenAdmin,
}: HeaderBarProps) {
  const { user, logout } = useAuth();
  const { lang, setLang, t } = useI18n();
  const [copied, setCopied] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const shareMenuRef = useRef<HTMLDivElement>(null);

  const isHost = role === 'host';
  const allSwitchable = [...hostedGames, ...savedGames, ...localGames];

  useEffect(() => {
    function handleOutside(e: PointerEvent) {
      if (shareMenuRef.current && !shareMenuRef.current.contains(e.target as Node)) {
        setShareOpen(false);
      }
    }
    if (shareOpen) {
      window.addEventListener('pointerdown', handleOutside);
    }
    return () => window.removeEventListener('pointerdown', handleOutside);
  }, [shareOpen]);

  async function handleCopyInvite() {
    if (!game) return;
    try {
      const url = new URL(`${window.location.origin}/big-two`);
      url.searchParams.set('game', game.id);
      if (game.inviteToken) {
        url.searchParams.set('invite', game.inviteToken);
      }
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted environments.
    }
  }

  return (
    <header className="theme-header backdrop-blur sticky top-0 z-20 shadow-md">
      <div className="mx-auto max-w-7xl px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          {onBackToHub && (
            <button
              type="button"
              onClick={onBackToHub}
              className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold shrink-0 cursor-pointer"
              title={t.backToHubTitle}
              aria-label={t.backToHubTitle}
            >
              <ArrowLeft className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              <span className="hidden sm:inline">{t.backToHub}</span>
            </button>
          )}

          {/* Stacked miniature ivory 2♠ card emblem */}
          <div className="relative h-9 w-8 shrink-0 select-none hidden sm:block">
            <div className="playing-card-mini absolute inset-0 rounded-md -rotate-6 opacity-65" />
            <div className="playing-card-mini absolute inset-0 rounded-md rotate-3 flex flex-col items-center justify-center leading-none">
              <span className="text-[10px] font-black text-stone-900">2</span>
              <span className="text-[11px] text-stone-900 -mt-0.5">♠</span>
            </div>
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h1
                className="font-display text-base font-bold tracking-wide truncate"
                style={{ color: 'var(--text-primary)' }}
              >
                {t.appTitle}
              </h1>
              <span
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium"
                style={{
                  background: 'var(--accent-soft)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-panel)',
                }}
              >
                {isLocalGame ? (
                  <HardDrive className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                ) : backend === 'upstash' ? (
                  <Database className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                ) : (
                  <Server className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                )}
                {isLocalGame
                  ? t.storageLocal
                  : backend === 'upstash'
                    ? t.storageUpstash
                    : t.storageMemory}
              </span>
              {game && (
                <span
                  className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                  style={{
                    background: isHost ? 'var(--accent-soft)' : 'var(--surface-control)',
                    color: isHost ? 'var(--accent)' : 'var(--text-secondary)',
                    border: isHost
                      ? '1px solid var(--border-accent)'
                      : '1px solid var(--border-subtle)',
                  }}
                >
                  {isHost ? t.roleHostBadge : t.roleViewerBadge}
                </span>
              )}
            </div>
            {game && (
              <p className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                {t.headerMeta(
                  game.title,
                  t.formatRules(game.rules),
                  game.players.length,
                  game.rounds.length,
                )}
              </p>
            )}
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
              className="px-2 py-1.5 text-xs font-bold transition-colors cursor-pointer"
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
              className="px-2 py-1.5 text-xs font-bold transition-colors cursor-pointer"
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
            labelBreakpoint="md"
          />

          {onToggleSfx && (
            <button
              type="button"
              onClick={onToggleSfx}
              className="theme-btn-secondary inline-flex items-center justify-center rounded-lg px-2 py-1.5 cursor-pointer"
              title={sfxMuted ? t.sfxOffTitle : t.sfxOnTitle}
              aria-label={sfxMuted ? t.sfxOffTitle : t.sfxOnTitle}
            >
              {sfxMuted ? (
                <VolumeX className="w-3.5 h-3.5 opacity-60" style={{ color: 'var(--text-secondary)' }} />
              ) : (
                <Volume2 className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              )}
            </button>
          )}

          {allSwitchable.length > 0 && (
            <select
              aria-label={t.switchGameAria}
              value={game && allSwitchable.some((g) => g.id === game.id) ? game.id : ''}
              onChange={(e) => {
                if (e.target.value) onSelectGame(e.target.value);
              }}
              className="theme-input rounded-lg text-xs px-2 py-1.5 max-w-[140px]"
            >
              {hostedGames.length > 0 && (
                <optgroup label={t.hostedTablesTitle}>
                  {hostedGames.map((item) => (
                    <option key={item.id} value={item.id}>
                      {t.gameOption(item.title, item.roundCount, item.totalPlayers)}
                    </option>
                  ))}
                </optgroup>
              )}
              {savedGames.length > 0 && (
                <optgroup label={t.savedTablesTitle}>
                  {savedGames.map((item) => (
                    <option key={item.id} value={item.id}>
                      {t.gameOption(item.title, item.roundCount, item.totalPlayers)}
                    </option>
                  ))}
                </optgroup>
              )}
              {localGames.length > 0 && (
                <optgroup label={t.localTablesTitle}>
                  {localGames.map((item) => (
                    <option key={item.id} value={item.id}>
                      {t.gameOption(item.title, item.roundCount, item.totalPlayers)}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          )}

          {game && isHost && !isLocalGame && (
            <div className="relative" ref={shareMenuRef}>
              <button
                type="button"
                onClick={() => setShareOpen((prev) => !prev)}
                className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium cursor-pointer"
                title={t.shareTitle}
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5" style={{ color: 'var(--winner-text)' }} />
                ) : (
                  <Copy className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                )}
                <span className="hidden lg:inline">{copied ? t.copied : t.share}</span>
              </button>

              {shareOpen && (
                <div className="theme-popover absolute right-0 top-full mt-2 w-60 rounded-xl p-2 z-40 space-y-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      void handleCopyInvite();
                      setShareOpen(false);
                    }}
                    className="theme-btn-primary w-full inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {t.copyInviteLink}
                  </button>
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => {
                      onRotateInvite();
                      setShareOpen(false);
                    }}
                    className="theme-btn-secondary w-full inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer disabled:opacity-40"
                  >
                    <RotateCw className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                    {t.rotateInviteLink}
                  </button>
                </div>
              )}
            </div>
          )}

          {game && !isHost && (
            <button
              type="button"
              disabled={isLoading}
              onClick={onToggleSave}
              className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-40"
              style={
                isSaved
                  ? {
                      background: 'var(--accent-soft)',
                      borderColor: 'var(--border-accent)',
                      color: 'var(--accent)',
                    }
                  : undefined
              }
            >
              {isSaved ? (
                <BookmarkCheck className="w-3.5 h-3.5" />
              ) : (
                <Bookmark className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              )}
              <span className="hidden sm:inline">
                {isSaved ? t.savedTableBtn : t.saveTableBtn}
              </span>
            </button>
          )}

          {game && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              className="theme-btn-secondary inline-flex items-center justify-center rounded-lg px-2 py-1.5 disabled:opacity-50 cursor-pointer"
              title={t.refreshTitle}
              aria-label={t.refreshTitle}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
                style={{ color: 'var(--accent)' }}
              />
            </button>
          )}

          {onOpenRecords && (
            <button
              type="button"
              onClick={onOpenRecords}
              className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold cursor-pointer"
              title={t.records.pageTitle}
              aria-label={t.records.pageTitle}
            >
              <ClipboardList className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              <span className="hidden lg:inline">{t.records.navBtn}</span>
            </button>
          )}

          {user && (
            <button
              type="button"
              onClick={onOpenFriends}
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
              onClick={onOpenAdmin}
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
              <span className="hidden xl:inline max-w-[80px] truncate">{user.displayName}</span>
              <LogOut className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              {t.signIn}
            </button>
          )}

          <button
            type="button"
            onClick={onNewGame}
            className="theme-btn-primary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t.newGame}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
