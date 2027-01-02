import { useState } from 'react';
import {
  ArrowDownAZ,
  BookmarkPlus,
  FileText,
  FolderOpen,
  Palette,
  Plus,
  RotateCcw,
  Shuffle,
  Trash2,
} from 'lucide-react';
import type { PaletteId, SavedWheel, WheelConfig, WheelEntry } from '../../../shared/spinwheel/wheel';
import { PALETTE_LIST, getSliceColor } from '../lib/palettes';
import { useI18n } from '../../lib/i18n.tsx';

interface EntriesPanelProps {
  config: WheelConfig;
  savedWheels: SavedWheel[];
  isSpinning: boolean;
  editingLocked?: boolean;
  onUnlockByResettingDraw?: () => void;
  onAddEntry: (label: string) => void;
  onUpdateEntry: (
    id: string,
    patch: Partial<Pick<WheelEntry, 'label' | 'color'>>
  ) => void;
  onRemoveEntry: (id: string) => void;
  onBulkReplace: (text: string) => boolean;
  onShuffle: () => void;
  onSort: () => void;
  onPaletteChange: (paletteId: PaletteId) => void;
  onClearCustomColors: () => void;
  onSaveWheel: () => void;
  onLoadSavedWheel: (id: string) => void;
  onDeleteSavedWheel: (id: string) => void;
  onResetDefault: () => void;
}

