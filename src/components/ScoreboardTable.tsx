import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronUp,
  Crown,
  HandCoins,
  Pencil,
  Plus,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { GameState, PlayerSummary, RoundEntry } from '../../shared/types.ts';
import {
  getRoundCellEffective,
  getRoundCellMultiplier,
  getRoundCellRemaining,
  isRoundCellFullySettled,
  isRoundCellPartiallySettled,
} from '../../shared/scoring.ts';
import { getSeatSuit } from '../lib/suits.ts';
import { useI18n } from '../lib/i18n.tsx';

const MAX_VISIBLE_ROWS = 10;

interface ScoreboardTableProps {
  game: GameState;
  summaries: Record<string, PlayerSummary>;
  readOnly: boolean;
  roundsLocked: boolean;
  isBusy: boolean;
  recentNuke?: { roundId: string; playerMultipliers: Record<string, 2 | 3> } | null;
  onOpenAddRound: () => void;
  onOpenPlayerSettle: (playerId: string) => void;
  onSwapPlayer: (activePlayerId: string, benchPlayerId: string) => Promise<void>;
  onUpdateRound: (roundId: string, entries: Record<string, number>) => Promise<void>;
  onDeleteRound: (roundId: string) => Promise<void>;
}

export function ScoreboardTable({
  game,
  summaries,
  readOnly,
  roundsLocked,
  isBusy,
  recentNuke,
  onOpenAddRound,
  onOpenPlayerSettle,
  onSwapPlayer,
  onUpdateRound,
  onDeleteRound,
}: ScoreboardTableProps) {
  const { t } = useI18n();
  const [swapSeatId, setSwapSeatId] = useState<string | null>(null);
  const [editingRoundId, setEditingRoundId] = useState<string | null>(null);
  const [editingRoundValues, setEditingRoundValues] = useState<Record<string, string>>({});
  const [showAllRounds, setShowAllRounds] = useState(false);

  const seenRoundIdsRef = useRef<{ gameId: string; ids: Set<string>; count: number }>({
    gameId: game.id,
    ids: new Set(game.rounds.map((r) => r.id)),
    count: game.rounds.length,
  });
  const [recentRoundIds, setRecentRoundIds] = useState<Set<string>>(() => new Set());
  const roundTimerRef = useRef<number | null>(null);

  const prevTotalsRef = useRef<{ gameId: string; totals: Record<string, number> } | null>(null);
  const [bumpedPlayerIds, setBumpedPlayerIds] = useState<Set<string>>(() => new Set());
  const bumpTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setShowAllRounds(false);
  }, [game.id]);

  useEffect(() => {
    return () => {
      if (roundTimerRef.current !== null) window.clearTimeout(roundTimerRef.current);
      if (bumpTimerRef.current !== null) window.clearTimeout(bumpTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (seenRoundIdsRef.current.gameId !== game.id) {
      seenRoundIdsRef.current = {
        gameId: game.id,
        ids: new Set(game.rounds.map((r) => r.id)),
        count: game.rounds.length,
      };
      setRecentRoundIds(new Set());
      return;
    }
    const grew = game.rounds.length > seenRoundIdsRef.current.count;
    const added: string[] = [];
    for (const r of game.rounds) {
      if (!seenRoundIdsRef.current.ids.has(r.id)) {
        if (grew) added.push(r.id);
        seenRoundIdsRef.current.ids.add(r.id);
      }
    }
    seenRoundIdsRef.current.count = game.rounds.length;
    if (added.length > 0) {
      setRecentRoundIds((prev) => {
        const next = new Set(prev);
        for (const id of added) next.add(id);
        return next;
      });
      if (roundTimerRef.current !== null) window.clearTimeout(roundTimerRef.current);
      roundTimerRef.current = window.setTimeout(() => {
        setRecentRoundIds(new Set());
        roundTimerRef.current = null;
      }, 1000);
    }
  }, [game.id, game.rounds]);

  useEffect(() => {
    const nextTotals: Record<string, number> = {};
    for (const p of game.players) {
      nextTotals[p.id] = summaries[p.id]?.unpaidTotal ?? 0;
    }
    if (!prevTotalsRef.current || prevTotalsRef.current.gameId !== game.id) {
      prevTotalsRef.current = { gameId: game.id, totals: nextTotals };
      setBumpedPlayerIds(new Set());
      return;
    }
    const changed: string[] = [];
    for (const [id, val] of Object.entries(nextTotals)) {
      if (prevTotalsRef.current.totals[id] !== undefined && prevTotalsRef.current.totals[id] !== val) {
        changed.push(id);
      }
    }
    prevTotalsRef.current = { gameId: game.id, totals: nextTotals };
    if (changed.length > 0) {
      setBumpedPlayerIds(new Set(changed));
      if (bumpTimerRef.current !== null) window.clearTimeout(bumpTimerRef.current);
      bumpTimerRef.current = window.setTimeout(() => {
        setBumpedPlayerIds(new Set());
        bumpTimerRef.current = null;
      }, 380);
    }
  }, [game.id, game.players, summaries]);

  const hasOverflowRounds = game.rounds.length > MAX_VISIBLE_ROWS;
  const hiddenCount = hasOverflowRounds && !showAllRounds ? game.rounds.length - MAX_VISIBLE_ROWS : 0;
  const visibleRounds =
    hasOverflowRounds && !showAllRounds ? game.rounds.slice(-MAX_VISIBLE_ROWS) : game.rounds;

  const activePlayers = game.activePlayerIds
    .map((id) => game.players.find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  const benchPlayers = game.players.filter((p) => !game.activePlayerIds.includes(p.id));

  const lowestUnpaid =
    game.rounds.length > 0
      ? Math.min(...activePlayers.map((p) => summaries[p.id]?.unpaidTotal ?? 0))
      : null;

  function startEditRound(round: RoundEntry) {
    const initial: Record<string, string> = {};
    for (const [playerId, cell] of Object.entries(round.entries)) {
      initial[playerId] = String(cell.cards);
    }
    setEditingRoundId(round.id);
    setEditingRoundValues(initial);
  }

  async function saveEditRound(round: RoundEntry) {
    const payload: Record<string, number> = {};
    for (const playerId of Object.keys(round.entries)) {
      const parsed = Number(editingRoundValues[playerId]);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 13) {
        return;
      }
      payload[playerId] = parsed;
    }
    await onUpdateRound(round.id, payload);
    setEditingRoundId(null);
  }

  const canEditScores = !readOnly;
  const canEditRounds = !readOnly && !roundsLocked;

  return (
    <div className="theme-panel overflow-hidden">
      <div className="overflow-x-hidden sm:overflow-x-auto">
        <table className="w-full table-fixed sm:table-auto border-collapse">
          <thead>
            <tr
              style={{
                background: 'var(--surface-footer)',
                borderBottom: '1px solid var(--border-panel)',
              }}
            >
              <th
                className="w-7 sm:w-12 px-0.5 sm:px-2 py-2 sm:py-3 text-center text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                #
              </th>
              {activePlayers.map((player, seatIdx) => {
                const suit = getSeatSuit(seatIdx);
                const summary = summaries[player.id];
                const isLeader =
                  lowestUnpaid !== null &&
                  summary?.roundsPlayed > 0 &&
                  summary?.unpaidTotal === lowestUnpaid;
                const isSwapOpen = swapSeatId === player.id;

                return (
                  <th
                    key={player.id}
                    className="px-0.5 sm:px-3 py-2 sm:py-3 text-center align-top relative"
                  >
                    <div className="flex flex-col items-center gap-0.5 sm:gap-1 min-w-0">
                      {canEditScores ? (
                        <button
                          type="button"
                          onClick={() => onOpenPlayerSettle(player.id)}
                          className="group inline-flex items-center justify-center gap-0.5 sm:gap-1.5 rounded-lg px-0.5 sm:px-2 py-0.5 max-w-full sm:max-w-[160px] transition-colors cursor-pointer hover:opacity-100"
                          style={{ background: 'transparent' }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.background = 'var(--accent-soft)';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.background = 'transparent';
                          }}
                          title={t.playerNameTooltip(player.name)}
                        >
                          <span
                            className={`text-xs sm:text-sm leading-none shrink-0 ${
                              suit.isRed ? 'suit-red' : 'suit-dark'
                            }`}
                          >
                            {suit.symbol}
                          </span>
                          <span
                            className="text-xs sm:text-sm font-bold truncate"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {player.name}
                          </span>
                          <HandCoins
                            className="hidden sm:inline-block w-3 h-3 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
                            style={{ color: 'var(--accent)' }}
                          />
                        </button>
                      ) : (
                        <div className="inline-flex items-center justify-center gap-0.5 sm:gap-1.5 px-0.5 sm:px-2 py-0.5 max-w-full sm:max-w-[160px]">
                          <span
                            className={`text-xs sm:text-sm leading-none shrink-0 ${
                              suit.isRed ? 'suit-red' : 'suit-dark'
                            }`}
                          >
                            {suit.symbol}
                          </span>
                          <span
                            className="text-xs sm:text-sm font-bold truncate"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {player.name}
                          </span>
                        </div>
                      )}

                      <div
                        className="flex flex-wrap items-center justify-center gap-0.5 sm:gap-1.5 text-[9px] sm:text-[10px] font-medium"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <span>{t.seatLabel(seatIdx + 1)}</span>
                        {isLeader && (
                          <span
                            className="rounded-full px-1 sm:px-1.5 py-0.2 font-semibold"
                            style={{
                              background: 'var(--accent-soft)',
                              color: 'var(--accent)',
                              border: '1px solid var(--border-accent)',
                            }}
                          >
                            {t.lead}
                          </span>
                        )}
                        {canEditRounds && benchPlayers.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSwapSeatId(isSwapOpen ? null : player.id)}
                            className="theme-btn-secondary inline-flex items-center gap-0.5 rounded px-1 py-0.2 cursor-pointer"
                            title={t.swapTooltip(player.name)}
                          >
                            <ArrowLeftRight className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {isSwapOpen && benchPlayers.length > 0 && (
                      <div
                        className={`theme-popover absolute top-full mt-1 z-30 w-40 rounded-xl p-2 text-left ${
                          seatIdx === 0
                            ? 'left-0 sm:left-1/2 sm:-translate-x-1/2'
                            : seatIdx === activePlayers.length - 1
                              ? 'right-0 sm:right-auto sm:left-1/2 sm:-translate-x-1/2'
                              : 'left-1/2 -translate-x-1/2'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <span
                            className="text-[10px] font-semibold"
                            style={{ color: 'var(--accent)' }}
                          >
                            {t.swapInTitle}
                          </span>
                          <button
                            type="button"
                            onClick={() => setSwapSeatId(null)}
                            className="cursor-pointer opacity-70 hover:opacity-100"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="space-y-1">
                          {benchPlayers.map((bench) => (
                            <button
                              key={bench.id}
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                await onSwapPlayer(player.id, bench.id);
                                setSwapSeatId(null);
                              }}
                              className="theme-btn-secondary w-full rounded-lg px-2 py-1 text-left text-xs truncate cursor-pointer"
                            >
                              {bench.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </th>
                );
              })}
              {canEditRounds && (
                <th
                  className="w-11 sm:w-20 px-0.5 sm:px-2 py-2 sm:py-3 text-center text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <span className="hidden sm:inline">{t.actions}</span>
                  <span className="sm:hidden" aria-hidden="true">···</span>
                </th>
              )}
            </tr>
          </thead>

          <tbody>
            {hasOverflowRounds && (
              <tr style={{ borderTop: '1px solid var(--border-subtle)' }}>
                <td colSpan={canEditRounds ? 6 : 5} className="px-3 py-1.5 text-center">
                  <button
                    type="button"
                    onClick={() => setShowAllRounds((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer"
                    style={{
                      background: 'var(--accent-soft)',
                      color: 'var(--accent)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    {showAllRounds ? (
                      <>
                        <ChevronUp className="w-3.5 h-3.5" />
                        {t.showLatestRounds(MAX_VISIBLE_ROWS)}
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-3.5 h-3.5" />
                        {t.showEarlierRounds(hiddenCount, hiddenCount)}
                      </>
                    )}
                  </button>
                </td>
              </tr>
            )}

            {game.rounds.length === 0 ? (
              <tr>
                <td
                  colSpan={canEditRounds ? 6 : 5}
                  className="pt-8 pb-4 px-4 text-center text-sm"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <div className="flex items-center justify-center gap-2 text-base mb-1.5 opacity-60">
                    <span className="suit-dark">♠</span>
                    <span className="suit-red">♥</span>
                    <span className="suit-dark">♣</span>
                    <span className="suit-red">♦</span>
                  </div>
                  {t.noRoundsYet}
                </td>
              </tr>
            ) : (
              visibleRounds.map((round) => {
                const isEditingRow = editingRoundId === round.id;
                const isNewRow = recentRoundIds.has(round.id);

                return (
                  <tr
                    key={round.id}
                    className={`transition-colors ${isNewRow ? 'row-enter-new' : ''}`}
                    style={{ borderTop: '1px solid var(--border-subtle)' }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'var(--surface-hover)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent';
                    }}
                  >
                    <td
                      className="px-0.5 sm:px-2 py-2 sm:py-3 text-center text-[11px] sm:text-xs font-semibold tabular-nums"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {round.roundNumber}
                    </td>

                    {activePlayers.map((player) => {
                      const cell = round.entries[player.id];
                      if (!cell) {
                        return (
                          <td
                            key={player.id}
                            className="px-0.5 sm:px-2 py-2 sm:py-3 text-center text-xs sm:text-sm"
                            style={{ color: 'var(--text-muted)', opacity: 0.5 }}
                          >
                            —
                          </td>
                        );
                      }

                      if (isEditingRow) {
                        return (
                          <td key={player.id} className="px-0.5 sm:px-2 py-1.5 sm:py-2 text-center">
                            <input
                              type="number"
                              min={0}
                              max={13}
                              value={editingRoundValues[player.id] ?? ''}
                              onChange={(e) =>
                                setEditingRoundValues((prev) => ({
                                  ...prev,
                                  [player.id]: e.target.value,
                                }))
                              }
                              className="theme-input w-full max-w-[46px] sm:w-16 sm:max-w-none rounded-lg px-0.5 sm:px-2 py-1 text-center text-base sm:text-sm font-bold tabular-nums"
                            />
                          </td>
                        );
                      }

                      const mult = getRoundCellMultiplier(round, player.id, game.rules);
                      const effective = getRoundCellEffective(round, player.id, game.rules);
                      const remaining = getRoundCellRemaining(round, player.id, game.rules);
                      const fullySettled = isRoundCellFullySettled(round, player.id, game.rules);
                      const partiallySettled = isRoundCellPartiallySettled(round, player.id, game.rules);
                      const isSafeZero = cell.cards > 0 && effective === 0;
                      const drawnCardLabel = round.tieBreakDraw?.[player.id];
                      const nukeHit =
                        recentNuke?.roundId === round.id
                          ? recentNuke.playerMultipliers[player.id]
                          : undefined;

                      return (
                        <td key={player.id} className="px-0.5 sm:px-2 py-2 sm:py-2.5 text-center tabular-nums">
                          {cell.cards === 0 ? (
                            <span
                              className="inline-flex items-center justify-center gap-0.5 sm:gap-1 text-sm sm:text-base font-bold tabular-nums"
                              style={{ color: 'var(--winner-text)' }}
                            >
                              <Crown
                                className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0"
                                style={{ color: 'var(--winner-icon)' }}
                              />
                              <span>0</span>
                            </span>
                          ) : isSafeZero ? (
                            <div className="inline-flex flex-col items-center justify-center px-0.5 sm:px-1.5 py-0.5 opacity-65">
                              <span
                                className="text-sm sm:text-base font-semibold leading-tight"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                0
                              </span>
                              <span
                                className="text-[8px] sm:text-[9px] leading-tight mt-0.5"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {drawnCardLabel
                                  ? `${cell.cards}·${drawnCardLabel}`
                                  : `${cell.cards}·${t.safeCellTag}`}
                              </span>
                            </div>
                          ) : (
                            <div
                              className={`inline-flex flex-col items-center justify-center sm:min-w-[56px] px-0.5 sm:px-1.5 py-0.5 ${
                                nukeHit === 3
                                  ? 'nuke-cell-hit-3x'
                                  : nukeHit === 2
                                    ? 'nuke-cell-hit-2x'
                                    : ''
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-center gap-0.5 sm:gap-1">
                                <span
                                  className={`text-sm sm:text-base font-bold leading-tight ${
                                    fullySettled || partiallySettled ? 'line-through opacity-45' : ''
                                  }`}
                                  style={{ color: 'var(--text-primary)' }}
                                >
                                  {effective}
                                </span>
                                {partiallySettled && (
                                  <span
                                    className="text-xs sm:text-sm font-bold"
                                    style={{ color: 'var(--accent)' }}
                                  >
                                    →{remaining}
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center justify-center gap-0.5 sm:gap-1 mt-0.5">
                                {mult > 1 && (
                                  <span
                                    className={`${
                                      mult === 3 ? 'theme-pill-triple' : 'theme-pill-double'
                                    } rounded-full px-1 sm:px-1.5 text-[8px] sm:text-[9px] font-bold leading-tight`}
                                  >
                                    {cell.cards}×{mult}
                                  </span>
                                )}
                                {drawnCardLabel && (
                                  <span
                                    className="rounded-full px-1 text-[8px] sm:text-[9px] font-bold leading-tight"
                                    style={{
                                      background: 'var(--surface-control)',
                                      color:
                                        drawnCardLabel.includes('♥') || drawnCardLabel.includes('♦')
                                          ? 'var(--suit-red)'
                                          : 'var(--text-primary)',
                                      border: '1px solid var(--border-subtle)',
                                    }}
                                  >
                                    {drawnCardLabel}
                                  </span>
                                )}
                                {fullySettled && (
                                  <span
                                    className="text-[8px] sm:text-[9px] font-semibold"
                                    style={{ color: 'var(--accent)' }}
                                  >
                                    {t.settledShort(effective).split(' ')[0]}
                                  </span>
                                )}
                              </div>
                            </div>
                          )}
                        </td>
                      );
                    })}

                    {canEditRounds && (
                      <td className="px-0.5 sm:px-2 py-1.5 sm:py-2.5 text-center">
                        {isEditingRow ? (
                          <div className="inline-flex items-center justify-center gap-0.5 sm:gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void saveEditRound(round)}
                              className="theme-btn-primary rounded-lg p-1 sm:p-1.5 cursor-pointer"
                              title={t.saveRound}
                            >
                              <Check className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingRoundId(null)}
                              className="theme-btn-secondary rounded-lg p-1 sm:p-1.5 cursor-pointer"
                              title={t.cancelEdit}
                            >
                              <X className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center justify-center gap-0.5 sm:gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => startEditRound(round)}
                              className="rounded-lg p-1 sm:p-1.5 opacity-55 hover:opacity-100 disabled:opacity-25 cursor-pointer"
                              style={{ color: 'var(--text-secondary)' }}
                              title={t.editRound}
                              aria-label={`${t.editRound} ${round.roundNumber}`}
                            >
                              <Pencil className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void onDeleteRound(round.id)}
                              className="rounded-lg p-1 sm:p-1.5 opacity-55 hover:opacity-100 disabled:opacity-25 cursor-pointer"
                              style={{ color: 'var(--danger-text)' }}
                              title={t.deleteRound}
                              aria-label={`${t.deleteRound} ${round.roundNumber}`}
                            >
                              <Trash2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })
            )}

            {/* Interactive Add Round row below the last round */}
            {canEditRounds && (
              <tr style={{ borderTop: '1px solid var(--border-subtle)' }}>
                <td colSpan={6} className="p-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={onOpenAddRound}
                    className="w-full flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs sm:text-sm font-bold transition-colors cursor-pointer disabled:opacity-40"
                    style={{
                      background: 'var(--accent-soft)',
                      color: 'var(--accent)',
                      border: '1px dashed var(--border-accent)',
                    }}
                  >
                    <Plus className="w-4 h-4" />
                    {t.addRoundRow(game.rounds.length + 1)}
                  </button>
                </td>
              </tr>
            )}
          </tbody>

          <tfoot
            style={{
              background: 'var(--surface-footer)',
              borderTop: '2px solid var(--border-accent)',
            }}
          >
            <tr>
              <td
                className="px-0.5 sm:px-2 py-2.5 sm:py-3 text-center font-display text-[10px] sm:text-[11px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--accent)' }}
              >
                {t.total}
              </td>
              {activePlayers.map((player) => {
                const summary = summaries[player.id];
                const isLeader =
                  lowestUnpaid !== null &&
                  summary?.roundsPlayed > 0 &&
                  summary?.unpaidTotal === lowestUnpaid;

                return (
                  <td key={player.id} className="px-0.5 sm:px-2 py-2.5 sm:py-3 text-center tabular-nums">
                    <div
                      className={`text-lg sm:text-2xl font-extrabold leading-none ${
                        bumpedPlayerIds.has(player.id) ? 'score-bump' : ''
                      }`}
                      style={{ color: isLeader ? 'var(--accent)' : 'var(--text-primary)' }}
                    >
                      {summary?.unpaidTotal ?? 0}
                    </div>
                    <div
                      className="text-[10px] sm:text-[11px] mt-1 sm:mt-1.5 flex flex-wrap items-center justify-center gap-x-1 sm:gap-x-2 gap-y-0.5"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <span
                        className="inline-flex items-center gap-0.5"
                        style={{ color: 'var(--winner-icon)' }}
                      >
                        <Trophy className="w-3 h-3" />
                        {summary?.wins ?? 0}
                      </span>
                      {(summary?.settledTotal ?? 0) > 0 && (
                        <span style={{ color: 'var(--accent)' }}>
                          {t.settledShort(summary.settledTotal)}
                        </span>
                      )}
                    </div>
                  </td>
                );
              })}
              {canEditRounds && <td />}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
