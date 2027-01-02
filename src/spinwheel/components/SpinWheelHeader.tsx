import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ClipboardList,
  Database,
  Link2,
  Loader2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { DbProvider } from '../../../shared/spinwheel/assets';
import type { WheelConfig } from '../../../shared/spinwheel/wheel';
import { ThemePicker } from '../../components/ThemePicker.tsx';
import { useI18n } from '../../lib/i18n.tsx';
import type { ThemeId } from '../../lib/themes.ts';
import { WHEEL_PRESETS } from '../lib/presets';
import { buildShareUrl } from '../lib/shareCodec';

interface SpinWheelHeaderProps {
  config: WheelConfig;
  theme: ThemeId;
  isSpinning: boolean;
  loadedFromShare: boolean;
  dbProvider: DbProvider;
  dbSyncStatus: 'idle' | 'syncing' | 'saved' | 'offline';
  headerLogoUrl?: string | null;
  onBackToHub: () => void;
  onChangeTheme: (theme: ThemeId) => void;
  onOpenRecords?: () => void;
  onTitleChange: (title: string) => void;
  onSelectPreset: (presetId: string) => void;
  onInspectFairness: () => void;
  onOpenDbAssets: () => void;
}

export function SpinWheelHeader({
  config,
  theme,
  isSpinning,
  loadedFromShare,
  dbProvider,
  dbSyncStatus,
  headerLogoUrl,
  onBackToHub,
  onChangeTheme,
  onOpenRecords,
  onTitleChange,
  onSelectPreset,
  onInspectFairness,
  onOpenDbAssets,
}: SpinWheelHeaderProps) {
  const { lang, setLang, t } = useI18n();
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setPresetsOpen(false);
      }
    }
    if (presetsOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [presetsOpen]);

  async function handleCopyShareLink() {
    const shareUrl = buildShareUrl(config, `${window.location.origin}/spin-wheel`);
    window.history.replaceState({}, '', shareUrl);

    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = shareUrl;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }

    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
  }

  return (
    <header className="theme-header backdrop-blur sticky top-0 z-30 shadow-md">
      <div className="mx-auto max-w-7xl px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
        {/* Left: Back to Hub + Wheel emblem + Title */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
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

          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-rose-500 via-indigo-500 to-emerald-400 shadow-md"
            aria-hidden="true"
          >
            {headerLogoUrl ? (
              <img
                src={headerLogoUrl}
                alt="Spin Wheel Logo"
                className="h-full w-full object-cover"
              />
            ) : (
              <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="none">
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
                <path d="M12 3V12L19.8 7.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                <path d="M12 12L19.8 16.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                <circle cx="12" cy="12" r="2.2" fill="currentColor" />
              </svg>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1
                className="font-display text-base font-bold tracking-wide truncate"
                style={{ color: 'var(--text-primary)' }}
              >
                {t.catalog['spin-wheel'].name}
              </h1>
              {loadedFromShare && (
                <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 text-[10px] font-medium text-cyan-400 ring-1 ring-cyan-500/30">
                  {t.sw.sharedLinkBadge}
                </span>
              )}
            </div>
            <input
              type="text"
              value={config.title}
              onChange={(e) => onTitleChange(e.target.value)}
              disabled={isSpinning}
              maxLength={64}
              aria-label={t.sw.wheelTitleAria}
              className="w-full max-w-xs truncate bg-transparent text-xs font-medium focus:outline-none"
              style={{ color: 'var(--text-secondary)' }}
              placeholder={t.sw.wheelTitlePlaceholder}
            />
          </div>
        </div>

        {/* Right: Language + ThemePicker + Records + DB + Fairness + Presets + Share */}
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

          <ThemePicker
            theme={theme}
            onChangeTheme={onChangeTheme}
            labelBreakpoint="md"
          />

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

          {/* NoSQL DB Status Pill */}
          <button
            type="button"
            onClick={onOpenDbAssets}
            className="theme-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer"
            title={t.sw.openDbAssetsTitle}
          >
            {dbSyncStatus === 'syncing' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" />
            ) : (
              <Database
                className={`h-3.5 w-3.5 ${
                  dbProvider === 'upstash-redis'
                    ? 'text-emerald-400'
                    : dbProvider === 'local-nosql-dev'
                      ? 'text-cyan-400'
                      : 'text-amber-400'
                }`}
              />
            )}
            <span className="hidden sm:inline">
              {dbSyncStatus === 'syncing'
                ? t.sw.syncing
                : dbProvider === 'upstash-redis'
                  ? t.sw.providerUpstash
                  : dbProvider === 'local-nosql-dev'
                    ? t.sw.providerLocalNoSql
                    : t.sw.providerLocalCache}
            </span>
          </button>

          {/* CSPRNG Verified Pill */}
          <button
            type="button"
            onClick={onInspectFairness}
            className="theme-btn-secondary hidden items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-emerald-500 xl:inline-flex cursor-pointer"
            title={t.sw.inspectFairnessTitle}
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>{t.sw.csprngFair}</span>
          </button>

          {/* Presets Dropdown */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              disabled={isSpinning}
              onClick={() => setPresetsOpen((o) => !o)}
              className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-50"
              aria-expanded={presetsOpen}
              aria-haspopup="menu"
            >
              <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
              <span className="hidden sm:inline">{t.sw.presetsBtn}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 opacity-70 transition-transform ${
                  presetsOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {presetsOpen && (
              <div
                role="menu"
                className="theme-popover absolute right-0 mt-2 w-64 rounded-2xl p-1.5 z-40"
              >
                <div
                  className="px-2.5 py-1.5 text-[11px] font-semibold tracking-wider uppercase"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {t.sw.curatedTemplates}
                </div>
                {WHEEL_PRESETS.map((preset) => {
                  const localized = t.sw.presets[preset.id];
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onSelectPreset(preset.id);
                        setPresetsOpen(false);
                      }}
                      className="flex w-full flex-col rounded-xl px-2.5 py-2 text-left transition hover:bg-indigo-500/12 cursor-pointer"
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className="text-xs font-semibold"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {localized?.name ?? preset.name}
                        </span>
                        <span
                          className="tabular-metrics text-[10px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {t.sw.slicesCount(preset.entries.length)}
                        </span>
                      </div>
                      <span
                        className="mt-0.5 text-[11px]"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {localized?.tagline ?? preset.tagline}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Share Link */}
          <button
            type="button"
            onClick={() => void handleCopyShareLink()}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer transition ${
              copied
                ? 'bg-emerald-500 text-white shadow-sm'
                : 'theme-btn-primary'
            }`}
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t.copied}</span>
              </>
            ) : (
              <>
                <Link2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t.share}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