export function EntriesPanel({
  config,
  savedWheels,
  isSpinning,
  editingLocked = false,
  onUnlockByResettingDraw,
  onAddEntry,
  onUpdateEntry,
  onRemoveEntry,
  onBulkReplace,
  onShuffle,
  onSort,
  onPaletteChange,
  onClearCustomColors,
  onSaveWheel,
  onLoadSavedWheel,
  onDeleteSavedWheel,
  onResetDefault,
}: EntriesPanelProps) {
  const { t } = useI18n();
  const [newLabel, setNewLabel] = useState('');
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [savedFeedback, setSavedFeedback] = useState(false);

  const isLocked = isSpinning || editingLocked;
  const hasCustomColors = config.entries.some((e) => Boolean(e.color));
  const perSlicePercent = (100 / Math.max(1, config.entries.length)).toFixed(1);

  function handleAddSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!newLabel.trim() || isLocked) return;
    onAddEntry(newLabel);
    setNewLabel('');
  }

  function openBulkEditor() {
    setBulkText(config.entries.map((e) => e.label).join('\n'));
    setBulkError(null);
    setBulkMode(true);
  }

  function applyBulkEdit() {
    const ok = onBulkReplace(bulkText);
    if (!ok) {
      setBulkError(t.sw.bulkMinLinesError);
      return;
    }
    setBulkError(null);
    setBulkMode(false);
  }

  function handleSaveWheel() {
    onSaveWheel();
    setSavedFeedback(true);
    window.setTimeout(() => setSavedFeedback(false), 1800);
  }

  return (
    <div className="flex flex-col gap-5">
      {editingLocked && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
          <span>{t.sw.poolLockedBanner}</span>
          {onUnlockByResettingDraw && (
            <button
              type="button"
              onClick={onUnlockByResettingDraw}
              className="shrink-0 rounded-lg bg-amber-400/20 px-2.5 py-1 font-semibold text-amber-100 hover:bg-amber-400/30"
            >
              {t.sw.resetDrawBtn}
            </button>
          )}
        </div>
      )}

      {/* Add Entry Form / Bulk Toggle */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
            {t.sw.wheelEntriesTitle}
          </span>
          <span className="tabular-metrics text-xs text-[var(--text-muted)]">
            {t.sw.slicesEachStatus(config.entries.length, perSlicePercent)}
          </span>
        </div>

        {!bulkMode ? (
          <form onSubmit={handleAddSubmit} className="flex gap-2">
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              disabled={isLocked || config.entries.length >= 60}
              maxLength={60}
              placeholder={t.sw.addEntryPlaceholder}
              className="glass-input flex-1 rounded-xl px-3.5 py-2 text-sm placeholder:text-[var(--text-muted)]"
            />
            <button
              type="submit"
              disabled={isLocked || !newLabel.trim() || config.entries.length >= 60}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3.5 py-2 text-sm font-semibold text-white shadow-md shadow-indigo-500/20 transition hover:bg-indigo-400 disabled:opacity-45"
            >
              <Plus className="h-4 w-4" />
              <span>{t.sw.addBtn}</span>
            </button>
          </form>
        ) : (
          <div className="space-y-2">
            <textarea
              rows={6}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={t.sw.bulkPlaceholder}
              className="glass-input custom-scrollbar w-full rounded-xl p-3 text-sm"
            />
            {bulkError && (
              <p className="text-xs text-rose-400">{bulkError}</p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBulkMode(false)}
                className="glass-subtle rounded-xl px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)]"
              >
                {t.sw.cancelBtn}
              </button>
              <button
                type="button"
                onClick={applyBulkEdit}
                className="rounded-xl bg-indigo-500 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-400"
              >
                {t.sw.applyLinesBtn}
              </button>
            </div>
          </div>
        )}

        {/* Quick Action Row */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={isLocked}
            onClick={onShuffle}
            className="glass-subtle inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] disabled:opacity-45"
            title={t.sw.shuffleTitle}
          >
            <Shuffle className="h-3.5 w-3.5" />
            <span>{t.sw.shuffleBtn}</span>
          </button>

          <button
            type="button"
            disabled={isLocked}
            onClick={onSort}
            className="glass-subtle inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] disabled:opacity-45"
          >
            <ArrowDownAZ className="h-3.5 w-3.5" />
            <span>{t.sw.sortBtn}</span>
          </button>

          <button
            type="button"
            disabled={isLocked}
            onClick={() => (bulkMode ? setBulkMode(false) : openBulkEditor())}
            className="glass-subtle inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] disabled:opacity-45"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>{bulkMode ? t.sw.listViewBtn : t.sw.bulkEditBtn}</span>
          </button>

          <button
            type="button"
            disabled={isLocked}
            onClick={onResetDefault}
            className="glass-subtle ml-auto inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--text-muted)] transition hover:text-[var(--text-primary)] disabled:opacity-45"
            title={t.sw.resetTitle}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{t.sw.resetBtn}</span>
          </button>
        </div>
      </div>

      {/* Scrollable Entries List */}
      {!bulkMode && (
        <div className="custom-scrollbar max-h-60 space-y-1.5 overflow-y-auto pr-1">
          {config.entries.map((entry, idx) => {
            const resolvedColor = getSliceColor(entry, idx, config.paletteId);
            return (
              <div
                key={entry.id}
                className="glass-subtle flex items-center gap-2 rounded-xl px-2.5 py-1.5 transition hover:border-[var(--glass-border-strong)]"
              >
                <label
                  className="relative flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full ring-1 ring-white/25"
                  style={{ backgroundColor: resolvedColor }}
                  title={t.sw.pickColorTitle}
                >
                  <input
                    type="color"
                    value={resolvedColor}
                    disabled={isSpinning}
                    onChange={(e) =>
                      onUpdateEntry(entry.id, { color: e.target.value })
                    }
                    className="sr-only"
                    aria-label={t.sw.colorForAria(entry.label)}
                  />
                </label>

                <input
                  type="text"
                  value={entry.label}
                  disabled={isLocked}
                  maxLength={60}
                  onChange={(e) =>
                    onUpdateEntry(entry.id, { label: e.target.value })
                  }
                  aria-label={t.sw.optionAria(idx + 1)}
                  className="min-w-0 flex-1 bg-transparent text-sm text-[var(--text-primary)] focus:outline-none"
                />

                <button
                  type="button"
                  disabled={isLocked || config.entries.length <= 2}
                  onClick={() => onRemoveEntry(entry.id)}
                  aria-label={t.sw.removeAria(entry.label)}
                  className="rounded-lg p-1 text-[var(--text-muted)] transition hover:bg-rose-500/15 hover:text-rose-400 disabled:opacity-30"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Curated Slice Palettes */}
      <div className="border-t border-[var(--glass-border)] pt-4">
        <div className="mb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
            <Palette className="h-3.5 w-3.5 text-indigo-400" />
            <span>{t.sw.slicePaletteTitle}</span>
          </div>
          {hasCustomColors && (
            <button
              type="button"
              onClick={onClearCustomColors}
              className="text-[11px] font-medium text-cyan-400 hover:underline"
            >
              {t.sw.resetCustomTints}
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          {PALETTE_LIST.map((palette) => {
            const active = config.paletteId === palette.id;
            return (
              <button
                key={palette.id}
                type="button"
                disabled={isSpinning}
                onClick={() => onPaletteChange(palette.id)}
                className={`flex flex-col gap-1.5 rounded-xl p-2.5 text-left transition ${
                  active
                    ? 'border border-indigo-400/60 bg-indigo-500/15 shadow-sm'
                    : 'glass-subtle hover:border-[var(--glass-border-strong)]'
                }`}
              >
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  {t.sw.paletteNames[palette.id] ?? palette.name}
                </span>
                <div className="flex items-center gap-1">
                  {palette.colors.slice(0, 6).map((hex) => (
                    <span
                      key={hex}
                      className="h-3 w-3 rounded-full ring-1 ring-white/20"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Saved Custom Wheels (localStorage) */}
      <div className="border-t border-[var(--glass-border)] pt-4">
        <div className="mb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
            <FolderOpen className="h-3.5 w-3.5 text-cyan-400" />
            <span>{t.sw.savedLocallyTitle}</span>
          </div>
          <button
            type="button"
            disabled={isSpinning}
            onClick={handleSaveWheel}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-500/15 px-2.5 py-1 text-xs font-semibold text-indigo-400 ring-1 ring-indigo-500/30 transition hover:bg-indigo-500/25 disabled:opacity-45"
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
            <span>{savedFeedback ? t.sw.savedFeedback : t.sw.saveCurrentBtn}</span>
          </button>
        </div>

        {savedWheels.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--glass-border)] px-3 py-3 text-center text-xs text-[var(--text-muted)]">
            {t.sw.savedLocallyEmpty}
          </p>
        ) : (
          <div className="custom-scrollbar max-h-36 space-y-1.5 overflow-y-auto pr-1">
            {savedWheels.map((wheel) => (
              <div
                key={wheel.id}
                className="glass-subtle flex items-center justify-between gap-2 rounded-xl px-3 py-2"
              >
                <button
                  type="button"
                  disabled={isSpinning}
                  onClick={() => onLoadSavedWheel(wheel.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="truncate text-xs font-semibold text-[var(--text-primary)] hover:text-indigo-400">
                    {wheel.config.title}
                  </div>
                  <div className="tabular-metrics text-[10px] text-[var(--text-muted)]">
                    {t.sw.savedWheelMeta(
                      wheel.config.entries.length,
                      t.sw.paletteNames[wheel.config.paletteId] ?? wheel.config.paletteId,
                    )}
                  </div>
                </button>
                <button
                  type="button"
                  disabled={isSpinning}
                  onClick={() => onDeleteSavedWheel(wheel.id)}
                  aria-label={t.sw.deleteSavedWheelAria(wheel.config.title)}
                  className="rounded-lg p-1 text-[var(--text-muted)] transition hover:bg-rose-500/15 hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
