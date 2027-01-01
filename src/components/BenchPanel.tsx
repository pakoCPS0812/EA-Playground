import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Crown,
  HandCoins,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Trophy,
  UserPlus,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { GameState, PlayerSummary } from '../../shared/types.ts';
import {
  getRoundCellEffective,
  getRoundCellMultiplier,
  getRoundCellRemaining,
  isRoundCellFullySettled,
  isRoundCellPartiallySettled,
} from '../../shared/scoring.ts';
import { getSeatSuit } from '../lib/suits.ts';
import { useI18n } from '../lib/i18n.tsx';

interface BenchPanelProps {
  game: GameState;
  summaries: Record<string, PlayerSummary>;
  readOnly: boolean;
  roundsLocked: boolean;
  minimized: boolean;
  isBusy: boolean;
  onToggleMinimize: () => void;
  onOpenPlayerSettle: (playerId: string) => void;
  onSwapPlayer: (activePlayerId: string, benchPlayerId: string) => Promise<void>;
  onAddPlayer: (name: string) => Promise<void>;
  onToggleCellSettle: (roundId: string, playerId: string, settled: boolean) => Promise<void>;
  onSettleAllPlayer: (playerId: string) => Promise<void>;
}

export function BenchPanel({
  game,
  summaries,
  readOnly,
  roundsLocked,
  minimized,
  isBusy,
  onToggleMinimize,
  onOpenPlayerSettle,
  onSwapPlayer,
  onAddPlayer,
  onToggleCellSettle,
  onSettleAllPlayer,
}: BenchPanelProps) {
  const { t } = useI18n();
  const canEditScores = !readOnly;
  const canEditRoster = !readOnly && !roundsLocked;
  const [newPlayerName, setNewPlayerName] = useState('');
  const [swapPickerFor, setSwapPickerFor] = useState<string | null>(null);
  const [expandedHistoryFor, setExpandedHistoryFor] = useState<string | null>(null);

  const benchPlayers = game.players.filter((p) => !game.activePlayerIds.includes(p.id));
  const activePlayers = game.activePlayerIds
    .map((id) => game.players.find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  const seenBenchRef = useRef<{ gameId: string; ids: Set<string> }>({
    gameId: game.id,
    ids: new Set(benchPlayers.map((p) => p.id)),
  });
  const [recentBenchIds, setRecentBenchIds] = useState<Set<string>>(() => new Set());
  const benchTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (benchTimerRef.current !== null) window.clearTimeout(benchTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const currentIds = game.players
      .filter((p) => !game.activePlayerIds.includes(p.id))
      .map((p) => p.id);
    if (seenBenchRef.current.gameId !== game.id) {
      seenBenchRef.current = { gameId: game.id, ids: new Set(currentIds) };
      setRecentBenchIds(new Set());
      return;
    }
    const added: string[] = [];
    for (const id of currentIds) {
      if (!seenBenchRef.current.ids.has(id)) {
        added.push(id);
        seenBenchRef.current.ids.add(id);
      }
    }
    if (added.length > 0) {
      setRecentBenchIds((prev) => {
        const next = new Set(prev);
        for (const id of added) next.add(id);
        return next;
      });
      if (benchTimerRef.current !== null) window.clearTimeout(benchTimerRef.current);
      benchTimerRef.current = window.setTimeout(() => {
        setRecentBenchIds(new Set());
        benchTimerRef.current = null;
      }, 450);
    }
  }, [game.id, game.players, game.activePlayerIds]);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    const trimmed = newPlayerName.trim();
    if (!trimmed) return;
    await onAddPlayer(trimmed);
    setNewPlayerName('');
  }

  // Minimized compact button on the right end
  if (minimized) {
    return (
      <aside className="panel-expand justify-self-end lg:sticky lg:top-20">
        <button
          type="button"
          onClick={onToggleMinimize}
          className="theme-panel px-2.5 py-2.5 lg:py-3 flex lg:flex-col items-center gap-1.5 cursor-pointer transition-colors hover:opacity-90"
          title={t.expandBench}
          aria-label={t.expandBench}
        >
          <PanelRightOpen className="w-4 h-4" style={{ color: 'var(--accent)' }} />
          <UserPlus className="w-4 h-4" style={{ color: 'var(--text-secondary)' }} />
          <span
            className="rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums leading-none"
            style={{
              background: 'var(--accent-soft)',
              color: 'var(--accent)',
              border: '1px solid var(--border-panel)',
            }}
          >
            {benchPlayers.length}
          </span>
        </button>
      </aside>
    );
  }

  return (
    <aside className="theme-panel panel-expand p-4 flex flex-col gap-4 h-fit">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2
            className="font-display text-sm font-bold flex items-center gap-1.5"
            style={{ color: 'var(--text-primary)' }}
          >
            <UserPlus className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
            <span className="truncate">{t.benchTitle}</span>
          </h2>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {t.benchSubtitle}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className="rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums"
            style={{
              background: 'var(--accent-soft)',
              color: 'var(--accent)',
              border: '1px solid var(--border-panel)',
            }}
          >
            {benchPlayers.length}
          </span>
          <button
            type="button"
            onClick={onToggleMinimize}
            className="theme-btn-secondary rounded-lg p-1 cursor-pointer"
            title={t.minimizeBench}
            aria-label={t.minimizeBench}
          >
            <PanelRightClose className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {benchPlayers.length === 0 ? (
        <div
          className="rounded-xl px-3 py-4 text-center text-xs"
          style={{
            border: '1px dashed var(--border-panel)',
            background: 'var(--surface-subtle)',
            color: 'var(--text-muted)',
          }}
        >
          {t.benchEmpty}
        </div>
      ) : (
        <div className="space-y-3">
          {benchPlayers.map((player) => {
            const summary = summaries[player.id];
            const isSwapOpen = swapPickerFor === player.id;
            const isExpanded = expandedHistoryFor === player.id;
            const playerRounds = game.rounds.filter((r) => Boolean(r.entries[player.id]));

            return (
              <div
                key={player.id}
                className={`theme-subcard rounded-xl p-3 space-y-2.5 ${
                  recentBenchIds.has(player.id) ? 'card-enter' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    {canEditScores ? (
                      <button
                        type="button"
                        onClick={() => onOpenPlayerSettle(player.id)}
                        className="group inline-flex items-center gap-1 text-sm font-semibold truncate max-w-full text-left cursor-pointer"
                        style={{ color: 'var(--text-primary)' }}
                        title={t.playerNameTooltip(player.name)}
                      >
                        <span className="truncate">{player.name}</span>
                        <HandCoins
                          className="w-3 h-3 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
                          style={{ color: 'var(--accent)' }}
                        />
                      </button>
                    ) : (
                      <div
                        className="text-sm font-semibold truncate max-w-full"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {player.name}
                      </div>
                    )}
                    <div
                      className="flex items-center gap-2 text-[11px] mt-0.5 tabular-nums"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <span>{t.roundsPlayed(summary?.roundsPlayed ?? 0)}</span>
                      <span>·</span>
                      <span
                        className="inline-flex items-center gap-0.5"
                        style={{ color: 'var(--winner-icon)' }}
                      >
                        <Trophy className="w-3 h-3" />
                        {summary?.wins ?? 0}
                      </span>
                    </div>
                  </div>

                  <div className="text-right shrink-0 flex flex-col items-end">
                    <div
                      className="text-2xl font-extrabold leading-none tabular-nums"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {summary?.unpaidTotal ?? 0}
                    </div>
                    <div
                      className="text-[10px] mt-1 tabular-nums"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {t.settledShort(summary?.settledTotal ?? 0)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {canEditRoster && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setSwapPickerFor(isSwapOpen ? null : player.id)}
                      className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer disabled:opacity-40"
                    >
                      <ArrowLeftRight className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                      {t.swapIn}
                    </button>
                  )}

                  {canEditScores && (summary?.unpaidTotal ?? 0) > 0 && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void onSettleAllPlayer(player.id)}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold cursor-pointer disabled:opacity-40"
                      style={{
                        background: 'var(--accent-soft)',
                        color: 'var(--accent)',
                        border: '1px solid var(--border-accent)',
                      }}
                      title={t.settleAllTooltip}
                    >
                      <HandCoins className="w-3 h-3" />
                      {t.settleAllShort}
                    </button>
                  )}

                  {playerRounds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setExpandedHistoryFor(isExpanded ? null : player.id)}
                      className="ml-auto inline-flex items-center gap-0.5 rounded-lg px-1.5 py-1 text-[11px] opacity-75 hover:opacity-100 cursor-pointer"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {t.history}
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  )}
                </div>

                {isSwapOpen && (
                  <div className="theme-popover panel-expand rounded-lg p-2 space-y-1.5">
                    <div
                      className="text-[11px] font-medium"
                      style={{ color: 'var(--accent)' }}
                    >
                      {t.replaceSeatPrompt}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {activePlayers.map((active, seatIdx) => {
                        const suit = getSeatSuit(seatIdx);
                        return (
                          <button
                            key={active.id}
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              await onSwapPlayer(active.id, player.id);
                              setSwapPickerFor(null);
                            }}
                            className="theme-btn-secondary rounded-md px-2 py-1 text-xs truncate cursor-pointer flex items-center justify-center gap-1"
                          >
                            <span className={suit.isRed ? 'suit-red' : 'suit-dark'}>
                              {suit.symbol}
                            </span>
                            <span className="truncate">{active.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {isExpanded && playerRounds.length > 0 && (
                  <div
                    className="panel-expand rounded-lg p-2 space-y-1 max-h-48 overflow-y-auto"
                    style={{
                      background: 'var(--surface-input)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    {playerRounds.map((round) => {
                      const cell = round.entries[player.id];
                      const effective = getRoundCellEffective(round, player.id, game.rules);
                      const remaining = getRoundCellRemaining(round, player.id, game.rules);
                      const mult = getRoundCellMultiplier(round, player.id, game.rules);
                      const settled = isRoundCellFullySettled(round, player.id, game.rules);
                      const partial = isRoundCellPartiallySettled(round, player.id, game.rules);
                      const isSafeZero = cell.cards > 0 && effective === 0;

                      return (
                        <div
                          key={round.id}
                          className="flex items-center justify-between text-xs py-1 px-1.5 rounded tabular-nums"
                        >
                          <span style={{ color: 'var(--text-muted)' }}>R{round.roundNumber}</span>
                          <div className="flex items-center gap-2">
                            {cell.cards === 0 ? (
                              <span
                                className="inline-flex items-center gap-1 font-semibold"
                                style={{ color: 'var(--winner-text)' }}
                              >
                                <Crown
                                  className="w-3.5 h-3.5 shrink-0"
                                  style={{ color: 'var(--winner-icon)' }}
                                />
                                <span>0</span>
                              </span>
                            ) : isSafeZero ? (
                              <span style={{ color: 'var(--text-muted)' }}>
                                0 ({cell.cards} · {t.safeCellTag})
                              </span>
                            ) : (
                              <>
                                <span
                                  className={settled ? 'line-through opacity-45' : 'font-semibold'}
                                  style={{ color: 'var(--text-primary)' }}
                                >
                                  {effective}
                                  {mult > 1 && (
                                    <span
                                      className="text-[10px] ml-0.5"
                                      style={{ color: 'var(--accent)' }}
                                    >
                                      ({mult}×)
                                    </span>
                                  )}
                                </span>
                                {partial && (
                                  <span className="text-[10px]" style={{ color: 'var(--accent)' }}>
                                    → {remaining}
                                  </span>
                                )}
                                {canEditScores && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void onToggleCellSettle(round.id, player.id, !settled)}
                                    className="theme-btn-secondary text-[10px] rounded px-1.5 py-0.5 cursor-pointer"
                                  >
                                    {settled ? t.undoAction : t.settleAction}
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {canEditRoster && (
        <form
          onSubmit={handleAdd}
          className="pt-2 flex items-center gap-2"
          style={{ borderTop: '1px solid var(--border-subtle)' }}
        >
          <input
            type="text"
            value={newPlayerName}
            onChange={(e) => setNewPlayerName(e.target.value)}
            maxLength={24}
            placeholder={t.addPlayerPlaceholder}
            disabled={isBusy || game.players.length >= 12}
            className="theme-input flex-1 min-w-0 rounded-lg px-2.5 py-1.5 text-xs"
          />
          <button
            type="submit"
            disabled={isBusy || !newPlayerName.trim() || game.players.length >= 12}
            className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold disabled:opacity-40 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
            {t.addBtn}
          </button>
        </form>
      )}
    </aside>
  );
}
