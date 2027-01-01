import { Clock, Flag, HardDrive, Lock, LogIn, RotateCcw, Trash2, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CreateGameInput,
  FriendsListResponse,
  GameAccessRole,
  GameResponse,
  GameState,
  GameSummary,
  GamesListResponse,
  PlayerSummary,
  RoundCell,
  RoundEntry,
  StorageBackend,
} from '../../shared/types.ts';
import {
  applyAmountSettlement,
  computePlayerSummary,
  getRoundCellEffective,
  validateRoundEntries,
} from '../../shared/scoring.ts';
import { ApiError, api } from '../lib/api.ts';
import { useAuth } from '../lib/auth.tsx';
import { getCached, isCacheFresh, patchCached, setCached } from '../lib/cache.ts';
import {
  addLocalRound,
  createLocalGame,
  deleteLocalGame,
  deleteLocalRound,
  getLocalGame,
  isLocalGameId,
  listLocalGames,
  resetLocalRounds,
  settleLocalGame,
  updateLocalGame,
  updateLocalRound,
} from '../lib/localGames.ts';
import {
  extractNukedVictims,
  getSfxMuted,
  playNukeSound,
  setSfxMuted as persistSfxMuted,
  type NukedVictim,
} from '../lib/nukeEffects.ts';
import { getSeatSuit } from '../lib/suits.ts';
import { type ThemeId } from '../lib/themes.ts';
import { useI18n } from '../lib/i18n.tsx';
import { formatDateTime, formatDuration } from '../lib/time.ts';
import { HeaderBar } from '../components/HeaderBar.tsx';
import { TableLoadingSkeleton, TopLoadingBar } from '../components/LoadingSkeleton.tsx';
import { NewGameModal } from '../components/NewGameModal.tsx';
import { ScoreboardTable } from '../components/ScoreboardTable.tsx';
import { AddRoundModal } from '../components/AddRoundModal.tsx';
import { SettlePlayerModal } from '../components/SettlePlayerModal.tsx';
import { BenchPanel } from '../components/BenchPanel.tsx';
import { AuthModal } from '../components/AuthModal.tsx';
import { FriendsModal } from '../components/FriendsModal.tsx';
import { AdminModal } from '../components/AdminModal.tsx';
import { NukeExplosionOverlay } from '../components/NukeExplosionOverlay.tsx';

