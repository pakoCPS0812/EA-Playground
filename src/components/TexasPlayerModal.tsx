import { Check, Coins, RotateCcw, Trash2, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  cashToChips,
  chipsToCash,
  type TexasGameState,
  type TexasPlayer,
  type TexasPlayerStats,
} from '../../shared/texas.ts';
import { useI18n } from '../lib/i18n.tsx';
import { formatDateTime } from '../lib/time.ts';

interface TexasPlayerModalProps {
  game: TexasGameState;
  player: TexasPlayer;
  stats: TexasPlayerStats;
  canEdit: boolean;
  isBusy: boolean;
  onRename: (name: string) => Promise<void>;
  onAddRebuy: (payload: { chips: number; cash: number; note?: string }) => Promise<void>;
  onSetChips: (chips: number | null, markCashedOut: boolean) => Promise<void>;
  onReenter: (addBuyIn: boolean) => Promise<void>;
  onDeleteEntry: (entryId: string) => Promise<void>;
  onClose: () => void;
}

export function TexasPlayerModal({
  game,
  player,
  stats,
  canEdit,
  isBusy,
  onRename,
  onAddRebuy,
  onSetChips,
  onReenter,
  onDeleteEntry,
  onClose,
}: TexasPlayerModalProps) {
  const { lang, t } = useI18n();
  const [nameDraft, setNameDraft] = useState(player.name);
  const [rebuyChipsDraft, setRebuyChipsDraft] = useState(String(game.rules.buyInChips));
  const [rebuyCashDraft, setRebuyCashDraft] = useState(String(game.rules.buyInCash));
  const [rebuyNote, setRebuyNote] = useState('');
  const [chipsDraft, setChipsDraft] = useState(
    player.finalChips !== null ? String(player.finalChips) : '',
  );

  const playerEntries = game.entries
    .filter((e) => e.playerId === player.id)
    .slice()
    .reverse();

  async function handleSaveName(e: FormEvent) {
    e.preventDefault();
    const clean = nameDraft.trim();
    if (!clean || clean === player.name) return;
    await onRename(clean);
  }

  async function handleRebuySubmit(e: FormEvent) {
    e.preventDefault();
    const chips = Number(rebuyChipsDraft);
    const cash = Number(rebuyCashDraft);
    if (!Number.isFinite(chips) || chips <= 0 || !Number.isFinite(cash) || cash <= 0) return;
    await onAddRebuy({ chips, cash, note: rebuyNote.trim() || undefined });
    setRebuyNote('');
    setRebuyChipsDraft(String(game.rules.buyInChips));
    setRebuyCashDraft(String(game.rules.buyInCash));
  }

  async function handleSaveChips(markCashedOut: boolean) {
    if (!chipsDraft.trim()) {
      await onSetChips(null, false);
      return;
    }
    const parsed = Number(chipsDraft);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    await onSetChips(parsed, markCashedOut);
  }

  return (
    <div
      className="theme-backdrop fixed inset-0 z-50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="theme-panel w-full max-w-md overflow-hidden flex flex-col max-h-[90dvh]">
        <div
          className="flex items-center justify-between gap-2 px-5 py-3.5"
          style={{
            borderBottom: '1px solid var(--border-panel)',
            background: 'var(--surface-footer)',
          }}
        >
          <div className="min-w-0">
            <h3
              className="font-display text-base font-bold truncate"
              style={{ color: 'var(--text-primary)' }}
            >
              {t.tx.playerModalTitle} · {player.name}
            </h3>
            <p className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {t.tx.buyInsShort(
                stats.buyInCount,
                stats.totalBuyInChips,
                stats.totalBuyInCash,
                game.rules.currency,
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 opacity-70 hover:opacity-100 cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
            aria-label={t.close}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 flex-1 min-h-0 overflow-y-auto overscroll-contain">
          {/* Rename */}
          <form onSubmit={handleSaveName} className="flex items-center gap-2">
            <input
              type="text"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              maxLength={24}
              disabled={!canEdit || isBusy}
              className="theme-input flex-1 min-w-0 rounded-xl px-3 py-2 text-sm font-semibold"
              aria-label={t.renamePlayer}
            />
            {canEdit && (
              <button
                type="submit"
                disabled={isBusy || !nameDraft.trim() || nameDraft.trim() === player.name}
                className="theme-btn-secondary rounded-xl px-3 py-2 text-xs font-bold cursor-pointer disabled:opacity-40"
              >
                {t.save}
              </button>
            )}
          </form>

          {/* Custom Rebuy */}
          {canEdit && (
            <form
              onSubmit={handleRebuySubmit}
              className="theme-subcard rounded-xl p-3.5 space-y-2.5"
            >
              <div
                className="text-xs font-bold flex items-center gap-1.5"
                style={{ color: 'var(--accent)' }}
              >
                <Coins className="w-3.5 h-3.5" />
                {t.tx.customRebuyTitle}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {t.tx.rebuyChipsLabel}
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="1"
                    step="any"
                    value={rebuyChipsDraft}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRebuyChipsDraft(val);
                      const num = Number(val);
                      if (Number.isFinite(num) && num > 0) {
                        setRebuyCashDraft(String(chipsToCash(num, game.rules)));
                      }
                    }}
                    className="theme-input w-full rounded-lg px-2.5 py-1.5 text-sm font-bold tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {t.tx.rebuyCashLabel} ({game.rules.currency})
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0.1"
                    step="any"
                    value={rebuyCashDraft}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRebuyCashDraft(val);
                      const num = Number(val);
                      if (Number.isFinite(num) && num > 0) {
                        setRebuyChipsDraft(String(cashToChips(num, game.rules)));
                      }
                    }}
                    className="theme-input w-full rounded-lg px-2.5 py-1.5 text-sm font-bold tabular-nums"
                  />
                </div>
              </div>
              <input
                type="text"
                value={rebuyNote}
                onChange={(e) => setRebuyNote(e.target.value)}
                maxLength={60}
                placeholder={t.tx.rebuyNotePlaceholder}
                className="theme-input w-full rounded-lg px-2.5 py-1.5 text-xs"
              />
              <button
                type="submit"
                disabled={isBusy}
                className="theme-btn-primary w-full rounded-xl py-2 text-xs font-bold cursor-pointer disabled:opacity-40"
              >
                {t.tx.addRebuyBtn}
              </button>
            </form>
          )}

          {/* Stack / Cash-Out / Re-enter */}
          {canEdit && (
            <div className="theme-subcard rounded-xl p-3.5 space-y-2.5">
              <label className="block text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                {t.tx.finalChipsLabel}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={chipsDraft}
                  onChange={(e) => setChipsDraft(e.target.value)}
                  placeholder="0"
                  className="theme-input flex-1 min-w-0 rounded-lg px-3 py-1.5 text-sm font-bold tabular-nums"
                />
                <button
                  type="button"
                  disabled={isBusy || !chipsDraft.trim()}
                  onClick={() => void handleSaveChips(false)}
                  className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-40"
                >
                  <Check className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  {t.save}
                </button>
                <button
                  type="button"
                  disabled={isBusy || !chipsDraft.trim()}
                  onClick={() => void handleSaveChips(true)}
                  className="theme-btn-primary rounded-lg px-2.5 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-40"
                >
                  {t.tx.cashOutBtn}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {player.finalChips !== null && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setChipsDraft('');
                      void onSetChips(null, false);
                    }}
                    className="theme-btn-secondary rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                  >
                    {t.tx.clearChipsBtn}
                  </button>
                )}
                {player.status === 'cashed_out' && (
                  <>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setChipsDraft('');
                        void onReenter(false);
                      }}
                      className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                      {t.tx.reenterNoBuyIn}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setChipsDraft('');
                        void onReenter(true);
                      }}
                      className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                    >
                      <Coins className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                      {t.tx.reenterWithBuyIn}
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Player Ledger Entries */}
          <div className="space-y-2">
            <div
              className="text-[11px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t.tx.ledgerTitle} ({playerEntries.length})
            </div>
            {playerEntries.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {t.tx.noEntriesYet}
              </p>
            ) : (
              <div className="space-y-1.5">
                {playerEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="theme-subcard rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs tabular-nums"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                          style={{
                            background: 'var(--accent-soft)',
                            color: 'var(--accent)',
                          }}
                        >
                          {entry.type === 'buy_in' ? t.tx.entryBuyIn : t.tx.entryRebuy}
                        </span>
                        <span className="font-bold" style={{ color: 'var(--text-primary)' }}>
                          {entry.chips} · {game.rules.currency}
                          {entry.cash}
                        </span>
                      </div>
                      <div className="text-[10px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                        {formatDateTime(entry.createdAt, lang)}
                        {entry.note ? ` · ${entry.note}` : ''}
                      </div>
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void onDeleteEntry(entry.id)}
                        className="rounded-md p-1 opacity-60 hover:opacity-100 cursor-pointer shrink-0"
                        style={{ color: 'var(--danger-text)' }}
                        title={t.tx.deleteEntry}
                        aria-label={t.tx.deleteEntry}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
