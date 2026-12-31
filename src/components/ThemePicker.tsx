import { Palette, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../lib/i18n.tsx';
import { THEMES, type ThemeId } from '../lib/themes.ts';

interface ThemePickerProps {
  theme: ThemeId;
  onChangeTheme: (theme: ThemeId) => void;
  labelBreakpoint?: 'sm' | 'md';
}

export function ThemePicker({
  theme,
  onChangeTheme,
  labelBreakpoint = 'md',
}: ThemePickerProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const mobileSheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handleOutside(e: PointerEvent) {
      const target = e.target as Node;
      if (
        menuRef.current?.contains(target) ||
        mobileSheetRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }

    window.addEventListener('pointerdown', handleOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handleOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  function renderThemeGrid(isMobile: boolean) {
    return (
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
                setOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-1.5 rounded-lg text-left cursor-pointer ${
                isMobile ? 'px-2.5 py-2.5' : 'px-2 py-2'
              }`}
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
    );
  }

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="theme-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium cursor-pointer"
        title={t.switchThemeTitle}
        aria-label={t.switchThemeTitle}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <Palette className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
        <span className={labelBreakpoint === 'sm' ? 'hidden sm:inline' : 'hidden md:inline'}>
          {t.themes[theme].name}
        </span>
      </button>

      {/* Desktop popover */}
      {open && (
        <div className="theme-popover hidden sm:block absolute right-0 top-full mt-2 w-[370px] rounded-xl p-2 z-40">
          <div
            className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider mb-1"
            style={{ color: 'var(--text-muted)' }}
          >
            {t.themeTitle(THEMES.length)}
          </div>
          {renderThemeGrid(false)}
        </div>
      )}

      {/* Mobile portaled bottom sheet (escapes backdrop-blur header containing block) */}
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="theme-backdrop sm:hidden fixed inset-0 z-[60] backdrop-blur-xs flex items-end justify-center p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <div
              ref={mobileSheetRef}
              role="dialog"
              aria-modal="true"
              aria-label={t.switchThemeTitle}
              className="theme-popover w-full max-w-md rounded-2xl p-3 space-y-2.5 max-h-[80vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between gap-2 px-1">
                <div
                  className="text-xs font-bold uppercase tracking-wider"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {t.themeTitle(THEMES.length)}
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg p-1 opacity-75 hover:opacity-100 cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                  aria-label={t.close}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {renderThemeGrid(true)}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
