import { useEffect, useState } from 'react';
import { ArrowRight, Check, Copy, RotateCw, ShieldCheck, UserCheck, X } from 'lucide-react';
import type { SpinHistoryItem } from '../../../shared/spinwheel/wheel';
import { useI18n } from '../../lib/i18n.tsx';

interface TurnDrawModalContext {
  drawerName: string;
  turnNumber: number;
  totalTurns: number;
  nextDrawerName: string | null;
  remainingInPool: number;
}

interface WinnerModalProps {
  winner: SpinHistoryItem | null;
  isOpen: boolean;
  turnContext?: TurnDrawModalContext | null;
  onClose: () => void;
  onSpinAgain: () => void;
  onInspectProof: () => void;
}

export function WinnerModal({
  winner,
  isOpen,
  turnContext = null,
  onClose,
  onSpinAgain,
  onInspectProof,
}: WinnerModalProps) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!winner || !isOpen) return null;

  const oddsPercent = (100 / winner.proof.entryCount).toFixed(2);

  async function handleCopyWinner() {
    if (!winner) return;
    try {
      await navigator.clipboard.writeText(winner.label);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="winner-modal-title"
      onClick={onClose}
    >
      <div
        className="glass-panel-elevated animate-modal-pop relative w-full max-w-md overflow-hidden rounded-3xl p-6 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Dynamic Top Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 h-48 w-72 -translate-x-1/2 rounded-full opacity-40 blur-3xl"
          style={{ backgroundColor: winner.color }}
        />

        <button
          type="button"
          onClick={onClose}
          aria-label={t.sw.closeModalAria}
          className="glass-subtle absolute top-4 right-4 z-20 inline-flex h-8 w-8 items-center justify-center rounded-xl text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="relative z-10 flex flex-col items-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
            <span
              className="h-2.5 w-2.5 rounded-full shadow-sm"
              style={{ backgroundColor: winner.color }}
            />
            <span>
              {turnContext
                ? t.sw.turnWinnerBadge(
                    turnContext.turnNumber,
                    turnContext.totalTurns,
                    turnContext.drawerName,
                  )
                : t.sw.selectedOutcomeBadge}
            </span>
          </div>

          <h2
            id="winner-modal-title"
            className="font-display mt-1 max-w-full break-words text-3xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-4xl"
          >
            {winner.label}
          </h2>

          {turnContext && (
            <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
              <UserCheck className="h-3.5 w-3.5 text-cyan-400" />
              <span>
                {t.sw.pulledFromPool(winner.label, turnContext.remainingInPool)}
              </span>
            </p>
          )}

          {/* Fairness Summary Pill */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onInspectProof();
            }}
            className="glass-subtle mt-4 inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs text-[var(--text-secondary)] transition hover:border-emerald-400/40 hover:text-[var(--text-primary)]"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            <span className="tabular-metrics">
              1 / {winner.proof.entryCount} ({oddsPercent}%)
            </span>
            <span className="text-[var(--text-muted)]">·</span>
            <span className="tabular-metrics text-cyan-400">
              {winner.proof.rawHex}
            </span>
          </button>

          {/* Actions */}
          <div className="mt-6 flex w-full flex-col gap-2.5 sm:flex-row">
            {turnContext ? (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:brightness-110"
              >
                <span>
                  {turnContext.nextDrawerName
                    ? t.sw.nextTurnBtn(turnContext.nextDrawerName)
                    : t.sw.viewAllPairingsBtn}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSpinAgain();
                }}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:brightness-110"
              >
                <RotateCw className="h-4 w-4" />
                <span>{t.sw.spinAgainBtn}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleCopyWinner}
              className="glass-subtle inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] transition hover:border-[var(--glass-border-strong)]"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-emerald-400" />
                  <span>{t.copied}</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 text-[var(--text-secondary)]" />
                  <span>{t.sw.copyBtn}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
