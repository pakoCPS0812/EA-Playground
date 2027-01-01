import { Calculator, Check, ChevronDown, ChevronUp, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  HK_FAN_PATTERNS,
  WIND_LABEL_EN,
  WIND_LABEL_ZH,
  WIND_ORDER,
  computeMahjongHandDeltas,
  getActiveMahjongPlayers,
  type AddMahjongHandInput,
  type MahjongGameState,
  type MahjongWinType,
} from '../../shared/mahjong.ts';
import { primeNukeAudio } from '../lib/nukeEffects.ts';
import { useI18n } from '../lib/i18n.tsx';

interface AddMahjongHandModalProps {
  game: MahjongGameState;
  isSubmitting: boolean;
  error?: string | null;
  onSubmit: (hand: AddMahjongHandInput) => Promise<boolean>;
  onClose: () => void;
}

const WIN_TYPES: readonly MahjongWinType[] = [
  'discard',
  'self_draw',
  'bao_self_draw',
  'draw',
  'false_win',
];

export function AddMahjongHandModal({
  game,
  isSubmitting,
  error,
  onSubmit,
  onClose,
}: AddMahjongHandModalProps) {
  const { lang, t } = useI18n();
  const [winType, setWinType] = useState<MahjongWinType>('discard');
  const [winnerId, setWinnerId] = useState<string | null>(null);
  const [loserId, setLoserId] = useState<string | null>(null);
  const [fan, setFan] = useState<number>(game.rules.minFan);
  const [note, setNote] = useState('');
  const [showHelper, setShowHelper] = useState(false);
  const [pickedPatterns, setPickedPatterns] = useState<Record<string, number>>({});

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isSubmitting, onClose]);

  const fanOptions = useMemo(() => {
    const start = winType === 'false_win' ? 0 : game.rules.minFan;
    const list: number[] = [];
    for (let i = start; i <= game.rules.maxFan; i++) list.push(i);
    return list;
  }, [winType, game.rules.minFan, game.rules.maxFan]);

  useEffect(() => {
    if (winType === 'false_win') {
      setFan(game.rules.maxFan);
    } else if (fan < game.rules.minFan) {
      setFan(game.rules.minFan);
    }
  }, [winType, game.rules.minFan, game.rules.maxFan]);

  const needsWinner =
    winType === 'discard' || winType === 'self_draw' || winType === 'bao_self_draw';
  const needsLoser =
    winType === 'discard' || winType === 'bao_self_draw' || winType === 'false_win';

  const canSubmit =
    !isSubmitting &&
    (winType === 'draw' ||
      (winType === 'false_win' && Boolean(loserId)) ||
      (winType === 'self_draw' && Boolean(winnerId)) ||
      ((winType === 'discard' || winType === 'bao_self_draw') &&
        Boolean(winnerId) &&
        Boolean(loserId) &&
        winnerId !== loserId));

  const activePlayers = useMemo(() => getActiveMahjongPlayers(game), [game]);

  const previewDeltas = useMemo(() => {
    if (!canSubmit) return null;
    return computeMahjongHandDeltas(
      activePlayers,
      {
        winType,
        fan,
        winnerId: needsWinner ? winnerId : null,
        loserId: needsLoser ? loserId : null,
      },
      game.rules,
    );
  }, [canSubmit, activePlayers, game.rules, winType, fan, winnerId, loserId, needsWinner, needsLoser]);

  function togglePattern(id: string, patFan: number) {
    setPickedPatterns((prev) => {
      const next = { ...prev };
      if (next[id]) delete next[id];
      else next[id] = patFan;
      const sum = Object.values(next).reduce((a, b) => a + b, 0);
      setFan(Math.min(game.rules.maxFan, Math.max(game.rules.minFan, sum)));
      return next;
    });
  }

  async function handleConfirm() {
    if (!canSubmit) return;
    primeNukeAudio();
    const ok = await onSubmit({
      winType,
      fan: winType === 'draw' ? 0 : fan,
      winnerId: needsWinner ? winnerId : null,
      loserId: needsLoser ? loserId : null,
      note: note.trim() || undefined,
    });
    if (ok) onClose();
  }

  const windLabel = (idx: number) =>
    lang === 'zh' ? WIND_LABEL_ZH[WIND_ORDER[idx]] : WIND_LABEL_EN[WIND_ORDER[idx]];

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
        className="theme-panel w-full max-w-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        <div
          className="flex items-center justify-between gap-3 px-5 py-4"
          style={{
            borderBottom: '1px solid var(--border-panel)',
            background: 'var(--surface-footer)',
          }}
        >
          <h2
            className="font-display text-lg font-bold"
            style={{ color: 'var(--text-primary)' }}
          >
            {t.mj.recordHandTitle(game.hands.length + 1)}
          </h2>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="rounded-lg p-1.5 opacity-70 hover:opacity-100 cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
            aria-label={t.close}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto overscroll-contain">
          {error && <div className="theme-danger-box rounded-xl px-4 py-2 text-xs">{error}</div>}

          {/* 5 Win Type Tabs */}
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
            {WIN_TYPES.map((wt) => {
              const active = winType === wt;
              return (
                <button
                  key={wt}
                  type="button"
                  onClick={() => {
                    setWinType(wt);
                    if (wt === 'draw') {
                      setWinnerId(null);
                      setLoserId(null);
                    } else if (wt === 'self_draw') {
                      setLoserId(null);
                    } else if (wt === 'false_win') {
                      setWinnerId(null);
                    }
                  }}
                  className="rounded-xl px-2 py-2 text-xs font-bold cursor-pointer"
                  style={
                    active
                      ? { background: 'var(--cta-bg)', color: 'var(--cta-text)' }
                      : {
                          background: 'var(--surface-control)',
                          color: 'var(--text-primary)',
                          border: '1px solid var(--border-subtle)',
                        }
                  }
                >
                  {t.mj.winTypes[wt]}
                </button>
              );
            })}
          </div>

          {/* Winner Selection */}
          {needsWinner && (
            <div className="space-y-2">
              <div
                className="text-xs font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-secondary)' }}
              >
                {t.mj.winnerLabel}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {activePlayers.map((p) => {
                  const active = winnerId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setWinnerId(p.id);
                        if (loserId === p.id) setLoserId(null);
                      }}
                      className="rounded-xl px-2.5 py-2.5 text-left flex items-center gap-2 cursor-pointer"
                      style={
                        active
                          ? {
                              background: 'var(--accent-soft)',
                              border: '2px solid var(--border-accent)',
                              color: 'var(--text-primary)',
                            }
                          : {
                              background: 'var(--surface-subtle)',
                              border: '1px solid var(--border-subtle)',
                              color: 'var(--text-primary)',
                            }
                      }
                    >
                      <span
                        className="shrink-0 h-6 w-6 rounded-md text-xs font-black inline-flex items-center justify-center"
                        style={{
                          background: 'var(--surface-control)',
                          color: 'var(--accent)',
                        }}
                      >
                        {windLabel(p.seatIndex)}
                      </span>
                      <span className="text-xs font-bold truncate">{p.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Loser / Responsible Player Selection */}
          {needsLoser && (
            <div className="space-y-2">
              <div
                className="text-xs font-semibold uppercase tracking-wider"
                style={{ color: 'var(--suit-red)' }}
              >
                {winType === 'discard'
                  ? t.mj.loserDiscardLabel
                  : winType === 'bao_self_draw'
                    ? t.mj.loserBaoLabel
                    : t.mj.loserFalseWinLabel}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {activePlayers.map((p) => {
                  const disabled = needsWinner && winnerId === p.id;
                  const active = loserId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => setLoserId(p.id)}
                      className="rounded-xl px-2.5 py-2.5 text-left flex items-center gap-2 cursor-pointer disabled:opacity-30"
                      style={
                        active
                          ? {
                              background: 'var(--triple-bg)',
                              border: '2px solid var(--triple-border)',
                              color: 'var(--triple-text)',
                            }
                          : {
                              background: 'var(--surface-subtle)',
                              border: '1px solid var(--border-subtle)',
                              color: 'var(--text-primary)',
                            }
                      }
                    >
                      <span
                        className="shrink-0 h-6 w-6 rounded-md text-xs font-black inline-flex items-center justify-center"
                        style={{
                          background: 'var(--surface-control)',
                          color: 'var(--suit-red)',
                        }}
                      >
                        {windLabel(p.seatIndex)}
                      </span>
                      <span className="text-xs font-bold truncate">{p.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Fan Selection + Helper */}
          {winType !== 'draw' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div
                  className="text-xs font-semibold uppercase tracking-wider"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {t.mj.fanLabel}: <strong style={{ color: 'var(--accent)' }}>{t.mj.fanUnit(fan)}</strong>
                  {fan >= game.rules.maxFan && (
                    <span className="ml-1.5 theme-pill-triple rounded-full px-2 py-0.5 text-[10px] font-black">
                      {t.mj.limitBadge}
                    </span>
                  )}
                </div>

                {winType !== 'false_win' && (
                  <button
                    type="button"
                    onClick={() => setShowHelper((prev) => !prev)}
                    className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                  >
                    <Calculator className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                    {t.mj.fanHelperToggle}
                    {showHelper ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-5 sm:grid-cols-6 gap-1.5">
                {fanOptions.map((val) => {
                  const active = fan === val;
                  const isLimit = val === game.rules.maxFan;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setFan(val)}
                      className={`h-9 rounded-lg text-sm font-bold tabular-nums cursor-pointer ${
                        isLimit && !active ? 'theme-pill-triple' : ''
                      }`}
                      style={
                        active
                          ? { background: 'var(--cta-bg)', color: 'var(--cta-text)' }
                          : isLimit
                            ? undefined
                            : {
                                background: 'var(--surface-input)',
                                color: 'var(--text-primary)',
                                border: '1px solid var(--border-subtle)',
                              }
                      }
                    >
                      {val}
                    </button>
                  );
                })}
              </div>

              {showHelper && winType !== 'false_win' && (
                <div className="theme-subcard rounded-xl p-3 space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {HK_FAN_PATTERNS.map((pat) => {
                      const active = Boolean(pickedPatterns[pat.id]);
                      return (
                        <button
                          key={pat.id}
                          type="button"
                          onClick={() => togglePattern(pat.id, pat.fan)}
                          className="rounded-lg px-2 py-1 text-[11px] font-semibold cursor-pointer"
                          style={
                            active
                              ? {
                                  background: 'var(--accent-soft)',
                                  border: '1px solid var(--border-accent)',
                                  color: 'var(--accent)',
                                }
                              : {
                                  background: 'var(--surface-control)',
                                  border: '1px solid var(--border-subtle)',
                                  color: 'var(--text-secondary)',
                                }
                          }
                        >
                          {lang === 'zh' ? pat.zh : pat.en} +{pat.fan}
                        </button>
                      );
                    })}
                  </div>
                  {Object.keys(pickedPatterns).length > 0 && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setPickedPatterns({});
                          setFan(game.rules.minFan);
                        }}
                        className="text-[11px] underline cursor-pointer"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {t.mj.clearFanHelper}
                      </button>
                    </div>
                  )}
                </div>
              )}

              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={60}
                placeholder={t.mj.notePlaceholder}
                className="theme-input w-full rounded-xl px-3 py-2 text-xs"
              />
            </div>
          )}

          {/* Live Payout Preview */}
          {previewDeltas && (
            <div className="theme-subcard rounded-xl p-3 space-y-1.5">
              <div
                className="text-[10px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                {t.mj.previewLabel}
              </div>
              <div className="grid grid-cols-4 gap-1.5 text-center tabular-nums">
                {activePlayers.map((p) => {
                  const d = previewDeltas[p.id] ?? 0;
                  return (
                    <div key={p.id} className="space-y-0.5 min-w-0">
                      <div className="text-[10px] truncate" style={{ color: 'var(--text-muted)' }}>
                        {windLabel(p.seatIndex)} · {p.name}
                      </div>
                      <div
                        className="text-sm font-extrabold"
                        style={{
                          color:
                            d > 0
                              ? 'var(--winner-text)'
                              : d < 0
                                ? 'var(--suit-red)'
                                : 'var(--text-muted)',
                        }}
                      >
                        {d > 0 ? `+${d}` : d}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div
          className="flex items-center justify-end gap-2 px-5 py-3.5"
          style={{
            borderTop: '1px solid var(--border-panel)',
            background: 'var(--surface-footer)',
          }}
        >
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="theme-btn-secondary rounded-xl px-4 py-2 text-sm font-medium cursor-pointer"
          >
            {t.cancel}
          </button>
          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => void handleConfirm()}
            className="theme-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold cursor-pointer disabled:opacity-40"
          >
            <Check className="w-4 h-4" />
            {isSubmitting ? t.saving : t.mj.confirmHand}
          </button>
        </div>
      </div>
    </div>
  );
}
