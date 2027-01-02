import { useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Lock,
  RotateCcw,
  ShieldCheck,
  Shuffle,
  Users,
} from 'lucide-react';
import type {
  DrawSessionState,
  EligibleTargetsResult,
  PaletteId,
  WheelEntry,
} from '../../../shared/spinwheel/wheel';
import { getCurrentDrawer, isDrawComplete } from '../lib/drawSession';
import { getSliceColor } from '../lib/palettes';

interface DrawPoolPanelProps {
  session: DrawSessionState;
  eligibleResult: EligibleTargetsResult;
  paletteId: PaletteId;
  colorById: Record<string, string>;
  isSpinning: boolean;
  onShuffleTurnOrder: () => void;
  onResetSession: () => void;
  onGoToEntries: () => void;
}

export function DrawPoolPanel({
  session,
  eligibleResult,
  paletteId,
  colorById,
  isSpinning,
  onShuffleTurnOrder,
  onResetSession,
  onGoToEntries,
}: DrawPoolPanelProps) {
  const [hideMatches, setHideMatches] = useState(false);
  const [copiedAll, setCopiedAll] = useState(false);

  const currentDrawer = getCurrentDrawer(session);
  const complete = isDrawComplete(session);
  const remainingSet = new Set(session.remainingPoolIds);
  const hasStarted = session.pairings.length > 0;

  function resolveColor(entry: WheelEntry, fallbackIdx: number): string {
    return colorById[entry.id] ?? getSliceColor(entry, fallbackIdx, paletteId);
  }

  async function handleCopyPairings() {
    if (session.pairings.length === 0) return;
    const text = session.pairings
      .map((p) => `${p.turnNumber}. ${p.drawer.label} -> ${p.drawn.label}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedAll(true);
    window.setTimeout(() => setCopiedAll(false), 2000);
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Rule Summary + Session Controls */}
      <div className="glass-subtle rounded-2xl p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              <span>No Self-Draw Pool Rules</span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
              Each participant draws in turn. Their own name is excluded from the
              wheel, drawn names are pulled from the pool, and deadlock protection
              prevents the last person from drawing themselves.
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isSpinning || hasStarted}
            onClick={onShuffleTurnOrder}
            className="glass-subtle inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--glass-border-strong)] disabled:opacity-45"
            title={
              hasStarted
                ? 'Reset the draw to reshuffle turn order'
                : 'Shuffle participant turn order with CSPRNG'
            }
          >
            <Shuffle className="h-3.5 w-3.5 text-indigo-400" />
            <span>Shuffle Order</span>
          </button>

          <button
            type="button"
            disabled={isSpinning}
            onClick={onResetSession}
            className="glass-subtle inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] disabled:opacity-45"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Draw</span>
          </button>

          {!hasStarted && (
            <button
              type="button"
              onClick={onGoToEntries}
              className="ml-auto text-[11px] font-medium text-cyan-400 hover:underline"
            >
              Edit pool →
            </button>
          )}
        </div>
      </div>

      {/* Turn Queue */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
            <Users className="h-3.5 w-3.5 text-indigo-400" />
            <span>Turn Queue</span>
          </div>
          <span className="tabular-metrics text-xs text-[var(--text-muted)]">
            {session.pairings.length} / {session.turnOrder.length} done
          </span>
        </div>

        <div className="custom-scrollbar max-h-44 space-y-1.5 overflow-y-auto pr-1">
          {session.turnOrder.map((participant, idx) => {
            const done = idx < session.currentTurnIndex;
            const isCurrent = !complete && idx === session.currentTurnIndex;
            const color = resolveColor(participant, idx);

            return (
              <div
                key={participant.id}
                className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs transition ${
                  isCurrent
                    ? 'border border-cyan-400/55 bg-cyan-500/12 shadow-sm'
                    : 'glass-subtle'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="tabular-metrics w-5 text-[11px] text-[var(--text-muted)]">
                    #{idx + 1}
                  </span>
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: color }}
                  />
                  <span
                    className={`truncate font-medium ${
                      done
                        ? 'text-[var(--text-muted)] line-through'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {participant.label}
                  </span>
                </div>

                {done ? (
                  <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Drawn</span>
                  </span>
                ) : isCurrent ? (
                  <span className="shrink-0 rounded-full bg-cyan-500/20 px-2 py-0.5 text-[10px] font-bold tracking-wide text-cyan-300 uppercase">
                    Up Next
                  </span>
                ) : (
                  <span className="shrink-0 text-[10px] text-[var(--text-muted)]">
                    Waiting
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Remaining Pool Status */}
      <div className="border-t border-[var(--glass-border)] pt-4">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
            Pool Status
          </span>
          <span className="tabular-metrics text-xs text-[var(--text-muted)]">
            {session.remainingPoolIds.length} remaining
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {session.turnOrder.map((participant, idx) => {
            const inPool = remainingSet.has(participant.id);
            const isSelfExcluded =
              !complete &&
              inPool &&
              currentDrawer?.id === participant.id;
            const isLockedTarget =
              eligibleResult.deadlockGuarded &&
              eligibleResult.eligible[0]?.id === participant.id;
            const color = resolveColor(participant, idx);

            return (
              <span
                key={participant.id}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs transition ${
                  !inPool
                    ? 'border border-dashed border-[var(--glass-border)] text-[var(--text-muted)] line-through opacity-55'
                    : isSelfExcluded
                      ? 'border border-amber-400/40 bg-amber-500/10 text-amber-300'
                      : isLockedTarget
                        ? 'border border-cyan-400/60 bg-cyan-500/15 font-semibold text-cyan-300'
                        : 'glass-subtle text-[var(--text-primary)]'
                }`}
                title={
                  !inPool
                    ? 'Pulled out of the pool'
                    : isSelfExcluded
                      ? 'Excluded during their own turn'
                      : isLockedTarget
                        ? 'Deadlock-guarded target for this turn'
                        : 'Available in pool'
                }
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: color, opacity: inPool ? 1 : 0.4 }}
                />
                <span className="max-w-[120px] truncate">{participant.label}</span>
                {isSelfExcluded && (
                  <span className="text-[10px] opacity-80">(self)</span>
                )}
                {isLockedTarget && <Lock className="h-3 w-3" />}
              </span>
            );
          })}
        </div>
      </div>

      {/* Draw Results / Pairings Log */}
      <div className="border-t border-[var(--glass-border)] pt-4">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <span className="text-xs font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
            Drawn Pairings ({session.pairings.length})
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setHideMatches((h) => !h)}
              className="glass-subtle inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
              title={hideMatches ? 'Reveal drawn names' : 'Hide drawn names (Secret Santa mode)'}
            >
              {hideMatches ? (
                <>
                  <Eye className="h-3 w-3" />
                  <span>Reveal</span>
                </>
              ) : (
                <>
                  <EyeOff className="h-3 w-3" />
                  <span>Hide</span>
                </>
              )}
            </button>

            {session.pairings.length > 0 && (
              <button
                type="button"
                onClick={handleCopyPairings}
                className="glass-subtle inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
              >
                {copiedAll ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" />
                    <span className="text-emerald-400">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {session.pairings.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--glass-border)] px-3 py-3 text-center text-xs text-[var(--text-muted)]">
            Spin the wheel for <strong>{currentDrawer?.label ?? 'Participant 1'}</strong> to
            record the first draw.
          </p>
        ) : (
          <div className="custom-scrollbar max-h-48 space-y-1.5 overflow-y-auto pr-1">
            {session.pairings.map((pairing) => (
              <div
                key={`${pairing.turnNumber}-${pairing.drawer.id}`}
                className="glass-subtle flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="tabular-metrics text-[10px] text-[var(--text-muted)]">
                    #{pairing.turnNumber}
                  </span>
                  <span className="truncate font-semibold text-[var(--text-primary)]">
                    {pairing.drawer.label}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: pairing.color }}
                    />
                    <span className="truncate font-semibold text-cyan-400">
                      {hideMatches ? '••••••' : pairing.drawn.label}
                    </span>
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
