import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Coins,
  Crown,
  Shuffle,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  computeTexasSeatPositions,
  type TexasGameState,
  type TexasPlayerStats,
  type TexasTableTotals,
} from '../../shared/texas.ts';
import { useI18n } from '../lib/i18n.tsx';

function useIsWide(): boolean {
  const [isWide, setIsWide] = useState<boolean>(() => {
    try {
      return window.matchMedia('(min-width: 640px)').matches;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 640px)');
    const onChange = (e: MediaQueryListEvent) => setIsWide(e.matches);
    setIsWide(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isWide;
}

function formatSigned(val: number, currency: string): string {
  if (Math.abs(val) < 0.001) return `${currency}0`;
  return val > 0 ? `+${currency}${val}` : `-${currency}${Math.abs(val)}`;
}

interface TexasTableViewProps {
  game: TexasGameState;
  stats: Record<string, TexasPlayerStats>;
  totals: TexasTableTotals;
  canEdit: boolean;
  isBusy: boolean;
  onAdvanceDealer: (direction: 'next' | 'prev') => void;
  onSetDealer: (playerId: string) => void;
  onSwapSeats: (playerIdA: string, playerIdB: string) => void;
  onShuffleSeats: () => void;
  onQuickRebuy: (playerId: string) => void;
  onOpenPlayerModal: (playerId: string) => void;
}

export function TexasTableView({
  game,
  stats,
  totals,
  canEdit,
  isBusy,
  onAdvanceDealer,
  onSetDealer,
  onSwapSeats,
  onShuffleSeats,
  onQuickRebuy,
  onOpenPlayerModal,
}: TexasTableViewProps) {
  const { t } = useI18n();
  const isWide = useIsWide();

  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [swapMode, setSwapMode] = useState(false);
  const [swapFirstId, setSwapFirstId] = useState<string | null>(null);
  const [confirmShuffle, setConfirmShuffle] = useState(false);

  const positions = useMemo(() => computeTexasSeatPositions(game), [game]);

  // Clear selection/swap if player disappears
  useEffect(() => {
    if (selectedPlayerId && !game.players.some((p) => p.id === selectedPlayerId)) {
      setSelectedPlayerId(null);
    }
    if (swapFirstId && !game.players.some((p) => p.id === swapFirstId)) {
      setSwapFirstId(null);
    }
  }, [game.players, selectedPlayerId, swapFirstId]);

  useEffect(() => {
    if (!canEdit) {
      setSwapMode(false);
      setSwapFirstId(null);
      setConfirmShuffle(false);
    }
  }, [canEdit]);

  const selectedPlayer = selectedPlayerId
    ? (game.players.find((p) => p.id === selectedPlayerId) ?? null)
    : null;
  const selectedIdx = selectedPlayer
    ? game.players.findIndex((p) => p.id === selectedPlayer.id)
    : -1;
  const swapFirstPlayer = swapFirstId
    ? (game.players.find((p) => p.id === swapFirstId) ?? null)
    : null;

  const totalSeats = game.players.length;
  const stageHeight = isWide
    ? totalSeats >= 10
      ? 480
      : 440
    : totalSeats >= 10
      ? 600
      : totalSeats >= 7
        ? 530
        : 460;

  const rx = isWide ? 41 : 37;
  const ry = isWide ? 39 : 41;

  function handleSeatClick(playerId: string) {
    if (swapMode && canEdit) {
      if (!swapFirstId) {
        setSwapFirstId(playerId);
        return;
      }
      if (swapFirstId === playerId) {
        setSwapFirstId(null);
        return;
      }
      onSwapSeats(swapFirstId, playerId);
      setSwapMode(false);
      setSwapFirstId(null);
      setSelectedPlayerId(null);
      return;
    }

    setSelectedPlayerId((prev) => (prev === playerId ? null : playerId));
  }

  function startSwapWith(playerId?: string) {
    setConfirmShuffle(false);
    setSwapMode(true);
    setSwapFirstId(playerId ?? null);
  }

  function cancelSwap() {
    setSwapMode(false);
    setSwapFirstId(null);
  }

  function handleShuffleClick() {
    if (game.handNumber > 1) {
      setConfirmShuffle(true);
    } else {
      onShuffleSeats();
    }
  }

  function getRoleBadges(playerId: string): { isDealer: boolean; isSb: boolean; isBb: boolean; isUtg: boolean; isHeadsUpDealer: boolean } {
    const isDealer = positions.dealerId === playerId;
    const isSb = positions.smallBlindId === playerId;
    const isBb = positions.bigBlindId === playerId;
    const isUtg = positions.activeCount >= 4 && positions.utgId === playerId;
    const isHeadsUpDealer = positions.activeCount === 2 && isDealer && isSb;
    return { isDealer, isSb, isBb, isUtg, isHeadsUpDealer };
  }

  return (
    <div className="space-y-3">
      {/* Oval Poker Table Stage */}
      <div
        className="texas-table-stage select-none"
        style={{ height: `${stageHeight}px` }}
      >
        {/* Outer Rail + Inner Felt */}
        <div
          className={
            isWide
              ? 'texas-table-rail inset-x-[14%] inset-y-[15%]'
              : 'texas-table-rail inset-x-[15%] inset-y-[12%]'
          }
        >
          <div className="texas-table-felt flex flex-col items-center justify-center px-3 text-center">
            <div className="relative z-10 flex flex-col items-center gap-1.5">
              <span
                className="rounded-full px-2.5 py-0.5 text-[10px] sm:text-[11px] font-bold tracking-wide tabular-nums"
                style={{
                  background: 'var(--surface-control)',
                  color: 'var(--text-secondary)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {t.tx.handLabel(game.handNumber)}
              </span>

              <div
                className="text-lg sm:text-2xl font-extrabold tabular-nums leading-tight"
                style={{ color: 'var(--accent)' }}
              >
                {game.rules.currency}
                {totals.totalBuyInCash}
              </div>

              <div
                className="text-[10px] sm:text-xs font-semibold tabular-nums"
                style={{ color: 'var(--text-secondary)' }}
              >
                {game.rules.smallBlind}/{game.rules.bigBlind}
              </div>

              {positions.activeCount === 2 && (
                <div
                  className="text-[9px] sm:text-[10px] font-semibold px-2 py-0.5 rounded-full"
                  style={{
                    background: 'var(--accent-soft)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-accent)',
                  }}
                >
                  {t.tx.headsUpNote}
                </div>
              )}

              {canEdit && positions.activeCount >= 2 && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onAdvanceDealer('next')}
                  className="theme-btn-primary mt-1 inline-flex items-center gap-1 rounded-full px-3 sm:px-4 py-1.5 text-[11px] sm:text-xs font-bold cursor-pointer disabled:opacity-40"
                >
                  {t.tx.nextHandBtn}
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Seats positioned clockwise from bottom-center */}
        {game.players.map((p, idx) => {
          const angle = Math.PI / 2 + (idx / Math.max(1, totalSeats)) * Math.PI * 2;
          const leftPct = 50 + rx * Math.cos(angle);
          const topPct = 50 + ry * Math.sin(angle);
          const st = stats[p.id];
          const isCashedOut = p.status === 'cashed_out';
          const isSelected = selectedPlayerId === p.id;
          const isSwapFirst = swapMode && swapFirstId === p.id;
          const isSwapCandidate = swapMode && swapFirstId !== null && swapFirstId !== p.id;
          const roles = getRoleBadges(p.id);

          return (
            <button
              key={p.id}
              type="button"
              onClick={() => handleSeatClick(p.id)}
              style={{
                left: `${leftPct}%`,
                top: `${topPct}%`,
                background: isSwapFirst
                  ? 'var(--accent-soft)'
                  : 'var(--surface-panel)',
                borderWidth: isSelected || isSwapFirst ? '2px' : '1px',
                borderStyle: isCashedOut && !isSelected && !isSwapFirst ? 'dashed' : 'solid',
                borderColor: isSwapFirst
                  ? 'var(--accent)'
                  : isSelected
                    ? 'var(--border-accent)'
                    : isSwapCandidate
                      ? 'var(--border-accent)'
                      : 'var(--border-panel)',
                boxShadow:
                  isSelected || isSwapFirst
                    ? '0 0 0 2px var(--accent-soft), 0 8px 20px rgba(0,0,0,0.4)'
                    : '0 6px 14px rgba(0,0,0,0.28)',
                opacity: isCashedOut ? 0.62 : 1,
              }}
              className={`texas-seat-pod rounded-xl px-1.5 py-1.5 sm:px-2.5 sm:py-2 text-center cursor-pointer z-20 ${
                isWide ? 'w-[126px]' : 'w-[88px] max-w-[27vw]'
              }`}
              aria-pressed={isSelected || isSwapFirst}
            >
              {/* Role badges floating on top edge */}
              {(roles.isDealer || roles.isSb || roles.isBb || roles.isUtg) && (
                <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 flex items-center gap-0.5 whitespace-nowrap">
                  {roles.isHeadsUpDealer ? (
                    <span className="texas-dealer-puck rounded-full px-1.5 py-0.5 text-[9px] sm:text-[10px]">
                      {t.tx.dealerBadge}·{t.tx.sbBadge}
                    </span>
                  ) : (
                    <>
                      {roles.isDealer && (
                        <span className="texas-dealer-puck w-4 h-4 sm:w-5 sm:h-5 rounded-full text-[9px] sm:text-[10px]">
                          {t.tx.dealerBadge}
                        </span>
                      )}
                      {roles.isSb && (
                        <span
                          className="rounded-full px-1.5 py-0.5 text-[8px] sm:text-[9px] font-black leading-none"
                          style={{
                            background: '#0ea5e9',
                            color: '#ffffff',
                            border: '1px solid rgba(255,255,255,0.4)',
                          }}
                        >
                          {t.tx.sbBadge}
                        </span>
                      )}
                      {roles.isBb && (
                        <span
                          className="rounded-full px-1.5 py-0.5 text-[8px] sm:text-[9px] font-black leading-none"
                          style={{
                            background: '#f59e0b',
                            color: '#0f172a',
                            border: '1px solid rgba(255,255,255,0.4)',
                          }}
                        >
                          {t.tx.bbBadge}
                        </span>
                      )}
                      {roles.isUtg && (
                        <span
                          className="rounded-full px-1.5 py-0.5 text-[8px] sm:text-[9px] font-bold leading-none"
                          style={{
                            background: 'var(--surface-control)',
                            color: 'var(--text-secondary)',
                            border: '1px solid var(--border-subtle)',
                          }}
                        >
                          {t.tx.utgBadge}
                        </span>
                      )}
                    </>
                  )}
                </div>
              )}

              <div
                className="text-[9px] sm:text-[10px] font-semibold tabular-nums leading-none"
                style={{ color: 'var(--text-muted)' }}
              >
                {t.tx.seatNumber(idx + 1)}
              </div>
              <div
                className="text-[11px] sm:text-xs font-bold truncate mt-0.5 leading-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                {p.name}
              </div>

              {isCashedOut && st?.netCash !== null ? (
                <div className="mt-0.5 leading-tight tabular-nums">
                  <div
                    className="text-[9px] sm:text-[10px] font-semibold"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {p.finalChips ?? 0}
                  </div>
                  <div
                    className="text-[10px] sm:text-[11px] font-extrabold"
                    style={{
                      color:
                        (st?.netCash ?? 0) > 0
                          ? 'var(--winner-text)'
                          : (st?.netCash ?? 0) < 0
                            ? 'var(--suit-red)'
                            : 'var(--text-primary)',
                    }}
                  >
                    {formatSigned(st?.netCash ?? 0, game.rules.currency)}
                  </div>
                </div>
              ) : p.finalChips !== null && st?.netCash !== null ? (
                <div className="mt-0.5 leading-tight tabular-nums">
                  <div
                    className="text-[9px] sm:text-[10px] font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {p.finalChips}
                  </div>
                  <div
                    className="text-[10px] sm:text-[11px] font-extrabold"
                    style={{
                      color:
                        (st?.netCash ?? 0) > 0
                          ? 'var(--winner-text)'
                          : (st?.netCash ?? 0) < 0
                            ? 'var(--suit-red)'
                            : 'var(--text-primary)',
                    }}
                  >
                    {formatSigned(st?.netCash ?? 0, game.rules.currency)}
                  </div>
                </div>
              ) : (
                <div
                  className="text-[9px] sm:text-[10px] font-semibold tabular-nums mt-0.5 leading-tight"
                  style={{ color: 'var(--accent)' }}
                >
                  {st?.buyInCount ?? 0}手 · {st?.totalBuyInChips ?? 0}
                </div>
              )}

              {isCashedOut && (
                <div
                  className="text-[8px] sm:text-[9px] font-bold mt-0.5 leading-none"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {t.tx.statusCashedOut}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Table Action Toolbar */}
      {canEdit && (
        <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
          <button
            type="button"
            disabled={isBusy || positions.activeCount < 2}
            onClick={() => onAdvanceDealer('prev')}
            className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-40"
          >
            <ChevronLeft className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
            {t.tx.prevHandBtn}
          </button>

          <button
            type="button"
            disabled={isBusy || positions.activeCount < 2}
            onClick={() => onAdvanceDealer('next')}
            className="theme-btn-primary inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-40"
          >
            {t.tx.nextHandBtn}
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          {swapMode ? (
            <button
              type="button"
              onClick={cancelSwap}
              className="theme-danger-box inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              {t.tx.cancelSwapBtn}
            </button>
          ) : (
            <button
              type="button"
              disabled={isBusy || totalSeats < 2}
              onClick={() => startSwapWith()}
              className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-40"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              {t.tx.swapSeatsBtn}
            </button>
          )}

          {confirmShuffle ? (
            <div className="theme-danger-box inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs">
              <span>{t.tx.confirmShuffle}</span>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  onShuffleSeats();
                  setConfirmShuffle(false);
                }}
                className="rounded bg-rose-600 hover:bg-rose-500 px-1.5 py-0.5 text-[11px] font-bold text-white cursor-pointer"
              >
                {t.yes}
              </button>
              <button
                type="button"
                onClick={() => setConfirmShuffle(false)}
                className="theme-btn-secondary rounded px-1.5 py-0.5 text-[11px] cursor-pointer"
              >
                {t.no}
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={isBusy || totalSeats < 2}
              onClick={handleShuffleClick}
              className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-40"
            >
              <Shuffle className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              {t.tx.shuffleSeatsBtn}
            </button>
          )}
        </div>
      )}

      {/* Swap Mode Banner OR Selected Seat Quick Actions OR Hint */}
      {swapMode ? (
        <div
          className="rounded-xl px-3.5 py-2.5 text-xs font-semibold flex items-center justify-between gap-2"
          style={{
            background: 'var(--accent-soft)',
            border: '1px solid var(--border-accent)',
            color: 'var(--text-primary)',
          }}
        >
          <span className="inline-flex items-center gap-1.5">
            <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
            {swapFirstPlayer
              ? t.tx.swapPickSecond(swapFirstPlayer.name)
              : t.tx.swapPickFirst}
          </span>
          <button
            type="button"
            onClick={cancelSwap}
            className="text-[11px] font-bold underline cursor-pointer shrink-0"
            style={{ color: 'var(--accent)' }}
          >
            {t.tx.cancelSwapBtn}
          </button>
        </div>
      ) : selectedPlayer ? (
        <div className="theme-subcard card-enter rounded-xl p-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className="text-[11px] font-bold tabular-nums"
                style={{ color: 'var(--text-muted)' }}
              >
                {t.tx.seatNumber(selectedIdx + 1)}
              </span>
              <span
                className="text-sm font-bold truncate"
                style={{ color: 'var(--text-primary)' }}
              >
                {selectedPlayer.name}
              </span>
              <span
                className="rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                style={
                  selectedPlayer.status === 'cashed_out'
                    ? {
                        background: 'var(--surface-control)',
                        color: 'var(--text-muted)',
                        border: '1px solid var(--border-subtle)',
                      }
                    : {
                        background: 'var(--accent-soft)',
                        color: 'var(--accent)',
                        border: '1px solid var(--border-accent)',
                      }
                }
              >
                {selectedPlayer.status === 'cashed_out'
                  ? t.tx.statusCashedOut
                  : t.tx.statusPlaying}
              </span>
              {positions.dealerId === selectedPlayer.id && (
                <span className="texas-dealer-puck rounded-full px-1.5 py-0.5 text-[9px]">
                  {t.tx.dealerBadge}
                </span>
              )}
              {positions.smallBlindId === selectedPlayer.id && (
                <span
                  className="rounded-full px-1.5 py-0.5 text-[9px] font-black"
                  style={{ background: '#0ea5e9', color: '#fff' }}
                >
                  {t.tx.sbBadge}
                </span>
              )}
              {positions.bigBlindId === selectedPlayer.id && (
                <span
                  className="rounded-full px-1.5 py-0.5 text-[9px] font-black"
                  style={{ background: '#f59e0b', color: '#0f172a' }}
                >
                  {t.tx.bbBadge}
                </span>
              )}
            </div>
            <div
              className="text-[11px] tabular-nums mt-0.5"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t.tx.buyInsShort(
                stats[selectedPlayer.id]?.buyInCount ?? 0,
                stats[selectedPlayer.id]?.totalBuyInChips ?? 0,
                stats[selectedPlayer.id]?.totalBuyInCash ?? 0,
                game.rules.currency,
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {canEdit && (
              <>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onQuickRebuy(selectedPlayer.id)}
                  className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-40"
                >
                  <Coins className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  {t.tx.plusOneRebuy}
                </button>

                {selectedPlayer.status === 'playing' &&
                  positions.dealerId !== selectedPlayer.id && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onSetDealer(selectedPlayer.id)}
                      className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-40"
                    >
                      <Crown className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                      {t.tx.setDealerBtn}
                    </button>
                  )}

                {totalSeats >= 2 && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => startSwapWith(selectedPlayer.id)}
                    className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-40"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                    {t.tx.swapWithOtherBtn}
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={() => onOpenPlayerModal(selectedPlayer.id)}
              className="theme-btn-primary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {t.tx.managePlayerBtn}
            </button>
          </div>
        </div>
      ) : (
        <p className="text-center text-[11px]" style={{ color: 'var(--text-muted)' }}>
          {t.tx.tapSeatHint}
        </p>
      )}
    </div>
  );
}
