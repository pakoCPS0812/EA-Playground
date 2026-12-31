import { RotateCcw, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  CreateGameInput,
  GameState,
  GameSummary,
  PlayerSummary,
  StorageBackend,
} from '../../shared/types.ts';
import { computePlayerSummary } from '../../shared/scoring.ts';
import { api } from '../lib/api.ts';
import { getSeatSuit } from '../lib/suits.ts';
import { type ThemeId } from '../lib/themes.ts';
import { useI18n } from '../lib/i18n.tsx';
import { HeaderBar } from '../components/HeaderBar.tsx';
import { NewGameModal } from '../components/NewGameModal.tsx';
import { ScoreboardTable } from '../components/ScoreboardTable.tsx';
import { AddRoundModal } from '../components/AddRoundModal.tsx';
import { SettlePlayerModal } from '../components/SettlePlayerModal.tsx';
import { BenchPanel } from '../components/BenchPanel.tsx';

function setBigTwoUrl(id: string | null): void {
  try {
    const nextPath = id ? `/big-two?game=${encodeURIComponent(id)}` : '/big-two';
    window.history.replaceState({}, '', nextPath);
  } catch {
    // Ignore history API restrictions.
  }
}

const BENCH_MINIMIZED_KEY = 'bigtwo:benchMinimized';

function getInitialBenchMinimized(): boolean {
  try {
    return window.localStorage.getItem(BENCH_MINIMIZED_KEY) === 'true';
  } catch {
    return false;
  }
}

interface BigTwoPageProps {
  theme: ThemeId;
  initialGameId?: string | null;
  onChangeTheme: (theme: ThemeId) => void;
  onBackToHub: () => void;
}

