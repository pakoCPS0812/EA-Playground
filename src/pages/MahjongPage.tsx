import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Check,
  ClipboardList,
  Clock,
  Copy,
  Database,
  Flag,
  HardDrive,
  Lock,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Server,
  Shield,
  TableProperties,
  Trash2,
  Undo2,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  WIND_LABEL_EN,
  WIND_LABEL_ZH,
  WIND_ORDER,
  computeDealerStateAfterHands,
  computeMahjongHandDeltas,
  computeMahjongStats,
  getActiveMahjongPlayers,
  getStartingScore,
  normalizeMahjongGame,
  validateMahjongHandInput,
  type AddMahjongHandInput,
  type CreateMahjongInput,
  type MahjongGameResponse,
  type MahjongGameState,
  type MahjongGameSummary,
  type MahjongHand,
  type MahjongListResponse,
} from '../../shared/mahjong.ts';
import type { FriendsListResponse, GameAccessRole, StorageBackend } from '../../shared/types.ts';
import { ApiError, api } from '../lib/api.ts';
import { useAuth } from '../lib/auth.tsx';
import { getCached, isCacheFresh, patchCached, setCached } from '../lib/cache.ts';
import { useI18n } from '../lib/i18n.tsx';
import {
  createLocalMahjongGame,
  deleteLocalMahjongGame,
  getLocalMahjongGame,
  isLocalMahjongId,
  listLocalMahjongGames,
  patchLocalMahjongGame,
} from '../lib/localMahjong.ts';
import { getSfxMuted, playNukeSound, setSfxMuted as persistSfxMuted } from '../lib/nukeEffects.ts';
import { type ThemeId } from '../lib/themes.ts';
import { formatDateTime, formatDuration } from '../lib/time.ts';
import { AddMahjongHandModal } from '../components/AddMahjongHandModal.tsx';
import { AdminModal } from '../components/AdminModal.tsx';
import { AuthModal } from '../components/AuthModal.tsx';
import { FriendsModal } from '../components/FriendsModal.tsx';
import { TableLoadingSkeleton, TopLoadingBar } from '../components/LoadingSkeleton.tsx';
import { MahjongBenchPanel } from '../components/MahjongBenchPanel.tsx';
import { MahjongPayoutPreview } from '../components/MahjongPayoutPreview.tsx';
import { MahjongScoreboardTable } from '../components/MahjongScoreboardTable.tsx';
import { NewMahjongModal } from '../components/NewMahjongModal.tsx';
import { ThemePicker } from '../components/ThemePicker.tsx';

function setMahjongUrl(id: string | null, inviteToken?: string | null): void {
  try {
    if (!id) {
      window.history.replaceState({}, '', '/mahjong');
      return;
    }
    const params = new URLSearchParams({ game: id });
    if (inviteToken) params.set('invite', inviteToken);
    window.history.replaceState({}, '', `/mahjong?${params.toString()}`);
  } catch {
    // Ignore history API restrictions.
  }
}

interface MahjongPageProps {
  theme: ThemeId;
  initialGameId?: string | null;
  initialInviteToken?: string | null;
  onChangeTheme: (theme: ThemeId) => void;
  onBackToHub: () => void;
  onOpenRecords?: () => void;
  onOpenBigTwoGame?: (gameId: string) => void;
}