function setBigTwoUrl(id: string | null, inviteToken?: string | null): void {
  try {
    if (!id) {
      window.history.replaceState({}, '', '/big-two');
      return;
    }
    const params = new URLSearchParams();
    params.set('game', id);
    if (inviteToken) params.set('invite', inviteToken);
    window.history.replaceState({}, '', `/big-two?${params.toString()}`);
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
  initialInviteToken?: string | null;
  onChangeTheme: (theme: ThemeId) => void;
  onBackToHub: () => void;
  onOpenRecords?: () => void;
}

export function BigTwoPage({
  theme,
  initialGameId,
  initialInviteToken,
  onChangeTheme,
  onBackToHub,
  onOpenRecords,
}: BigTwoPageProps) {
  const { user, isAuthLoading } = useAuth();
  const { lang, t } = useI18n();
  const [benchMinimized, setBenchMinimized] = useState<boolean>(() => getInitialBenchMinimized());

  const resolvedInitialId = useMemo(() => {
    if (initialGameId) return initialGameId;
    try {
      return new URLSearchParams(window.location.search).get('game');
    } catch {
      return null;
    }
  }, [initialGameId]);

  const initialListCache = user ? getCached<GamesListResponse>('games:list') : null;
  const initialFriendsCache = user ? getCached<FriendsListResponse>('friends:list') : null;
  const initialGameCache =
    resolvedInitialId && !isLocalGameId(resolvedInitialId)
      ? getCached<GameResponse>(`game:${resolvedInitialId}`)
      : null;
  const initialLocalGame =
    resolvedInitialId && isLocalGameId(resolvedInitialId)
      ? getLocalGame(resolvedInitialId)
      : null;

  const [backend, setBackend] = useState<StorageBackend>(
    () => initialGameCache?.storageBackend ?? initialListCache?.storageBackend ?? 'memory',
  );
  const [hostedGames, setHostedGames] = useState<GameSummary[]>(
    () => initialListCache?.hosted ?? [],
  );
  const [savedGames, setSavedGames] = useState<GameSummary[]>(() => initialListCache?.saved ?? []);
  const [localGames, setLocalGames] = useState<GameSummary[]>(() => listLocalGames());
  const [pendingFriendsCount, setPendingFriendsCount] = useState(
    () => initialFriendsCache?.incoming.length ?? 0,
  );

  const [game, setGame] = useState<GameState | null>(
    () => initialLocalGame ?? initialGameCache?.game ?? null,
  );
  const [role, setRole] = useState<GameAccessRole>(() =>
    initialLocalGame ? 'host' : (initialGameCache?.role ?? 'viewer'),
  );
  const [isSaved, setIsSaved] = useState<boolean>(() =>
    initialLocalGame ? false : (initialGameCache?.isSaved ?? false),
  );
  const [activeInviteToken, setActiveInviteToken] = useState<string | null>(
    initialInviteToken ?? null,
  );
  const [accessDenied, setAccessDenied] = useState<string | null>(null);
  const [localNotFound, setLocalNotFound] = useState(false);

  const [isInitializing, setIsInitializing] = useState<boolean>(
    () => !(initialLocalGame || initialGameCache?.game),
  );
  const [isBusy, setIsBusy] = useState(false);
  const [pendingOps, setPendingOps] = useState(0);
  const mutationVersionRef = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showNewGameModal, setShowNewGameModal] = useState(false);
  const [showAddRoundModal, setShowAddRoundModal] = useState(false);
  const [settleModalPlayerId, setSettleModalPlayerId] = useState<string | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showFriendsModal, setShowFriendsModal] = useState(false);
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [sfxMuted, setSfxMuted] = useState<boolean>(() => getSfxMuted());
  const [nukeEvent, setNukeEvent] = useState<{ id: number; victims: NukedVictim[] } | null>(null);
  const [recentNuke, setRecentNuke] = useState<{
    roundId: string;
    playerMultipliers: Record<string, 2 | 3>;
  } | null>(null);
  const recentNukeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (recentNukeTimerRef.current !== null) {
        window.clearTimeout(recentNukeTimerRef.current);
      }
    };
  }, []);

  const toggleSfx = useCallback(() => {
    setSfxMuted((prev) => {
      const next = !prev;
      persistSfxMuted(next);
      return next;
    });
  }, []);

  const triggerNukeIfNeeded = useCallback(
    (
      currentGame: GameState,
      updatedGame: GameState,
      entries: Record<string, number>,
      lastManLoserId?: string | null,
    ) => {
      const victims = extractNukedVictims(currentGame, entries, lastManLoserId);
      if (victims.length === 0) return;

      const maxTier: 2 | 3 = victims.some((v) => v.multiplier === 3) ? 3 : 2;
      playNukeSound(maxTier);
      setNukeEvent({ id: Date.now(), victims });

      const newestRound = updatedGame.rounds[updatedGame.rounds.length - 1];
      if (newestRound) {
        const playerMultipliers: Record<string, 2 | 3> = {};
        for (const victim of victims) {
          playerMultipliers[victim.playerId] = victim.multiplier;
        }
        setRecentNuke({ roundId: newestRound.id, playerMultipliers });
        if (recentNukeTimerRef.current !== null) {
          window.clearTimeout(recentNukeTimerRef.current);
        }
        recentNukeTimerRef.current = window.setTimeout(() => {
          setRecentNuke(null);
          recentNukeTimerRef.current = null;
        }, 4200);
      }
    },
    [],
  );

  const isHost = role === 'host';
  const isEnded = game?.status === 'ended';
  const isLocalGame = isLocalGameId(game?.id);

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

  const syncHostedSummary = useCallback((updated: GameState) => {
    if (isLocalGameId(updated.id)) return;
    const summary: GameSummary = {
      id: updated.id,
      title: updated.title,
      hostUserId: updated.hostUserId,
      hostName: updated.hostName,
      role: 'host',
      status: updated.status,
      startedAt: updated.startedAt,
      endedAt: updated.endedAt,
      playerNames: updated.players.map((p) => p.name),
      totalPlayers: updated.players.length,
      roundCount: updated.rounds.length,
      rules: updated.rules,
      updatedAt: updated.updatedAt,
    };
    setHostedGames((prev) => {
      const idx = prev.findIndex((g) => g.id === updated.id);
      if (idx === -1) return prev;
      const next = [...prev];
      next[idx] = summary;
      return next.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
    });
    patchCached<GamesListResponse>('games:list', (prev) => {
      const idx = prev.hosted.findIndex((g) => g.id === updated.id);
      if (idx === -1) return prev;
      const nextHosted = [...prev.hosted];
      nextHosted[idx] = summary;
      nextHosted.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
      return { ...prev, hosted: nextHosted };
    });
  }, []);

  const refreshLists = useCallback(
    async (forceFriends = false) => {
      const local = listLocalGames();
      setLocalGames(local);
      const shouldFetchFriends = Boolean(
        user && (forceFriends || !isCacheFresh('friends:list', 30_000)),
      );
      try {
        const [res, fr] = await Promise.all([
          api.listGames(),
          shouldFetchFriends ? api.listFriends().catch(() => null) : Promise.resolve(null),
        ]);
        setHostedGames(res.hosted);
        setSavedGames(res.saved);
        setBackend(res.storageBackend);
        if (!user) {
          setPendingFriendsCount(0);
        } else if (fr) {
          setPendingFriendsCount(fr.incoming.length);
        }
        return { ...res, local };
      } catch {
        return { hosted: [], saved: [], local, storageBackend: 'memory' as StorageBackend };
      }
    },
    [user],
  );

  const loadGameById = useCallback(
    async (id: string, inviteToken?: string | null) => {
      setError(null);
      setAccessDenied(null);
      setLocalNotFound(false);

      if (isLocalGameId(id)) {
        const found = getLocalGame(id);
        if (!found) {
          setGame(null);
          setLocalNotFound(true);
          return;
        }
        setGame(found);
        setRole('host');
        setIsSaved(false);
        setActiveInviteToken(null);
        setBigTwoUrl(found.id, null);
        setSettleModalPlayerId(null);
        setConfirmReset(false);
        setConfirmEnd(false);
        setConfirmDelete(false);
        return;
      }

      const cached = getCached<GameResponse>(`game:${id}`);
      if (cached) {
        setGame(cached.game);
        setRole(cached.role);
        setIsSaved(cached.isSaved);
        setBackend(cached.storageBackend);
        const keepInvite = cached.role === 'host' ? null : (inviteToken ?? null);
        setActiveInviteToken(keepInvite);
        setBigTwoUrl(cached.game.id, keepInvite);
        setSettleModalPlayerId(null);
        setConfirmReset(false);
        setConfirmEnd(false);
        setConfirmDelete(false);
      }

      setIsBusy(true);
      try {
        const res = await api.getGame(id, inviteToken);
        setGame(res.game);
        setRole(res.role);
        setIsSaved(res.isSaved);
        setBackend(res.storageBackend);
        const keepInvite = res.role === 'host' ? null : (inviteToken ?? null);
        setActiveInviteToken(keepInvite);
        setBigTwoUrl(res.game.id, keepInvite);
        setSettleModalPlayerId(null);
        setConfirmReset(false);
        setConfirmEnd(false);
        setConfirmDelete(false);
      } catch (err) {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          setGame(null);
          setAccessDenied(err.message);
        } else {
          setError(err instanceof Error ? err.message : 'Failed to load game.');
        }
      } finally {
        setIsBusy(false);
      }
    },
    [],
  );

  useEffect(() => {
    let active = true;

    async function init() {
      const urlGameId =
        initialGameId ??
        (() => {
          try {
            return new URLSearchParams(window.location.search).get('game');
          } catch {
            return null;
          }
        })();

      if (urlGameId && isLocalGameId(urlGameId)) {
        const localGame = getLocalGame(urlGameId);
        if (localGame) {
          setGame(localGame);
          setRole('host');
          setIsSaved(false);
          setActiveInviteToken(null);
          setBigTwoUrl(localGame.id, null);
        } else {
          setGame(null);
          setLocalNotFound(true);
        }
        setIsInitializing(false);
        void refreshLists();
        return;
      }

      const hasInitialCachedGame = Boolean(
        urlGameId && !isLocalGameId(urlGameId) && getCached<GameResponse>(`game:${urlGameId}`),
      );
      if (!hasInitialCachedGame) {
        setIsInitializing(true);
      }
      setAccessDenied(null);
      setLocalNotFound(false);

      try {
        if (urlGameId && !isLocalGameId(urlGameId)) {
          const [gameResResult] = await Promise.all([
            api
              .getGame(urlGameId, initialInviteToken)
              .then((res) => ({ ok: true as const, res }))
              .catch((err: unknown) => ({ ok: false as const, err })),
            refreshLists(),
          ]);
          if (!active) return;

          if (gameResResult.ok) {
            const res = gameResResult.res;
            setGame(res.game);
            setRole(res.role);
            setIsSaved(res.isSaved);
            setBackend(res.storageBackend);
            const keepInvite = res.role === 'host' ? null : (initialInviteToken ?? null);
            setActiveInviteToken(keepInvite);
            setBigTwoUrl(res.game.id, keepInvite);
            return;
          }

          const err = gameResResult.err;
          if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
            setGame(null);
            setAccessDenied(err.message);
            return;
          }
          if (!hasInitialCachedGame) {
            setError(err instanceof Error ? err.message : 'Failed to load game.');
          }
          return;
        }

        if (isAuthLoading) return;

        const lists = await refreshLists();
        if (!active) return;

        if (user) {
          const first = lists.hosted[0] ?? lists.saved[0];
          if (first) {
            const cachedFirst = getCached<GameResponse>(`game:${first.id}`);
            if (cachedFirst) {
              setGame(cachedFirst.game);
              setRole(cachedFirst.role);
              setIsSaved(cachedFirst.isSaved);
              setBackend(cachedFirst.storageBackend);
              setActiveInviteToken(null);
              setBigTwoUrl(cachedFirst.game.id, null);
              setIsInitializing(false);
            }
            const res = await api.getGame(first.id);
            if (!active) return;
            setGame(res.game);
            setRole(res.role);
            setIsSaved(res.isSaved);
            setBackend(res.storageBackend);
            setActiveInviteToken(null);
            setBigTwoUrl(res.game.id, null);
            return;
          }
        }

        const firstLocal = lists.local[0];
        if (firstLocal) {
          const localGame = getLocalGame(firstLocal.id);
          if (localGame) {
            setGame(localGame);
            setRole('host');
            setIsSaved(false);
            setActiveInviteToken(null);
            setBigTwoUrl(localGame.id, null);
            return;
          }
        }

        setGame(null);
        setBigTwoUrl(null);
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
  }, [isAuthLoading, user?.id, initialGameId, initialInviteToken, refreshLists]);

  const summaries = useMemo<Record<string, PlayerSummary>>(() => {
    if (!game) return {};
    const map: Record<string, PlayerSummary> = {};
    for (const player of game.players) {
      map[player.id] = computePlayerSummary(player.id, game.rounds, game.rules);
    }
    return map;
  }, [game]);

  async function handleCreateGame(input: CreateGameInput) {
    setError(null);
    if (!user) {
      try {
        const created = createLocalGame(input);
        setGame(created);
        setRole('host');
        setIsSaved(false);
        setActiveInviteToken(null);
        setAccessDenied(null);
        setLocalNotFound(false);
        setBigTwoUrl(created.id, null);
        setShowNewGameModal(false);
        setSettleModalPlayerId(null);
        setLocalGames(listLocalGames());
        showNotice(t.noticeCreated(created.title));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to create local game.');
      }
      return;
    }
    setIsBusy(true);
    try {
      const res = await api.createGame(input);
      setGame(res.game);
      setRole('host');
      setIsSaved(false);
      setActiveInviteToken(null);
      setBackend(res.storageBackend);
      setAccessDenied(null);
      setLocalNotFound(false);
      setBigTwoUrl(res.game.id, null);
      setShowNewGameModal(false);
      setSettleModalPlayerId(null);
      await refreshLists();
      showNotice(t.noticeCreated(res.game.title));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create game.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleRefresh() {
    if (!game) return;
    setError(null);
    if (isLocalGameId(game.id)) {
      const fresh = getLocalGame(game.id);
      setLocalGames(listLocalGames());
      if (fresh) {
        setGame(fresh);
      } else {
        setGame(null);
        setLocalNotFound(true);
      }
      return;
    }
    setIsBusy(true);
    try {
      const [gameRes] = await Promise.all([
        api.getGame(game.id, activeInviteToken),
        refreshLists(),
      ]);
      setGame(gameRes.game);
      setRole(gameRes.role);
      setIsSaved(gameRes.isSaved);
      setBackend(gameRes.storageBackend);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to refresh game.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleToggleSave() {
    if (!game) return;
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    setIsBusy(true);
    setError(null);
    try {
      if (isSaved) {
        await api.unsaveGame(game.id);
        setIsSaved(false);
        showNotice(t.noticeUnsaved);
      } else {
        const res = await api.saveGame(game.id, activeInviteToken);
        setIsSaved(res.isSaved);
        showNotice(t.noticeSaved);
      }
      void refreshLists();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update saved state.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleRotateInvite() {
    if (!game || !isHost) return;
    setIsBusy(true);
    setError(null);
    try {
      const res = await api.updateGame(game.id, { rotateInvite: true });
      setGame(res.game);
      showNotice(t.inviteRotatedNotice);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rotate invite link.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleEndSession() {
    if (!game || !isHost) return;
    setError(null);
    if (isLocalGameId(game.id)) {
      try {
        const updated = updateLocalGame(game.id, { endSession: true });
        setGame(updated);
        setLocalGames(listLocalGames());
        setConfirmEnd(false);
        showNotice(t.noticeSessionEnded);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to end session.');
      }
      return;
    }
    setIsBusy(true);
    try {
      const res = await api.updateGame(game.id, { endSession: true });
      setGame(res.game);
      syncHostedSummary(res.game);
      setConfirmEnd(false);
      showNotice(t.noticeSessionEnded);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to end session.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleReopenSession() {
    if (!game || !isHost) return;
    setError(null);
    if (isLocalGameId(game.id)) {
      try {
        const updated = updateLocalGame(game.id, { reopenSession: true });
        setGame(updated);
        setLocalGames(listLocalGames());
        showNotice(t.noticeSessionReopened);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to reopen session.');
      }
      return;
    }
    setIsBusy(true);
    try {
      const res = await api.updateGame(game.id, { reopenSession: true });
      setGame(res.game);
      syncHostedSummary(res.game);
      showNotice(t.noticeSessionReopened);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reopen session.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleAddRound(
    entries: Record<string, number>,
    tieBreak?: { lastManLoserId?: string | null; tieBreakDraw?: Record<string, string> | null },
  ): Promise<boolean> {
    if (!game) return false;
    setError(null);
    if (isLocalGameId(game.id)) {
      try {
        const updated = addLocalRound(game.id, entries, tieBreak);
        setGame(updated);
        setLocalGames(listLocalGames());
        triggerNukeIfNeeded(game, updated, entries, tieBreak?.lastManLoserId);
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to add round.');
        return false;
      }
    }

    const validationError = validateRoundEntries(entries, game.activePlayerIds);
    if (validationError) {
      setError(validationError);
      return false;
    }

    const prevGame = game;
    const now = new Date().toISOString();
    const roundEntries: Record<string, RoundCell> = {};
    for (const playerId of prevGame.activePlayerIds) {
      roundEntries[playerId] = { cards: entries[playerId], settledPoints: 0 };
    }
    const optimisticRound: RoundEntry = {
      id: `opt_${Date.now()}`,
      roundNumber: prevGame.rounds.length + 1,
      entries: roundEntries,
      ...(tieBreak?.lastManLoserId !== undefined ? { lastManLoserId: tieBreak.lastManLoserId } : {}),
      ...(tieBreak?.tieBreakDraw !== undefined ? { tieBreakDraw: tieBreak.tieBreakDraw } : {}),
      createdAt: now,
    };
    const optimisticGame: GameState = {
      ...prevGame,
      rounds: [...prevGame.rounds, optimisticRound],
      updatedAt: now,
    };

    const version = ++mutationVersionRef.current;
    setGame(optimisticGame);
    syncHostedSummary(optimisticGame);
    triggerNukeIfNeeded(prevGame, optimisticGame, entries, tieBreak?.lastManLoserId);
    setPendingOps((n) => n + 1);

    void api
      .addRound(prevGame.id, entries, tieBreak)
      .then((res) => {
        setBackend(res.storageBackend);
        syncHostedSummary(res.game);
        if (mutationVersionRef.current === version) {
          setGame(res.game);
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to add round.');
        if (mutationVersionRef.current === version) {
          setGame(prevGame);
          syncHostedSummary(prevGame);
          setCached(`game:${prevGame.id}`, {
            game: prevGame,
            role,
            isSaved,
            storageBackend: backend,
          });
        } else {
          void api.getGame(prevGame.id, activeInviteToken).then((fresh) => {
            setGame(fresh.game);
            syncHostedSummary(fresh.game);
          });
        }
      })
      .finally(() => {
        setPendingOps((n) => Math.max(0, n - 1));
      });

    return true;
  }

  async function handleUpdateRound(roundId: string, entries: Record<string, number>) {
    if (!game) return;
    setError(null);
    if (isLocalGameId(game.id)) {
      try {
        const updated = updateLocalRound(game.id, roundId, entries);
        setGame(updated);
        setLocalGames(listLocalGames());
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to update round.');
      }
      return;
    }
    setIsBusy(true);
    try {
      const res = await api.updateRound(game.id, roundId, entries);
      setGame(res.game);
      setBackend(res.storageBackend);
      syncHostedSummary(res.game);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update round.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleDeleteRound(roundId?: string) {
    if (!game) return;
    setError(null);
    if (isLocalGameId(game.id)) {
      try {
        const updated = deleteLocalRound(game.id, roundId);
        setGame(updated);
        setLocalGames(listLocalGames());
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to delete round.');
      }
      return;
    }
    if (game.rounds.length === 0) return;

    const prevGame = game;
    const filtered = roundId
      ? prevGame.rounds.filter((r) => r.id !== roundId)
      : prevGame.rounds.slice(0, -1);
    const optimisticGame: GameState = {
      ...prevGame,
      rounds: filtered.map((r, idx) => ({ ...r, roundNumber: idx + 1 })),
      updatedAt: new Date().toISOString(),
    };

    const version = ++mutationVersionRef.current;
    setGame(optimisticGame);
    syncHostedSummary(optimisticGame);
    setPendingOps((n) => n + 1);

    try {
      const res = await api.deleteRound(prevGame.id, roundId);
      setBackend(res.storageBackend);
      syncHostedSummary(res.game);
      if (mutationVersionRef.current === version) {
        setGame(res.game);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete round.');
      if (mutationVersionRef.current === version) {
        setGame(prevGame);
        syncHostedSummary(prevGame);
        setCached(`game:${prevGame.id}`, {
          game: prevGame,
          role,
          isSaved,
          storageBackend: backend,
        });
      }
    } finally {
      setPendingOps((n) => Math.max(0, n - 1));
    }
  }

  async function handleRenamePlayer(playerId: string, name: string) {
    if (!game) return;
    setError(null);
    if (isLocalGameId(game.id)) {
      try {
        const updated = updateLocalGame(game.id, { renamePlayer: { playerId, name } });
        setGame(updated);
        setLocalGames(listLocalGames());
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to rename player.');
      }
      return;
    }
    setIsBusy(true);
    try {
      const res = await api.updateGame(game.id, { renamePlayer: { playerId, name } });
      setGame(res.game);
      setBackend(res.storageBackend);
      syncHostedSummary(res.game);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rename player.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleSwapPlayer(activePlayerId: string, benchPlayerId: string) {
    if (!game) return;
    setError(null);
    if (isLocalGameId(game.id)) {
      try {
        const updated = updateLocalGame(game.id, { swapPlayer: { activePlayerId, benchPlayerId } });
        setGame(updated);
        setLocalGames(listLocalGames());
        const outName = game.players.find((p) => p.id === activePlayerId)?.name ?? '';
        const inName = game.players.find((p) => p.id === benchPlayerId)?.name ?? '';
        showNotice(t.noticeSwapped(inName, outName));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to swap players.');
      }
      return;
    }

    const seatIdx = game.activePlayerIds.indexOf(activePlayerId);
    if (seatIdx === -1 || game.activePlayerIds.includes(benchPlayerId)) return;

    const prevGame = game;
    const nextActive = [...prevGame.activePlayerIds] as [string, string, string, string];
    nextActive[seatIdx] = benchPlayerId;
    const optimisticGame: GameState = {
      ...prevGame,
      activePlayerIds: nextActive,
      updatedAt: new Date().toISOString(),
    };
    const outName = prevGame.players.find((p) => p.id === activePlayerId)?.name ?? '';
    const inName = prevGame.players.find((p) => p.id === benchPlayerId)?.name ?? '';

    const version = ++mutationVersionRef.current;
    setGame(optimisticGame);
    showNotice(t.noticeSwapped(inName, outName));
    setPendingOps((n) => n + 1);

    try {
      const res = await api.updateGame(prevGame.id, {
        swapPlayer: { activePlayerId, benchPlayerId },
      });
      setBackend(res.storageBackend);
      syncHostedSummary(res.game);
      if (mutationVersionRef.current === version) {
        setGame(res.game);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to swap players.');
      if (mutationVersionRef.current === version) {
        setGame(prevGame);
        setCached(`game:${prevGame.id}`, {
          game: prevGame,
          role,
          isSaved,
          storageBackend: backend,
        });
      }
    } finally {
      setPendingOps((n) => Math.max(0, n - 1));
    }
  }

  async function handleAddPlayer(name: string) {
    if (!game) return;
    setError(null);
    if (isLocalGameId(game.id)) {
      try {
        const updated = updateLocalGame(game.id, { addPlayer: { name } });
        setGame(updated);
        setLocalGames(listLocalGames());
        showNotice(t.noticeAdded(name));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to add player.');
      }
      return;
    }
    setIsBusy(true);
    try {
      const res = await api.updateGame(game.id, { addPlayer: { name } });
      setGame(res.game);
      setBackend(res.storageBackend);
      syncHostedSummary(res.game);
      showNotice(t.noticeAdded(name));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add player.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleSettleAmount(playerId: string, amount: number): Promise<boolean> {
    if (!game) return false;
    setError(null);
    if (isLocalGameId(game.id)) {
      try {
        const res = settleLocalGame(game.id, { mode: 'amount', playerId, amount });
        setGame(res.game);
        setLocalGames(listLocalGames());
        const name = game.players.find((p) => p.id === playerId)?.name ?? '';
        showNotice(t.noticeSettled(res.meta.settledNow, name));
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to settle amount.');
        return false;
      }
    }

    const prevGame = game;
    const settled = applyAmountSettlement(prevGame.rounds, playerId, amount, prevGame.rules);
    const optimisticGame: GameState = {
      ...prevGame,
      rounds: settled.rounds,
      updatedAt: new Date().toISOString(),
    };
    const name = prevGame.players.find((p) => p.id === playerId)?.name ?? '';

    const version = ++mutationVersionRef.current;
    setGame(optimisticGame);
    showNotice(t.noticeSettled(settled.settledNow, name));
    setPendingOps((n) => n + 1);

    void api
      .settle(prevGame.id, { mode: 'amount', playerId, amount })
      .then((res) => {
        setBackend(res.storageBackend);
        if (mutationVersionRef.current === version) {
          setGame(res.game);
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to settle amount.');
        if (mutationVersionRef.current === version) {
          setGame(prevGame);
          setCached(`game:${prevGame.id}`, {
            game: prevGame,
            role,
            isSaved,
            storageBackend: backend,
          });
        }
      })
      .finally(() => {
        setPendingOps((n) => Math.max(0, n - 1));
      });

    return true;
  }

  async function handleSettleAllPlayer(playerId: string): Promise<boolean> {
    if (!game) return false;
    setError(null);
    if (isLocalGameId(game.id)) {
      try {
        const res = settleLocalGame(game.id, { mode: 'player_all', playerId });
        setGame(res.game);
        setLocalGames(listLocalGames());
        const name = game.players.find((p) => p.id === playerId)?.name ?? '';
        showNotice(t.noticeSettledAll(res.meta.settledNow, name));
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to settle player.');
        return false;
      }
    }

    const prevGame = game;
    const unpaid = computePlayerSummary(playerId, prevGame.rounds, prevGame.rules).unpaidTotal;
    const settled = applyAmountSettlement(prevGame.rounds, playerId, unpaid, prevGame.rules);
    const optimisticGame: GameState = {
      ...prevGame,
      rounds: settled.rounds,
      updatedAt: new Date().toISOString(),
    };
    const name = prevGame.players.find((p) => p.id === playerId)?.name ?? '';

    const version = ++mutationVersionRef.current;
    setGame(optimisticGame);
    showNotice(t.noticeSettledAll(settled.settledNow, name));
    setPendingOps((n) => n + 1);

    void api
      .settle(prevGame.id, { mode: 'player_all', playerId })
      .then((res) => {
        setBackend(res.storageBackend);
        if (mutationVersionRef.current === version) {
          setGame(res.game);
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to settle player.');
        if (mutationVersionRef.current === version) {
          setGame(prevGame);
          setCached(`game:${prevGame.id}`, {
            game: prevGame,
            role,
            isSaved,
            storageBackend: backend,
          });
        }
      })
      .finally(() => {
        setPendingOps((n) => Math.max(0, n - 1));
      });

    return true;
  }

  async function handleToggleSingleCellSettle(roundId: string, playerId: string, settled: boolean) {
    if (!game) return;
    setError(null);
    if (isLocalGameId(game.id)) {
      try {
        const res = settleLocalGame(game.id, {
          mode: 'cells',
          changes: [{ roundId, playerId, settled }],
        });
        setGame(res.game);
        setLocalGames(listLocalGames());
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to update cell.');
      }
      return;
    }

    const prevGame = game;
    const nextRounds = prevGame.rounds.map((r) => {
      if (r.id !== roundId) return r;
      const cell = r.entries[playerId];
      if (!cell) return r;
      const effective = getRoundCellEffective(r, playerId, prevGame.rules);
      return {
        ...r,
        entries: {
          ...r.entries,
          [playerId]: { cards: cell.cards, settledPoints: settled ? effective : 0 },
        },
      };
    });
    const optimisticGame: GameState = {
      ...prevGame,
      rounds: nextRounds,
      updatedAt: new Date().toISOString(),
    };

    const version = ++mutationVersionRef.current;
    setGame(optimisticGame);
    setPendingOps((n) => n + 1);

    try {
      const res = await api.settle(prevGame.id, {
        mode: 'cells',
        changes: [{ roundId, playerId, settled }],
      });
      setBackend(res.storageBackend);
      if (mutationVersionRef.current === version) {
        setGame(res.game);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update cell.');
      if (mutationVersionRef.current === version) {
        setGame(prevGame);
        setCached(`game:${prevGame.id}`, {
          game: prevGame,
          role,
          isSaved,
          storageBackend: backend,
        });
      }
    } finally {
      setPendingOps((n) => Math.max(0, n - 1));
    }
  }

  async function handleResetRounds() {
    if (!game) return;
    setError(null);
    if (isLocalGameId(game.id)) {
      try {
        const updated = resetLocalRounds(game.id);
        setGame(updated);
        setLocalGames(listLocalGames());
        setConfirmReset(false);
        setSettleModalPlayerId(null);
        showNotice(t.noticeCleared);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to reset rounds.');
      }
      return;
    }
    setIsBusy(true);
    try {
      const res = await api.resetRounds(game.id);
      setGame(res.game);
      setBackend(res.storageBackend);
      syncHostedSummary(res.game);
      setConfirmReset(false);
      setSettleModalPlayerId(null);
      showNotice(t.noticeCleared);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset rounds.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleDeleteCurrentGame() {
    if (!game || !isHost) return;
    const deletedId = game.id;
    const deletedTitle = game.title;
    setError(null);

    if (isLocalGameId(deletedId)) {
      deleteLocalGame(deletedId);
    } else {
      setIsBusy(true);
      try {
        await api.deleteGame(deletedId);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to delete record.');
        return;
      } finally {
        setIsBusy(false);
      }
    }

    setConfirmDelete(false);
    setConfirmReset(false);
    setConfirmEnd(false);
    setSettleModalPlayerId(null);
    const lists = await refreshLists();
    const next = [...lists.hosted, ...lists.saved, ...lists.local].find(
      (item) => item.id !== deletedId,
    );
    if (next) {
      void loadGameById(next.id);
    } else {
      setGame(null);
      setBigTwoUrl(null);
    }
    showNotice(t.noticeTableDeleted(deletedTitle));
  }

  return (
    <div className="min-h-screen flex flex-col">
      <TopLoadingBar active={isBusy || isInitializing || pendingOps > 0} />
      <HeaderBar
        game={game}
        role={role}
        isSaved={isSaved}
        hostedGames={hostedGames}
        savedGames={savedGames}
        localGames={localGames}
        isLocalGame={isLocalGame}
        backend={backend}
        theme={theme}
        sfxMuted={sfxMuted}
        pendingFriendsCount={pendingFriendsCount}
        isLoading={isBusy}
        onBackToHub={onBackToHub}
        onChangeTheme={onChangeTheme}
        onToggleSfx={toggleSfx}
        onSelectGame={(id) => void loadGameById(id)}
        onNewGame={() => setShowNewGameModal(true)}
        onRefresh={() => void handleRefresh()}
        onToggleSave={() => void handleToggleSave()}
        onRotateInvite={() => void handleRotateInvite()}
        onOpenAuth={() => setShowAuthModal(true)}
        onOpenRecords={onOpenRecords}
        onOpenFriends={() => setShowFriendsModal(true)}
        onOpenAdmin={() => setShowAdminModal(true)}
      />

      <main className="flex-1 mx-auto w-full max-w-7xl px-2 sm:px-4 py-3 sm:py-5 space-y-3 sm:space-y-4">
        {error && !showAddRoundModal && (
          <div className="theme-danger-box toast-enter rounded-xl px-4 py-2.5 text-sm flex items-center justify-between gap-3">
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
            className="theme-panel toast-enter px-4 py-2 text-xs font-medium"
            style={{ color: 'var(--accent)', borderColor: 'var(--border-accent)' }}
          >
            {notice}
          </div>
        )}

        {isInitializing || isAuthLoading ? (
          <TableLoadingSkeleton />
        ) : accessDenied ? (
          <div className="max-w-md mx-auto my-12 theme-panel p-6 text-center space-y-4">
            <Lock className="w-8 h-8 mx-auto" style={{ color: 'var(--accent)' }} />
            <h2
              className="font-display text-xl font-bold"
              style={{ color: 'var(--text-primary)' }}
            >
              {t.privateTableTitle}
            </h2>
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              {t.privateTableHint}
            </p>
            <div className="flex items-center justify-center gap-2 pt-2">
              {!user && (
                <button
                  type="button"
                  onClick={() => setShowAuthModal(true)}
                  className="theme-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  {t.signIn}
                </button>
              )}
              <button
                type="button"
                onClick={onBackToHub}
                className="theme-btn-secondary rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
              >
                {t.backToHub}
              </button>
            </div>
          </div>
        ) : localNotFound ? (
          <div className="max-w-md mx-auto my-12 theme-panel p-6 text-center space-y-4">
            <HardDrive className="w-8 h-8 mx-auto" style={{ color: 'var(--accent)' }} />
            <h2
              className="font-display text-xl font-bold"
              style={{ color: 'var(--text-primary)' }}
            >
              {t.localTableNotFoundTitle}
            </h2>
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              {t.localTableNotFoundHint}
            </p>
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setLocalNotFound(false);
                  setShowNewGameModal(true);
                }}
                className="theme-btn-primary rounded-xl px-4 py-2 text-sm font-bold cursor-pointer"
              >
                {t.startNewLocalTable}
              </button>
              <button
                type="button"
                onClick={onBackToHub}
                className="theme-btn-secondary rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
              >
                {t.backToHub}
              </button>
            </div>
          </div>
        ) : !game ? (
          <NewGameModal
            mode="card"
            isLocalMode={!user}
            isSubmitting={isBusy}
            onCreate={handleCreateGame}
          />
        ) : (
          <div
            key={game.id}
            className={`page-enter grid grid-cols-1 gap-4 items-start ${
              benchMinimized ? 'lg:grid-cols-[1fr_auto]' : 'lg:grid-cols-[1fr_290px]'
            }`}
          >
            <div className="space-y-3 min-w-0">
              {/* Session Status & Time Banner */}
              <div className="theme-panel px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-3 flex-wrap text-xs tabular-nums">
                  <span
                    className="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                    style={
                      isEnded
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
                    {isEnded ? t.statusEnded : t.statusLive}
                  </span>

                  <span
                    className="inline-flex items-center gap-1"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <Clock className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                    {t.startedAtLabel}: {formatDateTime(game.startedAt, lang)}
                  </span>

                  {isEnded && game.endedAt && (
                    <>
                      <span style={{ color: 'var(--text-secondary)' }}>
                        → {t.endedAtLabel}: {formatDateTime(game.endedAt, lang)}
                      </span>
                      <span
                        className="font-bold"
                        style={{ color: 'var(--accent)' }}
                      >
                        ({t.durationLabel}: {formatDuration(game.startedAt, game.endedAt, lang)})
                      </span>
                    </>
                  )}

                  {!isHost && game.hostName && (
                    <span style={{ color: 'var(--text-muted)' }}>
                      · {t.hostLabel(game.hostName)}
                    </span>
                  )}
                </div>

                {/* Host Controls */}
                {isHost && (
                  <div className="flex items-center gap-2 flex-wrap">
                    {!isEnded && game.rounds.length > 0 && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDeleteRound()}
                        className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium disabled:opacity-40 cursor-pointer"
                      >
                        <Undo2 className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                        {t.undoLast}
                      </button>
                    )}

                    {!isEnded && game.rounds.length > 0 && (
                      confirmReset ? (
                        <div className="theme-danger-box inline-flex items-center gap-1 rounded-lg px-2 py-1">
                          <span className="text-[11px]">{t.confirmResetPrompt}</span>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={handleResetRounds}
                            className="rounded bg-rose-600 hover:bg-rose-500 px-1.5 py-0.5 text-[11px] font-bold text-white cursor-pointer"
                          >
                            {t.yes}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmReset(false)}
                            className="theme-btn-secondary rounded px-1.5 py-0.5 text-[11px] cursor-pointer"
                          >
                            {t.no}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setConfirmEnd(false);
                            setConfirmDelete(false);
                            setConfirmReset(true);
                          }}
                          className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                          {t.resetRounds}
                        </button>
                      )
                    )}

                    {isEnded ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleReopenSession()}
                        className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                        {t.reopenSessionBtn}
                      </button>
                    ) : confirmEnd ? (
                      <div className="theme-danger-box inline-flex items-center gap-1 rounded-lg px-2 py-1">
                        <span className="text-[11px]">{t.confirmEndSession}</span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleEndSession()}
                          className="rounded bg-rose-600 hover:bg-rose-500 px-1.5 py-0.5 text-[11px] font-bold text-white cursor-pointer"
                        >
                          {t.yes}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmEnd(false)}
                          className="theme-btn-secondary rounded px-1.5 py-0.5 text-[11px] cursor-pointer"
                        >
                          {t.no}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setConfirmReset(false);
                          setConfirmDelete(false);
                          setConfirmEnd(true);
                        }}
                        className="theme-btn-primary inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-bold cursor-pointer"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        {t.endSessionBtn}
                      </button>
                    )}

                    {confirmDelete ? (
                      <div className="theme-danger-box inline-flex items-center gap-1 rounded-lg px-2 py-1">
                        <span className="text-[11px]">{t.confirmDeleteTableShort}</span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeleteCurrentGame()}
                          className="rounded bg-rose-600 hover:bg-rose-500 px-1.5 py-0.5 text-[11px] font-bold text-white cursor-pointer disabled:opacity-50"
                        >
                          {t.yes}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDelete(false)}
                          className="theme-btn-secondary rounded px-1.5 py-0.5 text-[11px] cursor-pointer"
                        >
                          {t.no}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setConfirmReset(false);
                          setConfirmEnd(false);
                          setConfirmDelete(true);
                        }}
                        className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer disabled:opacity-40"
                        title={t.confirmDeleteTable}
                      >
                        <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                        {t.deleteTableBtn}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {isLocalGame && (
                <div
                  className="rounded-xl px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2"
                  style={{
                    background: 'var(--surface-subtle)',
                    border: '1px dashed var(--border-panel)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <HardDrive className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                    {t.localModeBanner}
                  </span>
                  {!user && (
                    <button
                      type="button"
                      onClick={() => setShowAuthModal(true)}
                      className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                    >
                      <LogIn className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                      {t.localModeBannerCta}
                    </button>
                  )}
                </div>
              )}

              {isEnded && (
                <div
                  className="rounded-xl px-4 py-2 text-xs"
                  style={{
                    background: 'var(--accent-soft)',
                    border: '1px solid var(--border-accent)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <strong className="font-bold">{t.sessionEndedBanner}</strong> — {t.sessionEndedHint}
                </div>
              )}

              <ScoreboardTable
                game={game}
                summaries={summaries}
                readOnly={!isHost}
                roundsLocked={Boolean(isEnded)}
                isBusy={isBusy}
                recentNuke={recentNuke}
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
              readOnly={!isHost}
              roundsLocked={Boolean(isEnded)}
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
          isLocalMode={!user}
          isSubmitting={isBusy}
          onCreate={handleCreateGame}
          onCancel={() => setShowNewGameModal(false)}
        />
      )}

      {showAddRoundModal && game && isHost && !isEnded && (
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

      {settleModalPlayerId && game && isHost && (() => {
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

      {showAuthModal && (
        <AuthModal onClose={() => setShowAuthModal(false)} />
      )}

      {showFriendsModal && (
        <FriendsModal
          onOpenGame={(gameId) => void loadGameById(gameId)}
          onPendingCountChange={setPendingFriendsCount}
          onClose={() => setShowFriendsModal(false)}
        />
      )}

      {showAdminModal && (
        <AdminModal onClose={() => setShowAdminModal(false)} />
      )}

      {nukeEvent && (
        <NukeExplosionOverlay
          key={nukeEvent.id}
          victims={nukeEvent.victims}
          onDone={() => setNukeEvent(null)}
        />
      )}
    </div>
  );
}