export function BigTwoPage({
  theme,
  initialGameId,
  onChangeTheme,
  onBackToHub,
}: BigTwoPageProps) {
  const { t } = useI18n();
  const [benchMinimized, setBenchMinimized] = useState<boolean>(() => getInitialBenchMinimized());

  const [backend, setBackend] = useState<StorageBackend>('memory');
  const [recentGames, setRecentGames] = useState<GameSummary[]>([]);
  const [game, setGame] = useState<GameState | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showNewGameModal, setShowNewGameModal] = useState(false);
  const [showAddRoundModal, setShowAddRoundModal] = useState(false);
  const [settleModalPlayerId, setSettleModalPlayerId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const toggleBenchMinimized = useCallback(() => {
    setBenchMinimized((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(BENCH_MINIMIZED_KEY, String(next));
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  }, []);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  const refreshRecent = useCallback(async () => {
    const res = await api.listGames();
    setRecentGames(res.games);
    setBackend(res.storageBackend);
    return res.games;
  }, []);

  const loadGameById = useCallback(async (id: string) => {
    setIsBusy(true);
    setError(null);
    try {
      const res = await api.getGame(id);
      setGame(res.game);
      setBackend(res.storageBackend);
      setBigTwoUrl(res.game.id);
      setSettleModalPlayerId(null);
      setConfirmReset(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load game.');
    } finally {
      setIsBusy(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const list = await refreshRecent();
        if (!active) return;

        if (initialGameId) {
          try {
            const res = await api.getGame(initialGameId);
            if (!active) return;
            setGame(res.game);
            setBackend(res.storageBackend);
            setBigTwoUrl(res.game.id);
            return;
          } catch {
            // Fall through to most recent game if ID no longer exists.
          }
        }

        if (list.length > 0) {
          const res = await api.getGame(list[0].id);
          if (!active) return;
          setGame(res.game);
          setBackend(res.storageBackend);
          setBigTwoUrl(res.game.id);
        } else {
          setBigTwoUrl(null);
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to initialize scoreboard.');
      } finally {
        if (active) setIsInitializing(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [initialGameId, refreshRecent]);

  const summaries = useMemo<Record<string, PlayerSummary>>(() => {
    if (!game) return {};
    const map: Record<string, PlayerSummary> = {};
    for (const player of game.players) {
      map[player.id] = computePlayerSummary(player.id, game.rounds, game.rules);
    }
    return map;
  }, [game]);

  async function handleCreateGame(input: CreateGameInput) {
    setIsBusy(true);
    setError(null);
    try {
      const res = await api.createGame(input);
      setGame(res.game);
      setBackend(res.storageBackend);
      setBigTwoUrl(res.game.id);
      setShowNewGameModal(false);
      setSettleModalPlayerId(null);
      await refreshRecent();
      showNotice(t.noticeCreated(res.game.title));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create game.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleRefresh() {
    if (!game) return;
    setIsBusy(true);
    setError(null);
    try {
      const [gameRes] = await Promise.all([api.getGame(game.id), refreshRecent()]);
      setGame(gameRes.game);
      setBackend(gameRes.storageBackend);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to refresh game.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleAddRound(entries: Record<string, number>): Promise<boolean> {
    if (!game) return false;
    setIsBusy(true);
    setError(null);
    try {
      const res = await api.addRound(game.id, entries);
      setGame(res.game);
      setBackend(res.storageBackend);
      void refreshRecent();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add round.');
      return false;
    } finally {
      setIsBusy(false);
    }
  }

  async function handleUpdateRound(roundId: string, entries: Record<string, number>) {
    if (!game) return;
    setIsBusy(true);
    setError(null);
    try {
      const res = await api.updateRound(game.id, roundId, entries);
      setGame(res.game);
      setBackend(res.storageBackend);
      void refreshRecent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update round.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleDeleteRound(roundId?: string) {
    if (!game) return;
    setIsBusy(true);
    setError(null);
    try {
      const res = await api.deleteRound(game.id, roundId);
      setGame(res.game);
      setBackend(res.storageBackend);
      void refreshRecent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete round.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleRenamePlayer(playerId: string, name: string) {
    if (!game) return;
    setIsBusy(true);
    setError(null);
    try {
      const res = await api.updateGame(game.id, { renamePlayer: { playerId, name } });
      setGame(res.game);
      setBackend(res.storageBackend);
      void refreshRecent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rename player.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleSwapPlayer(activePlayerId: string, benchPlayerId: string) {
    if (!game) return;
    setIsBusy(true);
    setError(null);
    try {
      const res = await api.updateGame(game.id, { swapPlayer: { activePlayerId, benchPlayerId } });
      setGame(res.game);
      setBackend(res.storageBackend);
      const outName = game.players.find((p) => p.id === activePlayerId)?.name ?? '';
      const inName = game.players.find((p) => p.id === benchPlayerId)?.name ?? '';
      showNotice(t.noticeSwapped(inName, outName));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to swap players.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleAddPlayer(name: string) {
    if (!game) return;
    setIsBusy(true);
    setError(null);
    try {
      const res = await api.updateGame(game.id, { addPlayer: { name } });
      setGame(res.game);
      setBackend(res.storageBackend);
      void refreshRecent();
      showNotice(t.noticeAdded(name));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add player.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleSettleAmount(playerId: string, amount: number): Promise<boolean> {
    if (!game) return false;
    setIsBusy(true);
    setError(null);
    try {
      const res = await api.settle(game.id, { mode: 'amount', playerId, amount });
      setGame(res.game);
      setBackend(res.storageBackend);
      const name = game.players.find((p) => p.id === playerId)?.name ?? '';
      showNotice(t.noticeSettled(res.meta?.settledNow ?? 0, name));
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to settle amount.');
      return false;
    } finally {
      setIsBusy(false);
    }
  }

  async function handleSettleAllPlayer(playerId: string): Promise<boolean> {
    if (!game) return false;
    setIsBusy(true);
    setError(null);
    try {
      const res = await api.settle(game.id, { mode: 'player_all', playerId });
      setGame(res.game);
      setBackend(res.storageBackend);
      const name = game.players.find((p) => p.id === playerId)?.name ?? '';
      showNotice(t.noticeSettledAll(res.meta?.settledNow ?? 0, name));
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to settle player.');
      return false;
    } finally {
      setIsBusy(false);
    }
  }

  async function handleToggleSingleCellSettle(roundId: string, playerId: string, settled: boolean) {
    if (!game) return;
    setIsBusy(true);
    setError(null);
    try {
      const res = await api.settle(game.id, {
        mode: 'cells',
        changes: [{ roundId, playerId, settled }],
      });
      setGame(res.game);
      setBackend(res.storageBackend);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update cell.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleResetRounds() {
    if (!game) return;
    setIsBusy(true);
    setError(null);
    try {
      const res = await api.resetRounds(game.id);
      setGame(res.game);
      setBackend(res.storageBackend);
      setConfirmReset(false);
      setSettleModalPlayerId(null);
      void refreshRecent();
      showNotice(t.noticeCleared);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset rounds.');
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      <HeaderBar
        game={game}
        recentGames={recentGames}
        backend={backend}
        theme={theme}
        isLoading={isBusy}
        onBackToHub={onBackToHub}
        onChangeTheme={onChangeTheme}
        onSelectGame={loadGameById}
        onNewGame={() => setShowNewGameModal(true)}
        onRefresh={handleRefresh}
      />

      <main className="flex-1 mx-auto w-full max-w-7xl px-4 py-5 space-y-4">
        {error && (
          <div className="theme-danger-box rounded-xl px-4 py-2.5 text-sm flex items-center justify-between gap-3">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-xs font-semibold opacity-80 hover:opacity-100 cursor-pointer"
            >
              {t.dismiss}
            </button>
          </div>
        )}

        {notice && (
          <div
            className="theme-panel px-4 py-2 text-xs font-medium"
            style={{ color: 'var(--accent)', borderColor: 'var(--border-accent)' }}
          >
            {notice}
          </div>
        )}

        {isInitializing ? (
          <div className="py-20 text-center text-sm" style={{ color: 'var(--text-secondary)' }}>
            {t.loading}
          </div>
        ) : !game ? (
          <NewGameModal
            mode="card"
            isSubmitting={isBusy}
            onCreate={handleCreateGame}
          />
        ) : (
          <div
            className={`grid grid-cols-1 gap-4 items-start ${
              benchMinimized ? 'lg:grid-cols-[1fr_auto]' : 'lg:grid-cols-[1fr_290px]'
            }`}
          >
            <div className="space-y-3 min-w-0">
              {game.rounds.length > 0 && (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleDeleteRound()}
                    className="theme-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium disabled:opacity-40 cursor-pointer"
                  >
                    <Undo2 className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                    {t.undoLast}
                  </button>

                  {confirmReset ? (
                    <div className="theme-danger-box inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1">
                      <span className="text-xs">{t.confirmResetPrompt}</span>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={handleResetRounds}
                        className="rounded-lg bg-rose-600 hover:bg-rose-500 px-2 py-0.5 text-xs font-bold text-white cursor-pointer"
                      >
                        {t.yes}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="theme-btn-secondary rounded-lg px-2 py-0.5 text-xs cursor-pointer"
                      >
                        {t.no}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmReset(true)}
                      className="theme-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                      {t.resetRounds}
                    </button>
                  )}
                </div>
              )}

              <ScoreboardTable
                game={game}
                summaries={summaries}
                isBusy={isBusy}
                onOpenAddRound={() => setShowAddRoundModal(true)}
                onOpenPlayerSettle={(playerId) => setSettleModalPlayerId(playerId)}
                onSwapPlayer={handleSwapPlayer}
                onUpdateRound={handleUpdateRound}
                onDeleteRound={handleDeleteRound}
              />
            </div>

            <BenchPanel
              game={game}
              summaries={summaries}
              minimized={benchMinimized}
              isBusy={isBusy}
              onToggleMinimize={toggleBenchMinimized}
              onOpenPlayerSettle={(playerId) => setSettleModalPlayerId(playerId)}
              onSwapPlayer={handleSwapPlayer}
              onAddPlayer={handleAddPlayer}
              onToggleCellSettle={handleToggleSingleCellSettle}
              onSettleAllPlayer={async (playerId) => {
                await handleSettleAllPlayer(playerId);
              }}
            />
          </div>
        )}
      </main>

      {showNewGameModal && (
        <NewGameModal
          mode="modal"
          isSubmitting={isBusy}
          onCreate={handleCreateGame}
          onCancel={() => setShowNewGameModal(false)}
        />
      )}

      {showAddRoundModal && game && (
        <AddRoundModal
          game={game}
          isSubmitting={isBusy}
          error={error}
          onAddRound={handleAddRound}
          onClose={() => {
            setError(null);
            setShowAddRoundModal(false);
          }}
        />
      )}

      {settleModalPlayerId && game && (() => {
        const targetPlayer = game.players.find((p) => p.id === settleModalPlayerId);
        const targetSummary = summaries[settleModalPlayerId];
        if (!targetPlayer || !targetSummary) return null;
        const seatIdx = game.activePlayerIds.indexOf(targetPlayer.id);
        return (
          <SettlePlayerModal
            player={targetPlayer}
            summary={targetSummary}
            rounds={game.rounds}
            rules={game.rules}
            seatSuit={seatIdx >= 0 ? getSeatSuit(seatIdx) : null}
            isSubmitting={isBusy}
            onSettleAmount={handleSettleAmount}
            onSettleAll={handleSettleAllPlayer}
            onToggleCellSettle={handleToggleSingleCellSettle}
            onRenamePlayer={handleRenamePlayer}
            onClose={() => setSettleModalPlayerId(null)}
          />
        );
      })()}
    </div>
  );
}
