import { Check, RefreshCw, Shuffle, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Player } from '../../shared/types.ts';
import { drawTieBreakCards, type DrawnCard } from '../../shared/scoring.ts';
import { primeNukeAudio } from '../lib/nukeEffects.ts';
import { useI18n } from '../lib/i18n.tsx';

interface TieBreakerDrawModalProps {
  tiedPlayers: Player[];
  tiedCards: number;
  isSubmitting: boolean;
  onConfirm: (
    loserPlayerId: string,
    tieBreakDraw: Record<string, string> | null,
  ) => Promise<void>;
  onCancel: () => void;
}

export function TieBreakerDrawModal({
  tiedPlayers,
  tiedCards,
  isSubmitting,
  onConfirm,
  onCancel,
}: TieBreakerDrawModalProps) {
  const { t } = useI18n();
  const [drawResult, setDrawResult] = useState<{
    draws: Record<string, DrawnCard>;
    loserPlayerId: string;
  }>(() => drawTieBreakCards(tiedPlayers.map((p) => p.id)));
  const [revealedIds, setRevealedIds] = useState<string[]>([]);
  const [manualLoserId, setManualLoserId] = useState<string | null>(null);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !isSubmitting) onCancel();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSubmitting, onCancel]);

  const allRevealed = tiedPlayers.every((p) => revealedIds.includes(p.id));
  const resolvedLoserId = manualLoserId ?? (allRevealed ? drawResult.loserPlayerId : null);
  const canConfirm = Boolean(resolvedLoserId) && !isSubmitting;

  function handleReveal(playerId: string) {
    setManualLoserId(null);
    setRevealedIds((prev) => (prev.includes(playerId) ? prev : [...prev, playerId]));
  }

  function handleRevealAll() {
    setManualLoserId(null);
    setRevealedIds(tiedPlayers.map((p) => p.id));
  }

  function handleRedraw() {
    setManualLoserId(null);
    setRevealedIds([]);
    setDrawResult(drawTieBreakCards(tiedPlayers.map((p) => p.id)));
  }

  async function handleConfirm() {
    if (!resolvedLoserId || isSubmitting) return;
    primeNukeAudio();
    if (manualLoserId) {
      await onConfirm(manualLoserId, null);
      return;
    }
    const labels: Record<string, string> = {};
    for (const player of tiedPlayers) {
      const card = drawResult.draws[player.id];
      if (card) labels[player.id] = card.label;
    }
    await onConfirm(resolvedLoserId, labels);
  }

  return (
    <div
      className="theme-backdrop fixed inset-0 z-[60] backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tie-draw-modal-title"
        className="theme-panel w-full max-w-lg overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div
          className="flex items-center justify-between gap-3 px-5 py-4"
          style={{
            borderBottom: '1px solid var(--border-panel)',
            background: 'var(--surface-footer)',
          }}
        >
          <div className="min-w-0">
            <h2
              id="tie-draw-modal-title"
              className="font-display text-lg font-bold flex items-center gap-2"
              style={{ color: 'var(--text-primary)' }}
            >
              <Shuffle className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
              <span>{t.tieDrawTitle}</span>
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              {t.tieDrawSubtitle(tiedPlayers.length, tiedCards)}
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onCancel}
            className="rounded-lg p-1.5 opacity-70 hover:opacity-100 cursor-pointer disabled:opacity-40"
            style={{ color: 'var(--text-secondary)' }}
            aria-label={t.close}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {/* Card Draw Grid */}
          <div
            className={`grid gap-3 ${
              tiedPlayers.length >= 3 ? 'grid-cols-3' : 'grid-cols-2'
            }`}
          >
            {tiedPlayers.map((player) => {
              const card = drawResult.draws[player.id];
              const isRevealed = revealedIds.includes(player.id);
              const isLoser = resolvedLoserId === player.id && !manualLoserId;
              const isSafe = Boolean(resolvedLoserId && !manualLoserId && !isLoser);

              return (
                <div key={player.id} className="flex flex-col items-center gap-2">
                  <div
                    className="text-xs sm:text-sm font-bold truncate max-w-full"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {player.name}
                  </div>

                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => handleReveal(player.id)}
                    className="relative w-24 h-36 sm:w-28 sm:h-40 rounded-2xl flex flex-col items-center justify-center transition-transform active:scale-95 cursor-pointer select-none shadow-lg"
                    style={
                      isRevealed && card
                        ? {
                            background: 'linear-gradient(180deg, #fffdf8 0%, #f5ede0 100%)',
                            border: isLoser
                              ? '3px solid #f43f5e'
                              : isSafe
                                ? '2px solid rgba(16, 185, 129, 0.55)'
                                : '2px solid #d4c7ad',
                            boxShadow: isLoser
                              ? '0 0 22px rgba(244, 63, 94, 0.45)'
                              : '0 8px 20px rgba(0, 0, 0, 0.25)',
                          }
                        : {
                            background:
                              'radial-gradient(circle at 35% 30%, #146c4e 0%, #073928 70%, #042117 100%)',
                            border: '2px solid rgba(229, 193, 94, 0.85)',
                            boxShadow:
                              'inset 0 0 0 4px rgba(229, 193, 94, 0.22), 0 8px 20px rgba(0, 0, 0, 0.35)',
                          }
                    }
                  >
                    {isRevealed && card ? (
                      <>
                        <span
                          className={`absolute top-2 left-2.5 text-xs font-black leading-none ${
                            card.isRed ? 'text-rose-600' : 'text-stone-900'
                          }`}
                        >
                          {card.rank}
                        </span>
                        <span
                          className={`text-4xl font-black leading-none ${
                            card.isRed ? 'text-rose-600' : 'text-stone-900'
                          }`}
                        >
                          {card.rank}
                        </span>
                        <span
                          className={`text-2xl leading-none mt-0.5 ${
                            card.isRed ? 'text-rose-600' : 'text-stone-900'
                          }`}
                        >
                          {card.suit}
                        </span>
                        <span
                          className={`absolute bottom-2 right-2.5 text-xs font-black leading-none rotate-180 ${
                            card.isRed ? 'text-rose-600' : 'text-stone-900'
                          }`}
                        >
                          {card.rank}
                        </span>
                      </>
                    ) : (
                      <div className="flex flex-col items-center gap-1.5 text-amber-200/90">
                        <div className="text-sm tracking-widest opacity-80">♠♥♣♦</div>
                        <span className="text-[10px] font-bold">{t.tieDrawTapCard}</span>
                      </div>
                    )}
                  </button>

                  {isLoser ? (
                    <span className="rounded-full px-2.5 py-0.5 text-[11px] font-black bg-rose-600 text-white">
                      {t.tieDrawLoserBadge}
                    </span>
                  ) : isSafe ? (
                    <span
                      className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                      style={{
                        background: 'var(--surface-control)',
                        color: 'var(--text-muted)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      {t.safeCellTag}
                    </span>
                  ) : (
                    <span className="h-5" aria-hidden="true" />
                  )}
                </div>
              );
            })}
          </div>

          {!allRevealed && (
            <div className="flex justify-center">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleRevealAll}
                className="theme-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-bold cursor-pointer"
              >
                <Shuffle className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                {t.tieDrawRevealAll}
              </button>
            </div>
          )}

          {/* Manual override for physical card draws */}
          <div
            className="pt-3 space-y-2"
            style={{ borderTop: '1px solid var(--border-subtle)' }}
          >
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {t.tieDrawManualLabel}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {tiedPlayers.map((player) => {
                const isManualSelected = manualLoserId === player.id;
                return (
                  <button
                    key={player.id}
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => setManualLoserId(isManualSelected ? null : player.id)}
                    className="rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer"
                    style={
                      isManualSelected
                        ? {
                            background: 'var(--triple-bg)',
                            color: 'var(--triple-text)',
                            border: '1px solid var(--triple-border)',
                          }
                        : {
                            background: 'var(--surface-control)',
                            color: 'var(--text-secondary)',
                            border: '1px solid var(--border-subtle)',
                          }
                    }
                  >
                    {player.name}
                    {isManualSelected ? ` · ${t.tieDrawLoserBadge}` : ''}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5"
          style={{
            borderTop: '1px solid var(--border-panel)',
            background: 'var(--surface-footer)',
          }}
        >
          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleRedraw}
            className="theme-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer disabled:opacity-40"
          >
            <RefreshCw className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
            {t.tieDrawRedraw}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onCancel}
              className="theme-btn-secondary rounded-xl px-4 py-2 text-sm font-medium cursor-pointer disabled:opacity-40"
            >
              {t.cancel}
            </button>
            <button
              type="button"
              disabled={!canConfirm}
              onClick={() => void handleConfirm()}
              className="theme-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold cursor-pointer disabled:opacity-40"
            >
              <Check className="w-4 h-4" />
              {isSubmitting ? t.saving : t.tieDrawConfirm}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
