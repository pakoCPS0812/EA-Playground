import { ArrowLeftRight, ArrowRight, ChevronDown, ChevronUp, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  WIND_LABEL_EN,
  WIND_LABEL_ZH,
  WIND_ORDER,
  computeMahjongStats,
  computeMinTransfers,
  getActiveMahjongPlayers,
  getBenchMahjongPlayers,
  type MahjongGameState,
  type MahjongHand,
} from '../../shared/mahjong.ts';
import { useI18n } from '../lib/i18n.tsx';
import { useStickyHeaderOffset } from '../lib/useHeaderHeight.ts';

const MAX_VISIBLE_HANDS = 10;

interface MahjongScoreboardTableProps {
  game: MahjongGameState;
  readOnly: boolean;
  handsLocked: boolean;
  isBusy: boolean;
  onOpenAddHand: () => void;
  onClickSeat: (playerId: string) => void;
  onSwapPlayer: (activePlayerId: string, benchPlayerId: string) => Promise<void>;
  onDeleteHand: (handId: string) => void;
}

export function MahjongScoreboardTable({
  game,
  readOnly,
  handsLocked,
  isBusy,
  onOpenAddHand,
  onClickSeat,
  onSwapPlayer,
  onDeleteHand,
}: MahjongScoreboardTableProps) {
  const { lang, t } = useI18n();
  const stickyTop = useStickyHeaderOffset();
  const [showAll, setShowAll] = useState(false);
  const [swapSeatId, setSwapSeatId] = useState<string | null>(null);

  useEffect(() => {
    setShowAll(false);
    setSwapSeatId(null);
  }, [game.id]);

  const activePlayers = getActiveMahjongPlayers(game);
  const benchPlayers = getBenchMahjongPlayers(game);
  const stats = computeMahjongStats(game);
  const transfers = computeMinTransfers(game.players, stats);

  const seenHandIdsRef = useRef<{ gameId: string; ids: Set<string>; count: number }>({
    gameId: game.id,
    ids: new Set(game.hands.map((h) => h.id)),
    count: game.hands.length,
  });
  const [recentHandIds, setRecentHandIds] = useState<Set<string>>(() => new Set());
  const handTimerRef = useRef<number | null>(null);

  const prevNetRef = useRef<{ gameId: string; scores: Record<string, number> } | null>(null);
  const [bumpedPlayerIds, setBumpedPlayerIds] = useState<Set<string>>(() => new Set());
  const bumpTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (handTimerRef.current !== null) window.clearTimeout(handTimerRef.current);
      if (bumpTimerRef.current !== null) window.clearTimeout(bumpTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (seenHandIdsRef.current.gameId !== game.id) {
      seenHandIdsRef.current = {
        gameId: game.id,
        ids: new Set(game.hands.map((h) => h.id)),
        count: game.hands.length,
      };
      setRecentHandIds(new Set());
      return;
    }
    const grew = game.hands.length > seenHandIdsRef.current.count;
    const added: string[] = [];
    for (const h of game.hands) {
      if (!seenHandIdsRef.current.ids.has(h.id)) {
        if (grew) added.push(h.id);
        seenHandIdsRef.current.ids.add(h.id);
      }
    }
    seenHandIdsRef.current.count = game.hands.length;
    if (added.length > 0) {
      setRecentHandIds((prev) => {
        const next = new Set(prev);
        for (const id of added) next.add(id);
        return next;
      });
      if (handTimerRef.current !== null) window.clearTimeout(handTimerRef.current);
      handTimerRef.current = window.setTimeout(() => {
        setRecentHandIds(new Set());
        handTimerRef.current = null;
      }, 1000);
    }
  }, [game.id, game.hands]);

  useEffect(() => {
    const nextScores: Record<string, number> = {};
    for (const p of game.players) {
      nextScores[p.id] = stats[p.id]?.netScore ?? 0;
    }
    if (!prevNetRef.current || prevNetRef.current.gameId !== game.id) {
      prevNetRef.current = { gameId: game.id, scores: nextScores };
      setBumpedPlayerIds(new Set());
      return;
    }
    const changed: string[] = [];
    for (const [id, val] of Object.entries(nextScores)) {
      if (prevNetRef.current.scores[id] !== undefined && prevNetRef.current.scores[id] !== val) {
        changed.push(id);
      }
    }
    prevNetRef.current = { gameId: game.id, scores: nextScores };
    if (changed.length > 0) {
      setBumpedPlayerIds(new Set(changed));
      if (bumpTimerRef.current !== null) window.clearTimeout(bumpTimerRef.current);
      bumpTimerRef.current = window.setTimeout(() => {
        setBumpedPlayerIds(new Set());
        bumpTimerRef.current = null;
      }, 380);
    }
  }, [game.id, game.hands, game.players]);
  const hasOverflow = game.hands.length > MAX_VISIBLE_HANDS;
  const hiddenCount = hasOverflow && !showAll ? game.hands.length - MAX_VISIBLE_HANDS : 0;
  const visibleHands = hasOverflow && !showAll ? game.hands.slice(-MAX_VISIBLE_HANDS) : game.hands;

  const canEdit = !readOnly && !handsLocked;
  const windLabel = (wind: (typeof WIND_ORDER)[number]) =>
    lang === 'zh' ? WIND_LABEL_ZH[wind] : WIND_LABEL_EN[wind];

  function renderHandBadge(hand: MahjongHand) {
    if (hand.winType === 'draw') {
      return <span style={{ color: 'var(--text-muted)' }}>{t.mj.drawHandShort}</span>;
    }
    if (hand.winType === 'false_win') {
      return (
        <span className="font-bold" style={{ color: 'var(--suit-red)' }}>
          {t.mj.falseWinShort}
        </span>
      );
    }
    const shortType =
      hand.winType === 'self_draw'
        ? lang === 'zh'
          ? '摸'
          : 'SD'
        : hand.winType === 'bao_self_draw'
          ? lang === 'zh'
            ? '包'
            : 'Bao'
          : lang === 'zh'
            ? '銃'
            : 'D';
    const isLimit = hand.fan >= game.rules.maxFan;
    return (
      <span
        className={`rounded px-1 text-[8px] sm:text-[9px] font-bold leading-tight ${
          isLimit ? 'theme-pill-triple' : ''
        }`}
        style={
          isLimit
            ? undefined
            : {
                background: 'var(--accent-soft)',
                color: 'var(--accent)',
              }
        }
      >
        {shortType} {hand.fan}
        {lang === 'zh' ? '番' : 'F'}
      </span>
    );
  }

  return (
    <div className="space-y-3">
      <div className="theme-panel overflow-x-clip">
        <table
          className="sticky-scoreboard-table w-full table-fixed border-separate border-spacing-0"
          style={{ '--scoreboard-sticky-top': `${stickyTop}px` } as CSSProperties}
        >
          <thead>
            <tr>
              <th
                className="sticky-scoreboard-th z-[11] w-12 sm:w-20 px-0.5 sm:px-2 py-1.5 sm:py-2.5 text-center align-middle first:rounded-tl-[calc(var(--panel-radius)-1px)]"
              >
                <div
                  className="text-[10px] sm:text-[11px] font-semibold leading-tight"
                  style={{ color: 'var(--text-muted)' }}
                >
                  #
                </div>
                <div
                  className="mt-1 pt-1 border-t font-display text-[9px] sm:text-[10px] font-bold uppercase tracking-wider leading-tight"
                  style={{
                    color: 'var(--accent)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  {t.total}
                </div>
              </th>
              {activePlayers.map((p, seatIdx) => {
                const isDealer = game.dealerSeat === p.seatIndex;
                const wind = windLabel(WIND_ORDER[p.seatIndex]);
                const isSwapOpen = swapSeatId === p.id;
                const st = stats[p.id];
                const net = st?.netScore ?? 0;

                return (
                  <th
                    key={p.id}
                    className={`sticky-scoreboard-th px-0.5 sm:px-3 py-1.5 sm:py-2.5 text-center align-top ${
                      isSwapOpen ? 'z-[16]' : 'z-[11]'
                    } ${
                      !canEdit && seatIdx === activePlayers.length - 1
                        ? 'rounded-tr-[calc(var(--panel-radius)-1px)]'
                        : ''
                    }`}
                  >
                    <div className="flex flex-col items-center gap-0.5 min-w-0">
                      {!readOnly ? (
                        <button
                          type="button"
                          onClick={() => onClickSeat(p.id)}
                          className="inline-flex items-center justify-center gap-1 rounded-lg px-0.5 sm:px-2 py-0.5 max-w-full cursor-pointer hover:opacity-85"
                        >
                          <span
                            className="text-[11px] sm:text-xs font-black shrink-0"
                            style={{ color: 'var(--accent)' }}
                          >
                            {wind}
                          </span>
                          <span
                            className="text-xs sm:text-sm font-bold truncate"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {p.name}
                          </span>
                        </button>
                      ) : (
                        <div className="inline-flex items-center justify-center gap-1 px-0.5 sm:px-2 py-0.5 max-w-full">
                          <span
                            className="text-[11px] sm:text-xs font-black shrink-0"
                            style={{ color: 'var(--accent)' }}
                          >
                            {wind}
                          </span>
                          <span
                            className="text-xs sm:text-sm font-bold truncate"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {p.name}
                          </span>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-center gap-1 min-h-[16px]">
                        {isDealer && (
                          <span
                            className="rounded-full px-1.5 text-[9px] font-black leading-tight"
                            style={{
                              background: 'var(--cta-bg)',
                              color: 'var(--cta-text)',
                            }}
                          >
                            {t.mj.dealerTag}
                            {game.dealerStreak > 0 ? ` ${t.mj.streakTag(game.dealerStreak)}` : ''}
                          </span>
                        )}
                        {canEdit && benchPlayers.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSwapSeatId(isSwapOpen ? null : p.id)}
                            className="theme-btn-secondary inline-flex items-center gap-0.5 rounded px-1 py-0.2 cursor-pointer"
                            title={t.swapTooltip(p.name)}
                            aria-label={t.swapTooltip(p.name)}
                          >
                            <ArrowLeftRight className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </div>

                      {/* Live Net Score pinned inside sticky header */}
                      <div
                        className="w-full mt-1 pt-1 border-t tabular-nums flex flex-col items-center"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        <div
                          className={`text-base sm:text-2xl font-extrabold leading-none ${
                            bumpedPlayerIds.has(p.id) ? 'score-bump' : ''
                          }`}
                          style={{
                            color:
                              net > 0
                                ? 'var(--winner-text)'
                                : net < 0
                                  ? 'var(--suit-red)'
                                  : 'var(--text-primary)',
                          }}
                        >
                          {net > 0 ? `+${net}` : net}
                        </div>
                        <div
                          className="text-[9px] sm:text-[11px] mt-0.5 flex flex-wrap items-center justify-center gap-x-1 font-medium"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <span>{t.mj.winsShort(st?.wins ?? 0)}</span>
                          {(st?.selfDraws ?? 0) > 0 && (
                            <span style={{ color: 'var(--accent)' }}>
                              {t.mj.selfDrawShort(st.selfDraws)}
                            </span>
                          )}
                        </div>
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
                                await onSwapPlayer(p.id, bench.id);
                                setSwapSeatId(null);
                              }}
                              className="theme-btn-secondary w-full rounded-md px-2 py-1 text-xs font-medium text-left truncate cursor-pointer"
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
              {canEdit && (
                <th
                  className="sticky-scoreboard-th z-[11] w-8 sm:w-12 px-0.5 sm:px-2 py-1.5 sm:py-2.5 text-center align-middle text-[10px] last:rounded-tr-[calc(var(--panel-radius)-1px)]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <span className="sr-only">{t.actions}</span>
                </th>
              )}
            </tr>
          </thead>

          <tbody>
            {hasOverflow && (
              <tr>
                <td colSpan={canEdit ? 6 : 5} className="px-2 py-1.5 text-center">
                    <button
                      type="button"
                      onClick={() => setShowAll((prev) => !prev)}
                      className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold cursor-pointer"
                      style={{
                        background: 'var(--accent-soft)',
                        color: 'var(--accent)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      {showAll ? (
                        <>
                          <ChevronUp className="w-3.5 h-3.5" />
                          {t.showLatestRounds(MAX_VISIBLE_HANDS)}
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

              {game.hands.length === 0 ? (
                <tr>
                  <td
                    colSpan={canEdit ? 6 : 5}
                    className="pt-8 pb-5 px-4 text-center text-sm"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <div className="text-lg mb-1 opacity-60 tracking-widest">東 南 西 北</div>
                    {t.mj.noHandsYet}
                  </td>
                </tr>
              ) : (
                visibleHands.map((hand) => (
                  <tr
                    key={hand.id}
                    className={`transition-colors ${recentHandIds.has(hand.id) ? 'row-enter-new' : ''}`}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'var(--surface-hover)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent';
                    }}
                  >
                    <td className="px-0.5 sm:px-2 py-2 text-center">
                      <div className="flex flex-col items-center gap-0.5 tabular-nums leading-tight">
                        <span
                          className="text-[10px] sm:text-xs font-bold"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {windLabel(hand.prevailingWind)}
                          {hand.handNumber}
                        </span>
                        {renderHandBadge(hand)}
                      </div>
                    </td>

                    {activePlayers.map((p) => {
                      const inHand = Object.prototype.hasOwnProperty.call(hand.deltas, p.id);
                      const d = hand.deltas[p.id] ?? 0;
                      const isWinner = hand.winnerId === p.id;
                      const isLoser = hand.loserId === p.id;
                      return (
                        <td
                          key={p.id}
                          className="px-0.5 sm:px-2 py-2 text-center tabular-nums"
                        >
                          {!inHand || d === 0 ? (
                            <span
                              className="text-xs sm:text-sm opacity-45"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              —
                            </span>
                          ) : (
                            <span
                              className="text-sm sm:text-base font-extrabold"
                              style={{
                                color: isWinner
                                  ? 'var(--winner-text)'
                                  : isLoser
                                    ? 'var(--suit-red)'
                                    : d > 0
                                      ? 'var(--winner-text)'
                                      : 'var(--text-primary)',
                              }}
                            >
                              {d > 0 ? `+${d}` : d}
                            </span>
                          )}
                        </td>
                      );
                    })}

                    {canEdit && (
                      <td className="px-0.5 sm:px-2 py-2 text-center">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onDeleteHand(hand.id)}
                          className="rounded-lg p-1 opacity-55 hover:opacity-100 disabled:opacity-25 cursor-pointer"
                          style={{ color: 'var(--danger-text)' }}
                          title={t.mj.deleteHand}
                          aria-label={t.mj.deleteHand}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}

              {canEdit && (
                <tr>
                  <td colSpan={canEdit ? 6 : 5} className="p-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={onOpenAddHand}
                      className="w-full flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-40"
                      style={{
                        background: 'var(--accent-soft)',
                        color: 'var(--accent)',
                        border: '1px dashed var(--border-accent)',
                      }}
                    >
                      <Plus className="w-4 h-4" />
                      {t.mj.addHandBtn(game.hands.length + 1)}
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
      </div>

      {/* Settlement Transfers */}
      {game.hands.length > 0 && (
        <div className="theme-panel card-enter p-4 space-y-2.5">
          <h3
            className="font-display text-xs font-bold uppercase tracking-wider"
            style={{ color: 'var(--accent)' }}
          >
            {t.mj.transfersTitle}
          </h3>
          {transfers.length === 0 ? (
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {t.mj.allEven}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {transfers.map((tr, idx) => {
                const from = game.players.find((p) => p.id === tr.fromId);
                const to = game.players.find((p) => p.id === tr.toId);
                if (!from || !to) return null;
                return (
                  <div
                    key={idx}
                    className="theme-subcard rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs tabular-nums"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-bold truncate" style={{ color: 'var(--suit-red)' }}>
                        {from.name}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0 opacity-60" />
                      <span className="font-bold truncate" style={{ color: 'var(--winner-text)' }}>
                        {to.name}
                      </span>
                    </div>
                    <span
                      className="text-sm font-extrabold shrink-0"
                      style={{ color: 'var(--accent)' }}
                    >
                      {tr.amount}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
