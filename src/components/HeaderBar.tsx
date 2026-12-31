import { ArrowLeft, Check, Copy, Database, Palette, Plus, RefreshCw, Server } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { GameState, GameSummary, StorageBackend } from '../../shared/types.ts';
import { useI18n } from '../lib/i18n.tsx';
import { THEMES, type ThemeId } from '../lib/themes.ts';

interface HeaderBarProps {
  game: GameState | null;
  recentGames: GameSummary[];
  backend: StorageBackend;
  theme: ThemeId;
  isLoading: boolean;
  onBackToHub?: () => void;
  onChangeTheme: (theme: ThemeId) => void;
  onSelectGame: (id: string) => void;
  onNewGame: () => void;
  onRefresh: () => void;
}

export function HeaderBar({
  game,
  recentGames,
  backend,
  theme,
  isLoading,
  onBackToHub,
  onChangeTheme,
  onSelectGame,
  onNewGame,
  onRefresh,
}: HeaderBarProps) {
  const { lang, setLang, t } = useI18n();
  const [copied, setCopied] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement>(null);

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

  async function handleCopyLink() {
    if (!game) return;
    try {
      const shareUrl = `${window.location.origin}/big-two?game=${encodeURIComponent(game.id)}`;
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted environments.
    }
  }

  return (
    <header className="theme-header backdrop-blur sticky top-0 z-20 shadow-md">
      <div className="mx-auto max-w-7xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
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
          <div className="relative h-10 w-9 shrink-0 select-none">
            <div className="playing-card-mini absolute inset-0 rounded-md -rotate-6 opacity-65" />
            <div className="playing-card-mini absolute inset-0 rounded-md rotate-3 flex flex-col items-center justify-center leading-none">
              <span className="text-[11px] font-black text-stone-900">2</span>
              <span className="text-xs text-stone-900 -mt-0.5">♠</span>
            </div>
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1
                className="font-display text-base sm:text-lg font-bold tracking-wide truncate"
                style={{ color: 'var(--text-primary)' }}
              >
                {t.appTitle}
              </h1>
              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] tracking-widest opacity-85 select-none">
                <span className="suit-dark">♠</span>
                <span className="suit-red">♥</span>
                <span className="suit-dark">♣</span>
                <span className="suit-red">♦</span>
              </span>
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
            {game && (
              <p className="text-xs truncate mt-0.5" style={{ color: 'var(--text-secondary)' }}>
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

        <div className="flex items-center gap-2 flex-wrap">
          {/* Language Switcher (中 | EN) */}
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
          <div className="relative" ref={themeMenuRef}>
            <button
              type="button"
              onClick={() => setThemeOpen((prev) => !prev)}
              className="theme-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm font-medium transition-colors cursor-pointer"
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
                        className="w-full flex items-center justify-between gap-1.5 rounded-lg px-2 py-2 text-left transition-colors cursor-pointer"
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

          {recentGames.length > 0 && (
            <select
              aria-label={t.switchGameAria}
              value={game?.id ?? ''}
              onChange={(e) => {
                if (e.target.value) onSelectGame(e.target.value);
              }}
              className="theme-input rounded-lg text-xs sm:text-sm px-2.5 py-1.5 max-w-[175px]"
            >
              {recentGames.map((item) => (
                <option key={item.id} value={item.id}>
                  {t.gameOption(item.title, item.roundCount, item.totalPlayers)}
                </option>
              ))}
            </select>
          )}

          {game && (
            <>
              <button
                type="button"
                onClick={handleCopyLink}
                className="theme-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm font-medium transition-colors cursor-pointer"
                title={t.shareTitle}
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5" style={{ color: 'var(--winner-text)' }} />
                ) : (
                  <Copy className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                )}
                <span className="hidden sm:inline">{copied ? t.copied : t.share}</span>
              </button>

              <button
                type="button"
                onClick={onRefresh}
                disabled={isLoading}
                className="theme-btn-secondary inline-flex items-center justify-center rounded-lg px-2.5 py-1.5 disabled:opacity-50 transition-colors cursor-pointer"
                title={t.refreshTitle}
                aria-label={t.refreshTitle}
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
                  style={{ color: 'var(--accent)' }}
                />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onNewGame}
            className="theme-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs sm:text-sm font-bold transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {t.newGame}
          </button>
        </div>
      </div>
    </header>
  );
}