export function MahjongPage({
  theme,
  initialGameId,
  initialInviteToken,
  onChangeTheme,
  onBackToHub,
  onOpenRecords,
  onOpenBigTwoGame,
}: MahjongPageProps) {
  const { user, isAuthLoading, logout } = useAuth();
  const { lang, setLang, t } = useI18n();

  const resolvedInitialId = useMemo(() => {
    if (initialGameId) return initialGameId;
    try {
      return new URLSearchParams(window.location.search).get('game');
    } catch {
      return null;
    }
  }, [initialGameId]);

  const initialListCache = user ? getCached<MahjongListResponse>('mahjong:list') : null;
  const initialFriendsCache = user ? getCached<FriendsListResponse>('friends:list') : null;
  const initialGameCache =
    resolvedInitialId && !isLocalMahjongId(resolvedInitialId)
      ? getCached<MahjongGameResponse>(`mahjong:${resolvedInitialId}`)
      : null;
  const initialLocalGame =
    resolvedInitialId && isLocalMahjongId(resolvedInitialId)
      ? getLocalMahjongGame(resolvedInitialId)
      : null;

  const [backend, setBackend] = useState<StorageBackend>(
    () => initialGameCache?.storageBackend ?? initialListCache?.storageBackend ?? 'memory',
  );
  const [hostedGames, setHostedGames] = useState<MahjongGameSummary[]>(
    () => initialListCache?.hosted ?? [],
  );
  const [savedGames, setSavedGames] = useState<MahjongGameSummary[]>(
    () => initialListCache?.saved ?? [],
  );
  const [localGames, setLocalGames] = useState<MahjongGameSummary[]>(() => listLocalMahjongGames());
  const [pendingFriendsCount, setPendingFriendsCount] = useState(
    () => initialFriendsCache?.incoming.length ?? 0,
  );

  const [game, setGame] = useState<MahjongGameState | null>(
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
  const [sfxMuted, setSfxMuted] = useState<boolean>(() => getSfxMuted());

  const [showNewModal, setShowNewModal] = useState(false);
  const [showAddHandModal, setShowAddHandModal] = useState(false);
  const [showPayoutModal, setShowPayoutModal] = useState(false);
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [seatNameDraft, setSeatNameDraft] = useState('');
  const [benchMinimized, setBenchMinimized] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('mahjong:benchMinimized') === 'true';
    } catch {
      return false;
    }
  });
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showFriendsModal, setShowFriendsModal] = useState(false);
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const shareMenuRef = useRef<HTMLDivElement>(null);

  const isHost = role === 'host';
  const isEnded = game?.status === 'ended';
  const isLocalGame = isLocalMahjongId(game?.id);
  const allSwitchable = [...hostedGames, ...savedGames, ...localGames];

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 2800);
  }, []);

  useEffect(() => {
    if (!shareOpen) return;
    function onOutside(e: PointerEvent) {
      if (shareMenuRef.current && !shareMenuRef.current.contains(e.target as Node)) {
        setShareOpen(false);
      }
    }
    window.addEventListener('pointerdown', onOutside);
    return () => window.removeEventListener('pointerdown', onOutside);
  }, [shareOpen]);

  const toggleSfx = useCallback(() => {
    setSfxMuted((prev) => {
      const next = !prev;
      persistSfxMuted(next);
      return next;
    });
  }, []);

  const syncHostedSummary = useCallback((updated: MahjongGameState) => {
    if (isLocalMahjongId(updated.id)) return;
    const summary: MahjongGameSummary = {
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
      handCount: updated.hands.length,
      rules: updated.rules,
      prevailingWind: updated.prevailingWind,
      updatedAt: updated.updatedAt,
    };
    setHostedGames((prev) => {
      const idx = prev.findIndex((g) => g.id === updated.id);
      if (idx === -1) return prev;
      const next = [...prev];
      next[idx] = summary;
      return next.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
    });
    patchCached<MahjongListResponse>('mahjong:list', (prev) => {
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
      const local = listLocalMahjongGames();
      setLocalGames(local);
      const shouldFetchFriends = Boolean(
        user && (forceFriends || !isCacheFresh('friends:list', 30_000)),
      );
      try {
        const [res, fr] = await Promise.all([
          api.mahjongList(),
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

  const loadGameById = useCallback(async (id: string, inviteToken?: string | null) => {
    setError(null);
    setAccessDenied(null);
    setLocalNotFound(false);

    if (isLocalMahjongId(id)) {
      const found = getLocalMahjongGame(id);
      if (!found) {
        setGame(null);
        setLocalNotFound(true);
        return;
      }
      setGame(found);
      setRole('host');
      setIsSaved(false);
      setActiveInviteToken(null);
      setMahjongUrl(found.id, null);
      setConfirmReset(false);
      setConfirmEnd(false);
      setConfirmDelete(false);
      return;
    }

    const cached = getCached<MahjongGameResponse>(`mahjong:${id}`);
    if (cached) {
      setGame(cached.game);
      setRole(cached.role);
      setIsSaved(cached.isSaved);
      setBackend(cached.storageBackend);
      const keepInvite = cached.role === 'host' ? null : (inviteToken ?? null);
      setActiveInviteToken(keepInvite);
      setMahjongUrl(cached.game.id, keepInvite);
      setConfirmReset(false);
      setConfirmEnd(false);
      setConfirmDelete(false);
    }

    setIsBusy(true);
    try {
      const res = await api.mahjongGet(id, inviteToken);
      setGame(res.game);
      setRole(res.role);
      setIsSaved(res.isSaved);
      setBackend(res.storageBackend);
      const keepInvite = res.role === 'host' ? null : (inviteToken ?? null);
      setActiveInviteToken(keepInvite);
      setMahjongUrl(res.game.id, keepInvite);
      setConfirmReset(false);
      setConfirmEnd(false);
      setConfirmDelete(false);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setGame(null);
        setAccessDenied(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load Mahjong table.');
      }
    } finally {
      setIsBusy(false);
    }
  }, []);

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

      if (urlGameId && isLocalMahjongId(urlGameId)) {
        const localGame = getLocalMahjongGame(urlGameId);
        if (localGame) {
          setGame(localGame);
          setRole('host');
          setIsSaved(false);
          setActiveInviteToken(null);
          setMahjongUrl(localGame.id, null);
        } else {
          setGame(null);
          setLocalNotFound(true);
        }
        setIsInitializing(false);
        void refreshLists();
        return;
      }

      const hasInitialCached = Boolean(
        urlGameId &&
          !isLocalMahjongId(urlGameId) &&
          getCached<MahjongGameResponse>(`mahjong:${urlGameId}`),
      );
      if (!hasInitialCached) {
        setIsInitializing(true);
      }
      setAccessDenied(null);
      setLocalNotFound(false);

      try {
        if (urlGameId && !isLocalMahjongId(urlGameId)) {
          const [gameResResult] = await Promise.all([
            api
              .mahjongGet(urlGameId, initialInviteToken)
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
            setMahjongUrl(res.game.id, keepInvite);
            return;
          }

          const err = gameResResult.err;
          if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
            setGame(null);
            setAccessDenied(err.message);
            return;
          }
          if (!hasInitialCached) {
            setError(err instanceof Error ? err.message : 'Failed to load Mahjong table.');
          }
          return;
        }

        if (isAuthLoading) return;

        const lists = await refreshLists();
        if (!active) return;

        if (user) {
          const first = lists.hosted[0] ?? lists.saved[0];
          if (first) {
            const cachedFirst = getCached<MahjongGameResponse>(`mahjong:${first.id}`);
            if (cachedFirst) {
              setGame(cachedFirst.game);
              setRole(cachedFirst.role);
              setIsSaved(cachedFirst.isSaved);
              setBackend(cachedFirst.storageBackend);
              setActiveInviteToken(null);
              setMahjongUrl(cachedFirst.game.id, null);
              setIsInitializing(false);
            }
            const res = await api.mahjongGet(first.id);
            if (!active) return;
            setGame(res.game);
            setRole(res.role);
            setIsSaved(res.isSaved);
            setBackend(res.storageBackend);
            setActiveInviteToken(null);
            setMahjongUrl(res.game.id, null);
            return;
          }
        }

        const firstLocal = lists.local[0];
        if (firstLocal) {
          const localGame = getLocalMahjongGame(firstLocal.id);
          if (localGame) {
            setGame(localGame);
            setRole('host');
            setIsSaved(false);
            setActiveInviteToken(null);
            setMahjongUrl(localGame.id, null);
            return;
          }
        }

        setGame(null);
        setMahjongUrl(null);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to initialize Mahjong.');
      } finally {
        if (active) setIsInitializing(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [isAuthLoading, user?.id, initialGameId, initialInviteToken, refreshLists]);

  async function handleCreateGame(input: CreateMahjongInput) {
    setError(null);
    if (!user) {
      try {
        const created = createLocalMahjongGame(input);
        setGame(created);
        setRole('host');
        setIsSaved(false);
        setActiveInviteToken(null);
        setLocalNotFound(false);
        setShowNewModal(false);
        setMahjongUrl(created.id, null);
        setLocalGames(listLocalMahjongGames());
        showNotice(t.noticeCreated(created.title));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to create local table.');
      }
      return;
    }

    setIsBusy(true);
    try {
      const res = await api.mahjongCreate(input);
      setGame(res.game);
      setRole('host');
      setIsSaved(false);
      setActiveInviteToken(null);
      setBackend(res.storageBackend);
      setLocalNotFound(false);
      setShowNewModal(false);
      setMahjongUrl(res.game.id, null);
      void refreshLists();
      showNotice(t.noticeCreated(res.game.title));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create Mahjong table.');
    } finally {
      setIsBusy(false);
    }
  }

  async function applyLocalOrCloudPatch(
    patch: Parameters<typeof api.mahjongPatch>[1],
  ): Promise<MahjongGameState | null> {
    if (!game) return null;
    setError(null);
    if (isLocalMahjongId(game.id)) {
      if (patch.action === 'save' || patch.action === 'unsave' || patch.action === 'rotateInvite') {
        return game;
      }
      try {
        const updated = patchLocalMahjongGame(game.id, patch);
        setGame(updated);
        setLocalGames(listLocalMahjongGames());
        return updated;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to update local table.');
        return null;
      }
    }

    setIsBusy(true);
    try {
      const res = (await api.mahjongPatch(game.id, patch)) as MahjongGameResponse;
      if ('game' in res) {
        setGame(res.game);
        setBackend(res.storageBackend);
        syncHostedSummary(res.game);
        return res.game;
      }
      return game;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update table.');
      return null;
    } finally {
      setIsBusy(false);
    }
  }

  async function handleAddHand(hand: AddMahjongHandInput): Promise<boolean> {
    if (!game) return false;
    setError(null);
    if (isLocalMahjongId(game.id)) {
      const updated = await applyLocalOrCloudPatch({ action: 'addHand', hand });
      if (!updated) return false;
      if (hand.winType !== 'draw' && hand.winType !== 'false_win' && hand.fan >= updated.rules.maxFan) {
        playNukeSound(3);
        const winner = updated.players.find((p) => p.id === hand.winnerId);
        if (winner) showNotice(t.mj.limitAlert(winner.name, hand.fan));
      }
      return true;
    }

    const active = getActiveMahjongPlayers(game);
    const validationErr = validateMahjongHandInput(active, hand, game.rules);
    if (validationErr) {
      setError(validationErr);
      return false;
    }

    const prevGame = game;
    const now = new Date().toISOString();
    const deltas = computeMahjongHandDeltas(active, hand, prevGame.rules);
    const isWin = hand.winType !== 'draw' && hand.winType !== 'false_win';
    const winnerId = isWin ? hand.winnerId : null;
    const winnerSeat = winnerId
      ? (active.find((p) => p.id === winnerId)?.seatIndex ?? null)
      : null;

    const newHand: MahjongHand = {
      id: `opt_${Date.now()}`,
      handNumber: prevGame.hands.length + 1,
      prevailingWind: prevGame.prevailingWind,
      dealerSeat: prevGame.dealerSeat,
      dealerStreak: prevGame.dealerStreak,
      winType: hand.winType,
      fan: hand.winType === 'draw' ? 0 : hand.fan,
      winnerId,
      winnerSeat,
      loserId:
        hand.winType === 'discard' ||
        hand.winType === 'bao_self_draw' ||
        hand.winType === 'false_win'
          ? hand.loserId
          : null,
      ...(hand.note?.trim() ? { note: hand.note.trim().slice(0, 60) } : {}),
      deltas,
      createdAt: now,
    };
    const nextHands = [...prevGame.hands, newHand];
    const dealerState = computeDealerStateAfterHands(prevGame.players, nextHands, prevGame.rules);
    const optimisticGame: MahjongGameState = {
      ...prevGame,
      hands: nextHands,
      ...dealerState,
      updatedAt: now,
    };

    const version = ++mutationVersionRef.current;
    setGame(optimisticGame);
    syncHostedSummary(optimisticGame);
    if (hand.winType !== 'draw' && hand.winType !== 'false_win' && hand.fan >= prevGame.rules.maxFan) {
      playNukeSound(3);
      const winner = prevGame.players.find((p) => p.id === hand.winnerId);
      if (winner) showNotice(t.mj.limitAlert(winner.name, hand.fan));
    }
    setPendingOps((n) => n + 1);

    void api
      .mahjongPatch(prevGame.id, { action: 'addHand', hand })
      .then((res) => {
        if ('game' in res) {
          setBackend(res.storageBackend as StorageBackend);
          syncHostedSummary(res.game);
          if (mutationVersionRef.current === version) {
            setGame(res.game);
          }
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to record hand.');
        if (mutationVersionRef.current === version) {
          setGame(prevGame);
          syncHostedSummary(prevGame);
          setCached(`mahjong:${prevGame.id}`, {
            game: prevGame,
            role,
            isSaved,
            storageBackend: backend,
          });
        } else {
          void api.mahjongGet(prevGame.id, activeInviteToken).then((fresh) => {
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

  async function handleDeleteHand(handId?: string) {
    if (!game) return;
    setError(null);
    if (isLocalMahjongId(game.id)) {
      await applyLocalOrCloudPatch({ action: 'deleteHand', handId });
      return;
    }
    if (game.hands.length === 0) return;

    const prevGame = game;
    const filtered = handId
      ? prevGame.hands.filter((h) => h.id !== handId)
      : prevGame.hands.slice(0, -1);
    const renumbered = filtered.map((h, idx) => ({ ...h, handNumber: idx + 1 }));
    const dealerState = computeDealerStateAfterHands(prevGame.players, renumbered, prevGame.rules);
    const optimisticGame: MahjongGameState = {
      ...prevGame,
      hands: renumbered,
      ...dealerState,
      updatedAt: new Date().toISOString(),
    };

    const version = ++mutationVersionRef.current;
    setGame(optimisticGame);
    syncHostedSummary(optimisticGame);
    setPendingOps((n) => n + 1);

    try {
      const res = await api.mahjongPatch(prevGame.id, { action: 'deleteHand', handId });
      if ('game' in res) {
        setBackend(res.storageBackend as StorageBackend);
        syncHostedSummary(res.game);
        if (mutationVersionRef.current === version) {
          setGame(res.game);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete hand.');
      if (mutationVersionRef.current === version) {
        setGame(prevGame);
        syncHostedSummary(prevGame);
        setCached(`mahjong:${prevGame.id}`, {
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

  async function handleCopyInvite() {
    if (!game || !game.inviteToken) return;
    try {
      const url = new URL(`${window.location.origin}/mahjong`);
      url.searchParams.set('game', game.id);
      url.searchParams.set('invite', game.inviteToken);
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures.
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
        await api.mahjongPatch(game.id, { action: 'unsave' });
        setIsSaved(false);
        showNotice(t.noticeUnsaved);
      } else {
        await api.mahjongPatch(game.id, { action: 'save', inviteToken: activeInviteToken });
        setIsSaved(true);
        showNotice(t.noticeSaved);
      }
      void refreshLists();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update saved state.');
    } finally {
      setIsBusy(false);
    }
  }

  const toggleBenchMinimize = useCallback(() => {
    setBenchMinimized((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('mahjong:benchMinimized', String(next));
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  }, []);

  async function handleSwapPlayer(activePlayerId: string, benchPlayerId: string) {
    if (!game) return;
    const inName = game.players.find((p) => p.id === benchPlayerId)?.name ?? '';
    const outName = game.players.find((p) => p.id === activePlayerId)?.name ?? '';

    if (isLocalMahjongId(game.id)) {
      const updated = await applyLocalOrCloudPatch({
        action: 'swapPlayer',
        activePlayerId,
        benchPlayerId,
      });
      if (updated) {
        showNotice(t.noticeSwapped(inName, outName));
      }
      return;
    }

    const seatIdx = game.activePlayerIds.indexOf(activePlayerId);
    if (seatIdx === -1 || game.activePlayerIds.includes(benchPlayerId)) return;

    const prevGame = game;
    const nextActive = [...prevGame.activePlayerIds] as [string, string, string, string];
    nextActive[seatIdx] = benchPlayerId;
    const optimisticGame = normalizeMahjongGame({
      ...prevGame,
      activePlayerIds: nextActive,
      updatedAt: new Date().toISOString(),
    });

    const version = ++mutationVersionRef.current;
    setGame(optimisticGame);
    showNotice(t.noticeSwapped(inName, outName));
    setPendingOps((n) => n + 1);

    try {
      const res = await api.mahjongPatch(prevGame.id, {
        action: 'swapPlayer',
        activePlayerId,
        benchPlayerId,
      });
      if ('game' in res) {
        setBackend(res.storageBackend as StorageBackend);
        syncHostedSummary(res.game);
        if (mutationVersionRef.current === version) {
          setGame(res.game);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to swap players.');
      if (mutationVersionRef.current === version) {
        setGame(prevGame);
        setCached(`mahjong:${prevGame.id}`, {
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
    const updated = await applyLocalOrCloudPatch({ action: 'addPlayer', name });
    if (updated) {
      showNotice(t.noticeAdded(name));
    }
  }

  async function handleDeleteCurrentGame() {
    if (!game || !isHost) return;
    const deletedId = game.id;
    const deletedTitle = game.title;
    setError(null);

    if (isLocalMahjongId(deletedId)) {
      deleteLocalMahjongGame(deletedId);
    } else {
      setIsBusy(true);
      try {
        await api.mahjongDelete(deletedId);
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
    setEditingPlayerId(null);
    const lists = await refreshLists();
    const next = [...lists.hosted, ...lists.saved, ...lists.local].find(
      (item) => item.id !== deletedId,
    );
    if (next) {
      void loadGameById(next.id);
    } else {
      setGame(null);
      setMahjongUrl(null);
    }
    showNotice(t.noticeTableDeleted(deletedTitle));
  }

  const windLabel = (wind: (typeof WIND_ORDER)[number]) =>
    lang === 'zh' ? WIND_LABEL_ZH[wind] : WIND_LABEL_EN[wind];

  const activePlayers = game ? getActiveMahjongPlayers(game) : [];
  const stats = game ? computeMahjongStats(game) : {};
  const editingPlayer =
    editingPlayerId && game ? (game.players.find((p) => p.id === editingPlayerId) ?? null) : null;
  const editingSeatIdx =
    editingPlayer && game ? game.activePlayerIds.indexOf(editingPlayer.id) : -1;
  const dealerPlayer = activePlayers[game?.dealerSeat ?? 0];

  return (
    <div className="min-h-screen flex flex-col">
      <TopLoadingBar active={isBusy || isInitializing || pendingOps > 0} />
      <header className="theme-header backdrop-blur sticky top-0 z-20 shadow-md">
        <div className="mx-auto max-w-7xl px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBackToHub}
              className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold shrink-0 cursor-pointer"
              title={t.backToHubTitle}
            >
              <ArrowLeft className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              <span className="hidden sm:inline">{t.backToHub}</span>
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h1
                  className="font-display text-base font-bold tracking-wide truncate"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {t.mj.title}
                </h1>
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium"
                  style={{
                    background: 'var(--accent-soft)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-panel)',
                  }}
                >
                  {isLocalGame ? (
                    <HardDrive className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                  ) : backend === 'upstash' ? (
                    <Database className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                  ) : (
                    <Server className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                  )}
                  {isLocalGame
                    ? t.storageLocal
                    : backend === 'upstash'
                      ? t.storageUpstash
                      : t.storageMemory}
                </span>
                {game && (
                  <span
                    className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                    style={{
                      background: isHost ? 'var(--accent-soft)' : 'var(--surface-control)',
                      color: isHost ? 'var(--accent)' : 'var(--text-secondary)',
                      border: isHost
                        ? '1px solid var(--border-accent)'
                        : '1px solid var(--border-subtle)',
                    }}
                  >
                    {isHost ? t.roleHostBadge : t.roleViewerBadge}
                  </span>
                )}
              </div>
              {game && (
                <p className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  {game.title} ·{' '}
                  {t.mj.formatSummary(
                    game.rules.preset === 'half_spicy' ? t.mj.halfSpicy : t.mj.fullSpicy,
                    game.rules.shooterRule === 'full_shooter' ? t.mj.fullShooter : t.mj.halfShooter,
                    game.rules.minFan,
                    game.rules.maxFan,
                  )}{' '}
                  · {game.players.length}
                  {lang === 'zh' ? '人' : 'p'} · {t.mj.handCountMeta(game.hands.length)}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {/* Language Switcher */}
            <div
              className="inline-flex items-center rounded-lg overflow-hidden"
              style={{
                background: 'var(--surface-control)',
                border: '1px solid var(--border-panel)',
              }}
            >
              <button
                type="button"
                onClick={() => setLang('zh')}
                className="px-2 py-1.5 text-xs font-bold cursor-pointer"
                style={
                  lang === 'zh'
                    ? { background: 'var(--cta-bg)', color: 'var(--cta-text)' }
                    : { color: 'var(--text-secondary)' }
                }
              >
                中
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className="px-2 py-1.5 text-xs font-bold cursor-pointer"
                style={
                  lang === 'en'
                    ? { background: 'var(--cta-bg)', color: 'var(--cta-text)' }
                    : { color: 'var(--text-secondary)' }
                }
              >
                EN
              </button>
            </div>

            <ThemePicker theme={theme} onChangeTheme={onChangeTheme} labelBreakpoint="md" />

            <button
              type="button"
              onClick={toggleSfx}
              className="theme-btn-secondary inline-flex items-center justify-center rounded-lg px-2 py-1.5 cursor-pointer"
              title={sfxMuted ? t.sfxOffTitle : t.sfxOnTitle}
            >
              {sfxMuted ? (
                <VolumeX className="w-3.5 h-3.5 opacity-60" style={{ color: 'var(--text-secondary)' }} />
              ) : (
                <Volume2 className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              )}
            </button>

            {allSwitchable.length > 0 && (
              <select
                value={game && allSwitchable.some((g) => g.id === game.id) ? game.id : ''}
                onChange={(e) => {
                  if (e.target.value) void loadGameById(e.target.value);
                }}
                className="theme-input rounded-lg text-xs px-2 py-1.5 max-w-[140px]"
              >
                {hostedGames.length > 0 && (
                  <optgroup label={t.hostedTablesTitle}>
                    {hostedGames.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title} ({t.mj.handCountMeta(item.handCount)})
                      </option>
                    ))}
                  </optgroup>
                )}
                {savedGames.length > 0 && (
                  <optgroup label={t.savedTablesTitle}>
                    {savedGames.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title} ({t.mj.handCountMeta(item.handCount)})
                      </option>
                    ))}
                  </optgroup>
                )}
                {localGames.length > 0 && (
                  <optgroup label={t.localTablesTitle}>
                    {localGames.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title} ({t.mj.handCountMeta(item.handCount)})
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            )}

            {game && isHost && !isLocalGame && (
              <div className="relative" ref={shareMenuRef}>
                <button
                  type="button"
                  onClick={() => setShareOpen((prev) => !prev)}
                  className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5" style={{ color: 'var(--winner-text)' }} />
                  ) : (
                    <Copy className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  )}
                  <span className="hidden lg:inline">{copied ? t.copied : t.share}</span>
                </button>
                {shareOpen && (
                  <div className="theme-popover absolute right-0 top-full mt-2 w-60 rounded-xl p-2 z-40 space-y-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        void handleCopyInvite();
                        setShareOpen(false);
                      }}
                      className="theme-btn-primary w-full inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {t.copyInviteLink}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        void applyLocalOrCloudPatch({ action: 'rotateInvite' }).then((g) => {
                          if (g) showNotice(t.inviteRotatedNotice);
                        });
                        setShareOpen(false);
                      }}
                      className="theme-btn-secondary w-full inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer"
                    >
                      <RotateCw className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                      {t.rotateInviteLink}
                    </button>
                  </div>
                )}
              </div>
            )}

            {game && !isHost && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleToggleSave()}
                className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
              >
                {isSaved ? (
                  <BookmarkCheck className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                ) : (
                  <Bookmark className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                )}
                <span className="hidden sm:inline">{isSaved ? t.savedTableBtn : t.saveTableBtn}</span>
              </button>
            )}

            {game && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void loadGameById(game.id, activeInviteToken)}
                className="theme-btn-secondary inline-flex items-center justify-center rounded-lg px-2 py-1.5 cursor-pointer"
                title={t.refreshTitle}
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`}
                  style={{ color: 'var(--accent)' }}
                />
              </button>
            )}

            {onOpenRecords && (
              <button
                type="button"
                onClick={onOpenRecords}
                className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold cursor-pointer"
                title={t.records.pageTitle}
                aria-label={t.records.pageTitle}
              >
                <ClipboardList className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              </button>
            )}

            {user && (
              <button
                type="button"
                onClick={() => setShowFriendsModal(true)}
                className="theme-btn-secondary relative inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                {pendingFriendsCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 rounded-full bg-rose-500 text-white text-[10px] font-bold h-4 min-w-4 px-1 inline-flex items-center justify-center">
                    {pendingFriendsCount}
                  </span>
                )}
              </button>
            )}

            {user?.isAdmin && (
              <button
                type="button"
                onClick={() => setShowAdminModal(true)}
                className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold cursor-pointer"
              >
                <Shield className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              </button>
            )}

            {user ? (
              <button
                type="button"
                onClick={() => void logout()}
                className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold cursor-pointer"
                title={t.signOut}
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                {t.signIn}
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowNewModal(true)}
              className="theme-btn-primary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.newGame}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-7xl px-2 sm:px-4 py-3 sm:py-5 space-y-3 sm:space-y-4">
        {error && !showAddHandModal && (
          <div className="theme-danger-box toast-enter rounded-xl px-4 py-2.5 text-sm flex items-center justify-between gap-3">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="text-xs font-bold cursor-pointer">
              {t.dismiss}
            </button>
          </div>
        )}

        {notice && (
          <div
            className="theme-panel toast-enter px-4 py-2 text-xs font-bold"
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
            <h2 className="font-display text-xl font-bold">{t.privateTableTitle}</h2>
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              {t.privateTableHint}
            </p>
            <div className="flex items-center justify-center gap-2">
              {!user && (
                <button
                  type="button"
                  onClick={() => setShowAuthModal(true)}
                  className="theme-btn-primary rounded-xl px-4 py-2 text-sm font-bold cursor-pointer"
                >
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
            <h2 className="font-display text-xl font-bold">{t.localTableNotFoundTitle}</h2>
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              {t.localTableNotFoundHint}
            </p>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setLocalNotFound(false);
                  setShowNewModal(true);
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
          <NewMahjongModal
            mode="card"
            isLocalMode={!user}
            isSubmitting={isBusy}
            onCreate={handleCreateGame}
          />
        ) : (
          <div key={game.id} className="page-enter space-y-3">
            {/* Wind/Dealer & Session Banner */}
            <div className="theme-panel px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 flex-wrap text-xs tabular-nums">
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
                  {isEnded ? t.statusEnded : t.mj.windCircle(windLabel(game.prevailingWind))}
                </span>

                <span className="font-bold" style={{ color: 'var(--text-primary)' }}>
                  {t.mj.dealerTag}: {windLabel(WIND_ORDER[game.dealerSeat])} (
                  {dealerPlayer?.name ?? ''})
                  {game.dealerStreak > 0 ? ` ${t.mj.streakTag(game.dealerStreak)}` : ''}
                </span>

                <span
                  className="inline-flex items-center gap-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <Clock className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  {formatDateTime(game.startedAt, lang)}
                  {isEnded && game.endedAt && (
                    <>
                      {' '}
                      → {formatDateTime(game.endedAt, lang)} (
                      {formatDuration(game.startedAt, game.endedAt, lang)})
                    </>
                  )}
                </span>

                <button
                  type="button"
                  onClick={() => setShowPayoutModal(true)}
                  className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold cursor-pointer"
                >
                  <TableProperties className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                  {t.mj.payoutTableBtn}
                </button>
              </div>

              {isHost && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  {!isEnded && game.hands.length > 0 && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDeleteHand()}
                      className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer"
                    >
                      <Undo2 className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                      {t.undoLast}
                    </button>
                  )}

                  {!isEnded &&
                    game.hands.length > 0 &&
                    (confirmReset ? (
                      <div className="theme-danger-box inline-flex items-center gap-1 rounded-lg px-2 py-1">
                        <span className="text-[11px]">{t.mj.confirmResetHands}</span>
                        <button
                          type="button"
                          onClick={() => {
                            void applyLocalOrCloudPatch({ action: 'resetHands' });
                            setConfirmReset(false);
                          }}
                          className="rounded bg-rose-600 px-1.5 py-0.5 text-[11px] font-bold text-white cursor-pointer"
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
                        {t.mj.resetHands}
                      </button>
                    ))}

                  {isEnded ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void applyLocalOrCloudPatch({ action: 'reopenSession' }).then((g) => {
                          if (g) showNotice(t.noticeSessionReopened);
                        })
                      }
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
                        onClick={() => {
                          void applyLocalOrCloudPatch({ action: 'endSession' }).then((g) => {
                            if (g) showNotice(t.noticeSessionEnded);
                          });
                          setConfirmEnd(false);
                        }}
                        className="rounded bg-rose-600 px-1.5 py-0.5 text-[11px] font-bold text-white cursor-pointer"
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

            <div
              className={`grid grid-cols-1 gap-4 items-start ${
                benchMinimized
                  ? 'lg:grid-cols-[minmax(0,1fr)_auto]'
                  : 'lg:grid-cols-[minmax(0,1fr)_300px]'
              }`}
            >
              <MahjongScoreboardTable
                game={game}
                readOnly={!isHost}
                handsLocked={Boolean(isEnded)}
                isBusy={isBusy}
                onOpenAddHand={() => setShowAddHandModal(true)}
                onClickSeat={(playerId) => {
                  const found = game.players.find((p) => p.id === playerId);
                  if (!found) return;
                  setEditingPlayerId(playerId);
                  setSeatNameDraft(found.name);
                }}
                onSwapPlayer={handleSwapPlayer}
                onDeleteHand={(handId) => void handleDeleteHand(handId)}
              />

              <MahjongBenchPanel
                game={game}
                stats={stats}
                readOnly={!isHost}
                handsLocked={Boolean(isEnded)}
                minimized={benchMinimized}
                isBusy={isBusy}
                onToggleMinimize={toggleBenchMinimize}
                onClickPlayer={(playerId) => {
                  const found = game.players.find((p) => p.id === playerId);
                  if (!found) return;
                  setEditingPlayerId(playerId);
                  setSeatNameDraft(found.name);
                }}
                onSwapPlayer={handleSwapPlayer}
                onAddPlayer={handleAddPlayer}
              />
            </div>
          </div>
        )}
      </main>

      {showNewModal && (
        <NewMahjongModal
          mode="modal"
          isLocalMode={!user}
          isSubmitting={isBusy}
          onCreate={handleCreateGame}
          onCancel={() => setShowNewModal(false)}
        />
      )}

      {showAddHandModal && game && isHost && !isEnded && (
        <AddMahjongHandModal
          game={game}
          isSubmitting={isBusy}
          error={error}
          onSubmit={handleAddHand}
          onClose={() => {
            setError(null);
            setShowAddHandModal(false);
          }}
        />
      )}

      {editingPlayer && game && (
        <div
          className="theme-backdrop fixed inset-0 z-50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingPlayerId(null);
          }}
        >
          <div className="theme-panel w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">
                {editingSeatIdx >= 0
                  ? `${t.mj.seatActionsTitle} · ${windLabel(WIND_ORDER[editingSeatIdx])}`
                  : `${t.renamePlayer} · ${t.benchTag}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingPlayerId(null)}
                className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={seatNameDraft}
              onChange={(e) => setSeatNameDraft(e.target.value)}
              maxLength={24}
              className="theme-input w-full rounded-xl px-3.5 py-2 text-sm"
            />
            <div
              className={`flex items-center gap-2 ${
                editingSeatIdx >= 0 ? 'justify-between' : 'justify-end'
              }`}
            >
              {editingSeatIdx >= 0 && (
                <button
                  type="button"
                  disabled={isBusy || game.dealerSeat === editingSeatIdx}
                  onClick={() => {
                    void applyLocalOrCloudPatch({
                      action: 'setDealer',
                      dealerSeat: editingSeatIdx as 0 | 1 | 2 | 3,
                    });
                    setEditingPlayerId(null);
                  }}
                  className="theme-btn-secondary rounded-xl px-3 py-2 text-xs font-bold cursor-pointer disabled:opacity-40"
                >
                  {t.mj.setAsDealer}
                </button>
              )}
              <button
                type="button"
                disabled={isBusy || !seatNameDraft.trim()}
                onClick={() => {
                  void applyLocalOrCloudPatch({
                    action: 'renamePlayer',
                    playerId: editingPlayer.id,
                    name: seatNameDraft.trim(),
                  });
                  setEditingPlayerId(null);
                }}
                className="theme-btn-primary rounded-xl px-4 py-2 text-xs font-bold cursor-pointer"
              >
                {t.save}
              </button>
            </div>
          </div>
        </div>
      )}

      {showPayoutModal && game && (
        <div
          className="theme-backdrop fixed inset-0 z-50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowPayoutModal(false);
          }}
        >
          <div className="theme-panel w-full max-w-md overflow-hidden flex flex-col max-h-[88vh]">
            <div
              className="flex items-center justify-between gap-2 px-5 py-3.5"
              style={{
                borderBottom: '1px solid var(--border-panel)',
                background: 'var(--surface-footer)',
              }}
            >
              <div>
                <h3
                  className="font-display text-base font-bold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {t.mj.payoutPreviewTitle}
                </h3>
                <p className="text-[11px] mt-0.5 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                  {t.mj.formatSummary(
                    game.rules.preset === 'half_spicy' ? t.mj.halfSpicy : t.mj.fullSpicy,
                    game.rules.shooterRule === 'full_shooter'
                      ? t.mj.fullShooter
                      : t.mj.halfShooter,
                    game.rules.minFan,
                    game.rules.maxFan,
                  )}{' '}
                  · {t.mj.startingScoreLabel}: {getStartingScore(game.rules)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPayoutModal(false)}
                className="rounded-lg p-1.5 opacity-70 hover:opacity-100 cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
                aria-label={t.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto overscroll-contain">
              <MahjongPayoutPreview rules={game.rules} />
            </div>
          </div>
        </div>
      )}

      {showAuthModal && <AuthModal onClose={() => setShowAuthModal(false)} />}
      {showFriendsModal && (
        <FriendsModal
          onOpenGame={(id) => {
            if (onOpenBigTwoGame) onOpenBigTwoGame(id);
          }}
          onPendingCountChange={setPendingFriendsCount}
          onClose={() => setShowFriendsModal(false)}
        />
      )}
      {showAdminModal && <AdminModal onClose={() => setShowAdminModal(false)} />}
    </div>
  );
}
