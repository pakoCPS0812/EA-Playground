import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  UserPlus,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  WIND_LABEL_EN,
  WIND_LABEL_ZH,
  WIND_ORDER,
  getActiveMahjongPlayers,
  getBenchMahjongPlayers,
  type MahjongGameState,
  type MahjongPlayerStats,
} from '../../shared/mahjong.ts';
import { useI18n } from '../lib/i18n.tsx';

interface MahjongBenchPanelProps {
  game: MahjongGameState;
  stats: Record<string, MahjongPlayerStats>;
  readOnly: boolean;
  handsLocked: boolean;
  minimized: boolean;
  isBusy: boolean;
  onToggleMinimize: () => void;
  onClickPlayer: (playerId: string) => void;
  onSwapPlayer: (activePlayerId: string, benchPlayerId: string) => Promise<void>;
  onAddPlayer: (name: string) => Promise<void>;
}

export function MahjongBenchPanel({
  game,
  stats,
  readOnly,
  handsLocked,
  minimized,
  isBusy,
  onToggleMinimize,
  onClickPlayer,
  onSwapPlayer,
  onAddPlayer,
}: MahjongBenchPanelProps) {
  const { lang, t } = useI18n();
  const canEdit = !readOnly && !handsLocked;
  const [newPlayerName, setNewPlayerName] = useState('');
  const [swapPickerFor, setSwapPickerFor] = useState<string | null>(null);
  const [expandedHistoryFor, setExpandedHistoryFor] = useState<string | null>(null);

  const activePlayers = getActiveMahjongPlayers(game);
  const benchPlayers = getBenchMahjongPlayers(game);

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
    const currentIds = getBenchMahjongPlayers(game).map((p) => p.id);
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

  const windLabel = (wind: (typeof WIND_ORDER)[number]) =>
    lang === 'zh' ? WIND_LABEL_ZH[wind] : WIND_LABEL_EN[wind];

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    const trimmed = newPlayerName.trim();
    if (!trimmed) return;
    await onAddPlayer(trimmed);
    setNewPlayerName('');
  }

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
            {t.mj.benchSubtitle}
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
          {t.mj.benchEmpty}
        </div>
      ) : (
        <div className="space-y-3">
          {benchPlayers.map((player) => {
            const st = stats[player.id];
            const net = st?.netScore ?? 0;
            const isSwapOpen = swapPickerFor === player.id;
            const isExpanded = expandedHistoryFor === player.id;
            const playerHands = game.hands.filter((h) =>
              Object.prototype.hasOwnProperty.call(h.deltas, player.id),
            );

            return (
              <div
                key={player.id}
                className={`theme-subcard rounded-xl p-3 space-y-2.5 ${
                  recentBenchIds.has(player.id) ? 'card-enter' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    {!readOnly ? (
                      <button
                        type="button"
                        onClick={() => onClickPlayer(player.id)}
                        className="text-sm font-semibold truncate max-w-full text-left cursor-pointer hover:opacity-80"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {player.name}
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
                      className="flex items-center gap-1.5 text-[11px] mt-0.5 tabular-nums flex-wrap"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <span>{t.mj.handCountMeta(st?.handsPlayed ?? 0)}</span>
                      <span>·</span>
                      <span>{t.mj.winsShort(st?.wins ?? 0)}</span>
                      {(st?.selfDraws ?? 0) > 0 && (
                        <span style={{ color: 'var(--accent)' }}>
                          {t.mj.selfDrawShort(st.selfDraws)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div
                    className="text-2xl font-extrabold leading-none tabular-nums shrink-0"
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
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {canEdit && (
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

                  {playerHands.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setExpandedHistoryFor(isExpanded ? null : player.id)}
                      className="ml-auto inline-flex items-center gap-0.5 rounded-lg px-1.5 py-1 text-[11px] opacity-75 hover:opacity-100 cursor-pointer"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {t.history}
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>

                {isSwapOpen && canEdit && (
                  <div className="theme-popover panel-expand rounded-lg p-2 space-y-1.5">
                    <div className="text-[11px] font-medium" style={{ color: 'var(--accent)' }}>
                      {t.replaceSeatPrompt}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {activePlayers.map((active) => (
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
                          <span className="font-black shrink-0" style={{ color: 'var(--accent)' }}>
                            {windLabel(WIND_ORDER[active.seatIndex])}
                          </span>
                          <span className="truncate">{active.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {isExpanded && playerHands.length > 0 && (
                  <div
                    className="panel-expand rounded-lg p-2 space-y-1 max-h-48 overflow-y-auto"
                    style={{
                      background: 'var(--surface-input)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    {playerHands.map((hand) => {
                      const d = hand.deltas[player.id] ?? 0;
                      const label =
                        hand.winType === 'draw'
                          ? t.mj.drawHandShort
                          : hand.winType === 'false_win'
                            ? t.mj.falseWinShort
                            : `${hand.fan}${lang === 'zh' ? '番' : 'F'}`;
                      return (
                        <div
                          key={hand.id}
                          className="flex items-center justify-between text-xs py-1 px-1.5 rounded tabular-nums"
                        >
                          <span style={{ color: 'var(--text-muted)' }}>
                            {windLabel(hand.prevailingWind)}
                            {hand.handNumber} · {label}
                          </span>
                          <span
                            className="font-bold"
                            style={{
                              color:
                                d > 0
                                  ? 'var(--winner-text)'
                                  : d < 0
                                    ? 'var(--suit-red)'
                                    : 'var(--text-muted)',
                            }}
                          >
                            {d === 0 ? '—' : d > 0 ? `+${d}` : d}
                          </span>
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

      {canEdit && (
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
