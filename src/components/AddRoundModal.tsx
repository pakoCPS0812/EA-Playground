import { AlertTriangle, Crown, Eraser, PlusCircle, Shuffle, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { GameState } from '../../shared/types.ts';
import {
  getCardMultiplier,
  getCellEffective,
  getLastManTieRule,
  getScoringMode,
} from '../../shared/scoring.ts';
import { getSeatSuit } from '../lib/suits.ts';
import { primeNukeAudio } from '../lib/nukeEffects.ts';
import { useI18n } from '../lib/i18n.tsx';
import { TieBreakerDrawModal } from './TieBreakerDrawModal.tsx';

const CARD_OPTIONS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] as const;

interface AddRoundModalProps {
  game: GameState;
  isSubmitting: boolean;
  error?: string | null;
  onAddRound: (
    entries: Record<string, number>,
    tieBreak?: { lastManLoserId?: string | null; tieBreakDraw?: Record<string, string> | null },
  ) => Promise<boolean>;
  onClose: () => void;
}

export function AddRoundModal({
  game,
  isSubmitting,
  error,
  onAddRound,
  onClose,
}: AddRoundModalProps) {
  const { t } = useI18n();
  const [selected, setSelected] = useState<Record<string, number>>({});
  const [showTieDrawModal, setShowTieDrawModal] = useState(false);

  const activePlayers = game.activePlayerIds
    .map((id) => game.players.find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSubmitting, onClose]);

  const allSelected = activePlayers.every((p) => typeof selected[p.id] === 'number');
  const zeroCount = activePlayers.filter((p) => selected[p.id] === 0).length;
  const showWinnerHint = allSelected && zeroCount !== 1;
  const roundNumber = game.rounds.length + 1;
  const isLastManMode = getScoringMode(game.rules) === 'last_man_losing';
  const isDrawTieBreakMode = isLastManMode && getLastManTieRule(game.rules) === 'draw_card';
  const maxSelectedCards = Object.values(selected).reduce(
    (max, count) => (count > max ? count : max),
    0,
  );
  const tiedMaxPlayers =
    isLastManMode && maxSelectedCards > 0
      ? activePlayers.filter((p) => selected[p.id] === maxSelectedCards)
      : [];
  const needsCardDraw = allSelected && isDrawTieBreakMode && tiedMaxPlayers.length >= 2;

  function pickCard(playerId: string, cards: number) {
    setSelected((prev) => ({ ...prev, [playerId]: cards }));
  }

  async function handleConfirm() {
    if (!allSelected || isSubmitting) return;
    if (needsCardDraw) {
      setShowTieDrawModal(true);
      return;
    }
    primeNukeAudio();
    const payload: Record<string, number> = {};
    for (const player of activePlayers) {
      payload[player.id] = selected[player.id];
    }
    const ok = await onAddRound(payload);
    if (ok) {
      setSelected({});
      onClose();
    }
  }

  async function handleTieDrawConfirm(
    loserPlayerId: string,
    tieBreakDraw: Record<string, string> | null,
  ) {
    const payload: Record<string, number> = {};
    for (const player of activePlayers) {
      payload[player.id] = selected[player.id];
    }
    const ok = await onAddRound(payload, { lastManLoserId: loserPlayerId, tieBreakDraw });
    if (ok) {
      setShowTieDrawModal(false);
      setSelected({});
      onClose();
    }
  }

  return (
    <div
      className="theme-backdrop fixed inset-0 z-50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-round-modal-title"
        className="theme-panel w-full max-w-3xl overflow-hidden flex flex-col max-h-[92vh]"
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
              id="add-round-modal-title"
              className="font-display text-lg font-bold flex items-center gap-2 flex-wrap"
              style={{ color: 'var(--text-primary)' }}
            >
              <span>{t.dealRoundTitle(roundNumber)}</span>
              <span
                className="font-sans text-[11px] font-medium rounded-full px-2.5 py-0.5"
                style={{
                  background: 'var(--accent-soft)',
                  color: 'var(--accent)',
                  border: '1px solid var(--border-panel)',
                }}
              >
                {t.formatRules(game.rules)}
              </span>
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              {t.dealRoundSubtitle}
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="rounded-lg p-1.5 opacity-70 hover:opacity-100 cursor-pointer disabled:opacity-40"
            style={{ color: 'var(--text-secondary)' }}
            aria-label={t.close}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body: 2x2 Player Picker Grid */}
        <div className="p-4 sm:p-5 overflow-y-auto overscroll-contain space-y-3">
          {error && (
            <div className="theme-danger-box rounded-xl px-4 py-2.5 text-sm">
              {error}
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {activePlayers.map((player, seatIdx) => {
              const suit = getSeatSuit(seatIdx);
              const val = selected[player.id];
              const hasValue = typeof val === 'number';
              const isSafeInLastMan =
                hasValue && isLastManMode && val > 0 && maxSelectedCards > 0 && val < maxSelectedCards;
              const isLastManLoser =
                hasValue && isLastManMode && val > 0 && maxSelectedCards > 0 && val === maxSelectedCards;
              const mult = hasValue && !isSafeInLastMan ? getCardMultiplier(val, game.rules) : 1;
              const effective = hasValue && !isSafeInLastMan ? getCellEffective(val, game.rules) : 0;

              return (
                <div
                  key={player.id}
                  className="theme-subcard rounded-xl p-3 transition-colors"
                  style={{
                    borderColor: hasValue ? 'var(--border-accent)' : 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`text-sm leading-none shrink-0 ${
                          suit.isRed ? 'suit-red' : 'suit-dark'
                        }`}
                      >
                        {suit.symbol}
                      </span>
                      <span
                        className="text-sm font-bold truncate"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {player.name}
                      </span>
                      <span
                        className="text-[10px] shrink-0"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {t.seatLabel(seatIdx + 1)}
                      </span>
                    </div>

                    {!hasValue ? (
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px]"
                        style={{
                          border: '1px dashed var(--border-panel)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {t.selectPlaceholder}
                      </span>
                    ) : val === 0 ? (
                      <span
                        className="inline-flex items-center gap-1 text-sm font-bold tabular-nums"
                        style={{ color: 'var(--winner-text)' }}
                      >
                        <Crown
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: 'var(--winner-icon)' }}
                        />
                        <span>0</span>
                      </span>
                    ) : isSafeInLastMan ? (
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums"
                        style={{
                          background: 'var(--surface-control)',
                          color: 'var(--text-muted)',
                          border: '1px solid var(--border-subtle)',
                        }}
                      >
                        0 ({val} · {t.safeCellTag})
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${
                          mult === 3
                            ? 'theme-pill-triple'
                            : mult === 2
                              ? 'theme-pill-double'
                              : ''
                        }`}
                        style={
                          mult === 1
                            ? {
                                background: 'var(--accent-soft)',
                                color: 'var(--text-primary)',
                                border: '1px solid var(--border-panel)',
                              }
                            : undefined
                        }
                      >
                        {mult > 1 ? `${val} × ${mult} = ${effective}` : `${val}`}
                        {isLastManLoser && (
                          <span className="text-[10px] opacity-85">
                            · {isDrawTieBreakMode && tiedMaxPlayers.length >= 2 ? t.tieDrawPendingTag : t.lastManTag}
                          </span>
                        )}
                      </span>
                    )}
                  </div>

                  {/* 0–13 Tap Grid (2 rows × 7 buttons) */}
                  <div className="grid grid-cols-7 gap-1.5">
                    {CARD_OPTIONS.map((num) => {
                      const isSelected = val === num;
                      const numMult = getCardMultiplier(num, game.rules);

                      let className =
                        'h-9 rounded-lg text-sm font-bold tabular-nums transition-all cursor-pointer disabled:opacity-40 flex items-center justify-center';
                      let inlineStyle: React.CSSProperties = {
                        background: 'var(--surface-input)',
                        border: '1px solid var(--border-subtle)',
                        color: 'var(--text-primary)',
                      };

                      if (num === 0) {
                        if (isSelected) {
                          inlineStyle = {
                            background: 'var(--cta-bg)',
                            border: '1px solid var(--border-accent)',
                            color: 'var(--cta-text)',
                            boxShadow: 'var(--cta-shadow)',
                          };
                        } else {
                          inlineStyle = {
                            background: 'var(--accent-soft)',
                            border: '1px solid var(--border-accent)',
                            color: 'var(--winner-text)',
                          };
                        }
                      } else if (isSelected) {
                        if (numMult === 3) {
                          className += ' theme-pill-triple';
                          inlineStyle = { filter: 'brightness(1.15)', borderWidth: '2px' };
                        } else {
                          inlineStyle = {
                            background: 'var(--cta-bg)',
                            border: '1px solid var(--border-accent)',
                            color: 'var(--cta-text)',
                            boxShadow: 'var(--cta-shadow)',
                          };
                        }
                      } else if (numMult === 3) {
                        className += ' theme-pill-triple';
                        inlineStyle = {};
                      } else if (numMult === 2) {
                        className += ' theme-pill-double';
                        inlineStyle = {};
                      }

                      return (
                        <button
                          key={num}
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => pickCard(player.id, num)}
                          aria-label={t.cardsAria(player.name, num)}
                          aria-pressed={isSelected}
                          className={className}
                          style={inlineStyle}
                        >
                          {num}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {showWinnerHint && (
            <p className="theme-pill-double inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              {zeroCount === 0 ? t.noWinnerHint : t.multiWinnerHint(zeroCount)}{' '}
              {t.stillCanConfirm}
            </p>
          )}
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
            disabled={isSubmitting || Object.keys(selected).length === 0}
            onClick={() => setSelected({})}
            className="theme-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium disabled:opacity-40 cursor-pointer"
          >
            <Eraser className="w-3.5 h-3.5" />
            {t.clear}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="theme-btn-secondary rounded-xl px-4 py-2 text-sm font-medium cursor-pointer disabled:opacity-40"
            >
              {t.cancel}
            </button>
            <button
              type="button"
              disabled={!allSelected || isSubmitting}
              onClick={() => void handleConfirm()}
              className="theme-btn-primary inline-flex items-center gap-1.5 rounded-xl disabled:opacity-40 px-4 py-2 text-sm font-bold transition-colors cursor-pointer"
            >
              {needsCardDraw ? <Shuffle className="w-4 h-4" /> : <PlusCircle className="w-4 h-4" />}
              {isSubmitting
                ? t.saving
                : needsCardDraw
                  ? t.tieDrawBtnLabel(roundNumber)
                  : t.confirmRound(roundNumber)}
            </button>
          </div>
        </div>
      </div>

      {showTieDrawModal && (
        <TieBreakerDrawModal
          tiedPlayers={tiedMaxPlayers}
          tiedCards={maxSelectedCards}
          isSubmitting={isSubmitting}
          onConfirm={handleTieDrawConfirm}
          onCancel={() => setShowTieDrawModal(false)}
        />
      )}
    </div>
  );
}
