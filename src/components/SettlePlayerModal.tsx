import { Check, HandCoins, Pencil, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { MultiplierRules, Player, PlayerSummary, RoundEntry } from '../../shared/types.ts';
import {
  getRoundCellEffective,
  getRoundCellMultiplier,
  getRoundCellRemaining,
  isRoundCellFullySettled,
  isRoundCellPartiallySettled,
} from '../../shared/scoring.ts';
import type { SeatSuit } from '../lib/suits.ts';
import { useI18n } from '../lib/i18n.tsx';

interface SettlePlayerModalProps {
  player: Player;
  summary: PlayerSummary;
  rounds: RoundEntry[];
  rules: MultiplierRules;
  seatSuit: SeatSuit | null;
  isSubmitting: boolean;
  onSettleAmount: (playerId: string, amount: number) => Promise<boolean>;
  onSettleAll: (playerId: string) => Promise<boolean>;
  onToggleCellSettle: (roundId: string, playerId: string, settled: boolean) => Promise<void>;
  onRenamePlayer: (playerId: string, name: string) => Promise<void>;
  onClose: () => void;
}

export function SettlePlayerModal({
  player,
  summary,
  rounds,
  rules,
  seatSuit,
  isSubmitting,
  onSettleAmount,
  onSettleAll,
  onToggleCellSettle,
  onRenamePlayer,
  onClose,
}: SettlePlayerModalProps) {
  const { t } = useI18n();
  const [amountInput, setAmountInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isRenaming, setIsRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState(player.name);

  const maxUnpaid = summary.unpaidTotal;
  const nonZeroRounds = rounds.filter((r) => {
    const cell = r.entries[player.id];
    return Boolean(cell && getRoundCellEffective(r, player.id, rules) > 0);
  });

  useEffect(() => {
    setNameDraft(player.name);
  }, [player.name]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !isSubmitting) {
        if (isRenaming) {
          setIsRenaming(false);
          setNameDraft(player.name);
        } else {
          onClose();
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSubmitting, isRenaming, player.name, onClose]);

  async function handleSaveName() {
    const trimmed = nameDraft.trim();
    setIsRenaming(false);
    if (!trimmed || trimmed === player.name) {
      setNameDraft(player.name);
      return;
    }
    await onRenamePlayer(player.id, trimmed);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSubmitting || maxUnpaid <= 0) return;

    const parsed = Number(amountInput);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      setError(t.invalidPositiveInt);
      return;
    }

    setError(null);
    const ok = await onSettleAmount(player.id, parsed);
    if (ok) {
      setAmountInput('');
      onClose();
    }
  }

  async function handleSettleAll() {
    if (isSubmitting || maxUnpaid <= 0) return;
    setError(null);
    const ok = await onSettleAll(player.id);
    if (ok) {
      onClose();
    }
  }

  return (
    <div
      className="theme-backdrop fixed inset-0 z-50 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settle-player-modal-title"
        className="theme-panel w-full max-w-md overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div
          className="flex items-center justify-between gap-2 px-5 py-4"
          style={{ borderBottom: '1px solid var(--border-panel)', background: 'var(--surface-footer)' }}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <HandCoins className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
            {isRenaming ? (
              <div className="flex items-center gap-1.5 flex-1 min-w-0">
                <input
                  autoFocus
                  type="text"
                  maxLength={24}
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleSaveName();
                    }
                  }}
                  className="theme-input rounded-lg px-2 py-1 text-sm font-bold flex-1 min-w-0"
                />
                <button
                  type="button"
                  onClick={() => void handleSaveName()}
                  className="theme-btn-primary rounded-lg p-1.5 cursor-pointer"
                  title={t.save}
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 min-w-0">
                <h2
                  id="settle-player-modal-title"
                  className="font-display text-base font-bold flex items-center gap-1.5 truncate"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {seatSuit && (
                    <span className={seatSuit.isRed ? 'suit-red' : 'suit-dark'}>
                      {seatSuit.symbol}
                    </span>
                  )}
                  <span className="truncate">{player.name}</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setIsRenaming(true)}
                  className="rounded-md p-1 opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                  style={{ color: 'var(--text-secondary)' }}
                  title={t.renamePlayer}
                  aria-label={t.renamePlayer}
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                {!seatSuit && (
                  <span
                    className="text-[10px] font-semibold rounded-full px-2 py-0.5 shrink-0"
                    style={{
                      background: 'var(--accent-soft)',
                      color: 'var(--accent)',
                      border: '1px solid var(--border-accent)',
                    }}
                  >
                    {t.benchTag}
                  </span>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="rounded-lg p-1 opacity-70 hover:opacity-100 cursor-pointer disabled:opacity-40"
            style={{ color: 'var(--text-secondary)' }}
            aria-label={t.close}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Balance Summary */}
          <div className="theme-subcard rounded-xl flex items-center justify-between px-4 py-3">
            <div>
              <div
                className="text-[11px] uppercase tracking-wider font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                {t.unpaidBalance}
              </div>
              <div
                className="text-xs mt-0.5 tabular-nums"
                style={{ color: 'var(--text-muted)' }}
              >
                {t.settledShort(summary.settledTotal)} · {t.grossTotal(summary.grossTotal)}
              </div>
            </div>
            <div
              className="text-2xl font-extrabold leading-none tabular-nums"
              style={{ color: 'var(--text-primary)' }}
            >
              {maxUnpaid}
            </div>
          </div>

          {/* 找數 By Amount Form */}
          <form onSubmit={handleSubmit} className="space-y-2.5">
            <label
              htmlFor="settle-amount-input"
              className="block text-xs font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t.settleAmountLabel}
            </label>
            {maxUnpaid <= 0 ? (
              <p className="text-sm py-2" style={{ color: 'var(--text-muted)' }}>
                {t.allSettledMessage(player.name)}
              </p>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <input
                    id="settle-amount-input"
                    autoFocus
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={amountInput}
                    onChange={(e) => {
                      setAmountInput(e.target.value);
                      setError(null);
                    }}
                    placeholder={`1–${maxUnpaid}`}
                    className="theme-input flex-1 rounded-xl px-3.5 py-2.5 text-base font-bold tabular-nums"
                  />
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => void handleSettleAll()}
                    className="theme-btn-secondary shrink-0 rounded-xl disabled:opacity-40 px-3.5 py-2.5 text-xs font-bold cursor-pointer"
                  >
                    {t.allBtn(maxUnpaid)}
                  </button>
                </div>
                {error && (
                  <p className="text-xs" style={{ color: 'var(--danger-text)' }}>
                    {error}
                  </p>
                )}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {t.oldestFirstHint}
                  </span>
                  <button
                    type="submit"
                    disabled={isSubmitting || !amountInput.trim()}
                    className="theme-btn-primary inline-flex items-center gap-1.5 rounded-xl disabled:opacity-40 px-4 py-2 text-xs font-bold cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {isSubmitting ? t.saving : t.confirmSettle}
                  </button>
                </div>
              </>
            )}
          </form>

          {/* Individual Rounds Cross-Out */}
          {nonZeroRounds.length > 0 && (
            <div
              className="space-y-2 pt-3"
              style={{ borderTop: '1px solid var(--border-subtle)' }}
            >
              <div
                className="text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-secondary)' }}
              >
                {t.crossOutByRound}
              </div>
              <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
                {nonZeroRounds.map((round) => {
                  const cell = round.entries[player.id];
                  const effective = getRoundCellEffective(round, player.id, rules);
                  const remaining = getRoundCellRemaining(round, player.id, rules);
                  const mult = getRoundCellMultiplier(round, player.id, rules);
                  const settled = isRoundCellFullySettled(round, player.id, rules);
                  const partial = isRoundCellPartiallySettled(round, player.id, rules);

                  return (
                    <div
                      key={round.id}
                      className="theme-subcard rounded-lg flex items-center justify-between px-3 py-1.5 text-xs tabular-nums"
                    >
                      <span style={{ color: 'var(--text-muted)' }}>
                        {t.roundHash(round.roundNumber)}
                      </span>
                      <div className="flex items-center gap-2">
                        <span
                          className={settled || partial ? 'line-through opacity-55' : 'font-bold'}
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {effective}
                        </span>
                        {mult > 1 && (
                          <span
                            className={`${
                              mult === 3 ? 'theme-pill-triple' : 'theme-pill-double'
                            } rounded-full px-1.5 text-[9px] font-bold`}
                          >
                            {cell.cards}×{mult}
                          </span>
                        )}
                        {partial && (
                          <span className="font-bold" style={{ color: 'var(--accent)' }}>
                            → {remaining}
                          </span>
                        )}
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => void onToggleCellSettle(round.id, player.id, !settled)}
                          className="theme-btn-secondary rounded-md px-2 py-0.5 text-[10px] font-semibold cursor-pointer disabled:opacity-40"
                        >
                          {settled ? t.undoAction : t.settleAction}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-end px-5 py-3"
          style={{ borderTop: '1px solid var(--border-panel)', background: 'var(--surface-footer)' }}
        >
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="theme-btn-secondary rounded-xl px-4 py-1.5 text-sm font-medium cursor-pointer disabled:opacity-40"
          >
            {t.done}
          </button>
        </div>
      </div>
    </div>
  );
}
