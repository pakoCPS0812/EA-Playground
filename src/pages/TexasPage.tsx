import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronDown,
  ChevronUp,
  CircleDot,
  ClipboardList,
  Clock,
  Coins,
  Copy,
  Database,
  Flag,
  HardDrive,
  LayoutList,
  Lock,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Server,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  computeTexasStats,
  computeTexasTableTotals,
  computeTexasTransfers,
  getAdjacentActivePlayerId,
  shufflePlayerOrder,
  type CreateTexasInput,
  type TexasGameResponse,
  type TexasGameState,
  type TexasGameSummary,
  type TexasLedgerEntry,
  type TexasListResponse,
} from '../../shared/texas.ts';
import type { FriendsListResponse, GameAccessRole, StorageBackend } from '../../shared/types.ts';
import { AdminModal } from '../components/AdminModal.tsx';
import { AuthModal } from '../components/AuthModal.tsx';
import { FriendsModal } from '../components/FriendsModal.tsx';
import { TableLoadingSkeleton, TopLoadingBar } from '../components/LoadingSkeleton.tsx';
import { NewTexasModal } from '../components/NewTexasModal.tsx';
import { TexasPlayerModal } from '../components/TexasPlayerModal.tsx';
import { TexasTableView } from '../components/TexasTableView.tsx';
import { ThemePicker } from '../components/ThemePicker.tsx';
import { ApiError, api } from '../lib/api.ts';
import { useAuth } from '../lib/auth.tsx';
import { getCached, isCacheFresh, patchCached, setCached } from '../lib/cache.ts';
import { useI18n } from '../lib/i18n.tsx';
import {
  createLocalTexasGame,
  deleteLocalTexasGame,
  getLocalTexasGame,
  isLocalTexasId,
  listLocalTexasGames,
  patchLocalTexasGame,
} from '../lib/localTexas.ts';
import { type ThemeId } from '../lib/themes.ts';
import { formatDateTime, formatDuration } from '../lib/time.ts';

function setTexasUrl(id: string | null, inviteToken?: string | null): void {
  try {
    if (!id) {
      window.history.replaceState({}, '', '/texas');
      return;
    }
    const params = new URLSearchParams({ game: id });
    if (inviteToken) params.set('invite', inviteToken);
    window.history.replaceState({}, '', `/texas?${params.toString()}`);
  } catch {
    // Ignore history API restrictions.
  }
}

function formatSigned(val: number, currency: string): string {
  if (Math.abs(val) < 0.001) return `${currency}0`;
  return val > 0 ? `+${currency}${val}` : `-${currency}${Math.abs(val)}`;
}

interface TexasPageProps {
  theme: ThemeId;
  initialGameId?: string | null;
  initialInviteToken?: string | null;
  onChangeTheme: (theme: ThemeId) => void;
  onBackToHub: () => void;
  onOpenRecords?: () => void;
  onOpenBigTwoGame?: (gameId: string) => void;
}

export function TexasPage({
  theme,
  initialGameId,
  initialInviteToken,
  onChangeTheme,
  onBackToHub,
  onOpenRecords,
  onOpenBigTwoGame,
}: TexasPageProps) {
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

  const initialListCache = user ? getCached<TexasListResponse>('texas:list') : null;
  const initialFriendsCache = user ? getCached<FriendsListResponse>('friends:list') : null;
  const initialGameCache =
    resolvedInitialId && !isLocalTexasId(resolvedInitialId)
      ? getCached<TexasGameResponse>(`texas:${resolvedInitialId}`)
      : null;
  const initialLocalGame =
    resolvedInitialId && isLocalTexasId(resolvedInitialId)
      ? getLocalTexasGame(resolvedInitialId)
      : null;

  const [backend, setBackend] = useState<StorageBackend>(
    () => initialGameCache?.storageBackend ?? initialListCache?.storageBackend ?? 'memory',
  );
  const [hostedGames, setHostedGames] = useState<TexasGameSummary[]>(
    () => initialListCache?.hosted ?? [],
  );
  const [savedGames, setSavedGames] = useState<TexasGameSummary[]>(
    () => initialListCache?.saved ?? [],
  );
  const [localGames, setLocalGames] = useState<TexasGameSummary[]>(() => listLocalTexasGames());
  const [pendingFriendsCount, setPendingFriendsCount] = useState(
    () => initialFriendsCache?.incoming.length ?? 0,
  );

  const [game, setGame] = useState<TexasGameState | null>(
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
  const [showNewModal, setShowNewModal] = useState(false);
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [showLedger, setShowLedger] = useState(false);
  const [playTableMode, setPlayTableMode] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem('texas:playTableMode') === '1';
    } catch {
      return false;
    }
  });
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newPlayerBuyIn, setNewPlayerBuyIn] = useState(true);
  const [chipDrafts, setChipDrafts] = useState<Record<string, string>>({});

  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showFriendsModal, setShowFriendsModal] = useState(false);
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const shareMenuRef = useRef<HTMLDivElement>(null);

  const isHost = role === 'host';
  const isEnded = game?.status === 'ended';
  const canEdit = isHost && !isEnded;
  const isLocalGame = isLocalTexasId(game?.id);
  const allSwitchable = [...hostedGames, ...savedGames, ...localGames];

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 2800);
  }, []);

  const togglePlayTableMode = useCallback((next: boolean) => {
    setPlayTableMode(next);
    try {
      window.sessionStorage.setItem('texas:playTableMode', next ? '1' : '0');
    } catch {
      // Ignore storage restrictions.
    }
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

  useEffect(() => {
    if (!game) {
      setChipDrafts({});
      return;
    }
    const next: Record<string, string> = {};
    for (const p of game.players) {
      next[p.id] = p.finalChips !== null ? String(p.finalChips) : '';
    }
    setChipDrafts(next);
  }, [game?.id, game?.players.length, game?.updatedAt]);

  const syncHostedSummary = useCallback((updated: TexasGameState) => {
    if (isLocalTexasId(updated.id)) return;
    const totalPotCash = Math.round(updated.entries.reduce((acc, e) => acc + e.cash, 0) * 100) / 100;
    const summary: TexasGameSummary = {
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
      buyInCount: updated.entries.length,
      totalPotCash,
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
    patchCached<TexasListResponse>('texas:list', (prev) => {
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
      const local = listLocalTexasGames();
      setLocalGames(local);
      const shouldFetchFriends = Boolean(
        user && (forceFriends || !isCacheFresh('friends:list', 30_000)),
      );
      try {
        const [res, fr] = await Promise.all([
          api.texasList(),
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

    if (isLocalTexasId(id)) {
      const found = getLocalTexasGame(id);
      if (!found) {
        setGame(null);
        setLocalNotFound(true);
        return;
      }
      setGame(found);
      setRole('host');
      setIsSaved(false);
      setActiveInviteToken(null);
      setTexasUrl(found.id, null);
      setConfirmEnd(false);
      setConfirmDelete(false);
      return;
    }

    const cached = getCached<TexasGameResponse>(`texas:${id}`);
    if (cached) {
      setGame(cached.game);
      setRole(cached.role);
      setIsSaved(cached.isSaved);
      setBackend(cached.storageBackend);
      const keepInvite = cached.role === 'host' ? null : (inviteToken ?? null);
      setActiveInviteToken(keepInvite);
      setTexasUrl(cached.game.id, keepInvite);
      setConfirmEnd(false);
      setConfirmDelete(false);
    }

    setIsBusy(true);
    try {
      const res = await api.texasGet(id, inviteToken);
      setGame(res.game);
      setRole(res.role);
      setIsSaved(res.isSaved);
      setBackend(res.storageBackend);
      const keepInvite = res.role === 'host' ? null : (inviteToken ?? null);
      setActiveInviteToken(keepInvite);
      setTexasUrl(res.game.id, keepInvite);
      setConfirmEnd(false);
      setConfirmDelete(false);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setGame(null);
        setAccessDenied(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load Texas table.');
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

      if (urlGameId && isLocalTexasId(urlGameId)) {
        const localGame = getLocalTexasGame(urlGameId);
        if (localGame) {
          setGame(localGame);
          setRole('host');
          setIsSaved(false);
          setActiveInviteToken(null);
          setTexasUrl(localGame.id, null);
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
          !isLocalTexasId(urlGameId) &&
          getCached<TexasGameResponse>(`texas:${urlGameId}`),
      );
      if (!hasInitialCached) setIsInitializing(true);
      setAccessDenied(null);
      setLocalNotFound(false);

      try {
        if (urlGameId && !isLocalTexasId(urlGameId)) {
          const [gameResResult] = await Promise.all([
            api
              .texasGet(urlGameId, initialInviteToken)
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
            setTexasUrl(res.game.id, keepInvite);
            return;
          }

          const err = gameResResult.err;
          if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
            setGame(null);
            setAccessDenied(err.message);
            return;
          }
          if (!hasInitialCached) {
            setError(err instanceof Error ? err.message : 'Failed to load Texas table.');
          }
          return;
        }

        if (isAuthLoading) return;

        const lists = await refreshLists();
        if (!active) return;

        if (user) {
          const first = lists.hosted[0] ?? lists.saved[0];
          if (first) {
            const cachedFirst = getCached<TexasGameResponse>(`texas:${first.id}`);
            if (cachedFirst) {
              setGame(cachedFirst.game);
              setRole(cachedFirst.role);
              setIsSaved(cachedFirst.isSaved);
              setBackend(cachedFirst.storageBackend);
              setActiveInviteToken(null);
              setTexasUrl(cachedFirst.game.id, null);
              setIsInitializing(false);
            }
            const res = await api.texasGet(first.id);
            if (!active) return;
            setGame(res.game);
            setRole(res.role);
            setIsSaved(res.isSaved);
            setBackend(res.storageBackend);
            setActiveInviteToken(null);
            setTexasUrl(res.game.id, null);
            return;
          }
        }

        const firstLocal = lists.local[0];
        if (firstLocal) {
          const localGame = getLocalTexasGame(firstLocal.id);
          if (localGame) {
            setGame(localGame);
            setRole('host');
            setIsSaved(false);
            setActiveInviteToken(null);
            setTexasUrl(localGame.id, null);
            return;
          }
        }

        setGame(null);
        setTexasUrl(null);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to initialize Texas table.');
      } finally {
        if (active) setIsInitializing(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [isAuthLoading, user?.id, initialGameId, initialInviteToken, refreshLists]);

  async function handleCreateGame(input: CreateTexasInput) {
    setError(null);
    if (!user) {
      try {
        const created = createLocalTexasGame(input);
        setGame(created);
        setRole('host');
        setIsSaved(false);
        setActiveInviteToken(null);
        setLocalNotFound(false);
        setShowNewModal(false);
        setTexasUrl(created.id, null);
        setLocalGames(listLocalTexasGames());
        showNotice(t.noticeCreated(created.title));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to create local Texas table.');
      }
      return;
    }

    setIsBusy(true);
    try {
      const res = await api.texasCreate(input);
      setGame(res.game);
      setRole('host');
      setIsSaved(false);
      setActiveInviteToken(null);
      setBackend(res.storageBackend);
      setLocalNotFound(false);
      setShowNewModal(false);
      setTexasUrl(res.game.id, null);
      void refreshLists();
      showNotice(t.noticeCreated(res.game.title));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create Texas table.');
    } finally {
      setIsBusy(false);
    }
  }

  async function applyLocalOrCloudPatch(
    patch: Parameters<typeof api.texasPatch>[1],
  ): Promise<TexasGameState | null> {
    if (!game) return null;
    setError(null);
    if (isLocalTexasId(game.id)) {
      if (patch.action === 'save' || patch.action === 'unsave' || patch.action === 'rotateInvite') {
        return game;
      }
      try {
        const updated = patchLocalTexasGame(game.id, patch);
        setGame(updated);
        setLocalGames(listLocalTexasGames());
        return updated;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to update local table.');
        return null;
      }
    }

    setIsBusy(true);
    try {
      const res = (await api.texasPatch(game.id, patch)) as TexasGameResponse;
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

  async function runOptimisticPatch(
    optimisticGame: TexasGameState,
    patch: Exclude<Parameters<typeof api.texasPatch>[1], { action: 'save' | 'unsave' | 'rotateInvite' }>,
    onAppliedNotice?: string,
  ) {
    if (!game) return;
    setError(null);
    if (isLocalTexasId(game.id)) {
      const updated = await applyLocalOrCloudPatch(patch);
      if (updated && onAppliedNotice) showNotice(onAppliedNotice);
      return;
    }

    const prevGame = game;
    const version = ++mutationVersionRef.current;
    setGame(optimisticGame);
    syncHostedSummary(optimisticGame);
    if (onAppliedNotice) showNotice(onAppliedNotice);
    setPendingOps((n) => n + 1);

    try {
      const res = await api.texasPatch(prevGame.id, patch);
      if ('game' in res) {
        setBackend(res.storageBackend as StorageBackend);
        syncHostedSummary(res.game);
        if (mutationVersionRef.current === version) {
          setGame(res.game);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update table.');
      if (mutationVersionRef.current === version) {
        setGame(prevGame);
        syncHostedSummary(prevGame);
        setCached(`texas:${prevGame.id}`, {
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

  async function handleAddRebuy(
    playerId: string,
    payload?: { chips?: number; cash?: number; note?: string },
  ) {
    if (!game || !canEdit) return;
    const player = game.players.find((p) => p.id === playerId);
    if (!player) return;
    const chips = payload?.chips ?? game.rules.buyInChips;
    const cash = payload?.cash ?? game.rules.buyInCash;
    const now = new Date().toISOString();

    const optEntry: TexasLedgerEntry = {
      id: `opt_${Date.now()}`,
      playerId,
      type: 'rebuy',
      chips,
      cash,
      ...(payload?.note ? { note: payload.note } : {}),
      createdAt: now,
    };
    const nextPlayers = game.players.map((p) =>
      p.id === playerId && p.status === 'cashed_out'
        ? { ...p, status: 'playing' as const, finalChips: null, cashedOutAt: null }
        : p,
    );
    await runOptimisticPatch(
      { ...game, players: nextPlayers, entries: [...game.entries, optEntry], updatedAt: now },
      { action: 'addRebuy', playerId, chips, cash, note: payload?.note },
      t.tx.rebuyAddedNotice(player.name, cash, game.rules.currency),
    );
  }

  async function handleSetChips(playerId: string, chips: number | null, markCashedOut = false) {
    if (!game || !canEdit) return;
    const now = new Date().toISOString();
    const nextPlayers = game.players.map((p) => {
      if (p.id !== playerId) return p;
      const shouldCashOut = chips !== null && markCashedOut;
      return {
        ...p,
        finalChips: chips,
        status: chips === null ? ('playing' as const) : shouldCashOut ? ('cashed_out' as const) : p.status,
        cashedOutAt:
          chips === null ? null : shouldCashOut ? (p.cashedOutAt ?? now) : p.cashedOutAt,
      };
    });
    await runOptimisticPatch(
      { ...game, players: nextPlayers, updatedAt: now },
      { action: 'setChips', playerId, chips, markCashedOut },
    );
  }

  async function handleReenter(playerId: string, addBuyIn = false) {
    if (!game || !canEdit) return;
    const now = new Date().toISOString();
    const nextPlayers = game.players.map((p) =>
      p.id === playerId
        ? { ...p, status: 'playing' as const, finalChips: null, cashedOutAt: null }
        : p,
    );
    const nextEntries = addBuyIn
      ? [
          ...game.entries,
          {
            id: `opt_${Date.now()}`,
            playerId,
            type: 'rebuy' as const,
            chips: game.rules.buyInChips,
            cash: game.rules.buyInCash,
            createdAt: now,
          },
        ]
      : game.entries;
    await runOptimisticPatch(
      { ...game, players: nextPlayers, entries: nextEntries, updatedAt: now },
      { action: 'reenterPlayer', playerId, addBuyIn },
    );
  }

  async function handleDeleteEntry(entryId: string) {
    if (!game || !canEdit) return;
    const nextEntries = game.entries.filter((e) => e.id !== entryId);
    if (nextEntries.length === game.entries.length) return;
    await runOptimisticPatch(
      { ...game, entries: nextEntries, updatedAt: new Date().toISOString() },
      { action: 'deleteEntry', entryId },
    );
  }

  async function handleAdvanceDealer(direction: 'next' | 'prev') {
    if (!game || !canEdit) return;
    const nextDealer = getAdjacentActivePlayerId(game.players, game.dealerPlayerId, direction);
    if (!nextDealer) return;
    const nextHand = direction === 'prev' ? Math.max(1, game.handNumber - 1) : game.handNumber + 1;
    const dealerName = game.players.find((p) => p.id === nextDealer)?.name ?? '';
    await runOptimisticPatch(
      { ...game, dealerPlayerId: nextDealer, handNumber: nextHand, updatedAt: new Date().toISOString() },
      { action: 'advanceDealer', direction },
      dealerName ? t.tx.dealerMovedNotice(dealerName) : undefined,
    );
  }

  async function handleSetDealer(playerId: string) {
    if (!game || !canEdit) return;
    const player = game.players.find((p) => p.id === playerId);
    if (!player || player.status !== 'playing') return;
    await runOptimisticPatch(
      { ...game, dealerPlayerId: player.id, updatedAt: new Date().toISOString() },
      { action: 'setDealer', playerId },
      t.tx.dealerMovedNotice(player.name),
    );
  }

  async function handleSwapSeats(playerIdA: string, playerIdB: string) {
    if (!game || !canEdit || playerIdA === playerIdB) return;
    const idxA = game.players.findIndex((p) => p.id === playerIdA);
    const idxB = game.players.findIndex((p) => p.id === playerIdB);
    if (idxA === -1 || idxB === -1) return;
    const nextPlayers = [...game.players];
    const tmp = nextPlayers[idxA];
    nextPlayers[idxA] = nextPlayers[idxB];
    nextPlayers[idxB] = tmp;
    await runOptimisticPatch(
      { ...game, players: nextPlayers, updatedAt: new Date().toISOString() },
      { action: 'swapSeats', playerIdA, playerIdB },
      t.tx.swappedNotice(game.players[idxA].name, game.players[idxB].name),
    );
  }

  async function handleShuffleSeats() {
    if (!game || !canEdit || game.players.length < 2) return;
    const byId = new Map(game.players.map((p) => [p.id, p]));
    const order = shufflePlayerOrder(game.players.map((p) => p.id));
    const nextPlayers = order.map((id) => byId.get(id)!);
    const dealerPlayerId =
      nextPlayers.find((p) => p.status === 'playing')?.id ?? nextPlayers[0]?.id ?? null;
    await runOptimisticPatch(
      { ...game, players: nextPlayers, dealerPlayerId, updatedAt: new Date().toISOString() },
      { action: 'shuffleSeats', order },
      t.tx.shuffledNotice,
    );
  }

  async function handleAddPlayerSubmit(e: FormEvent) {
    e.preventDefault();
    const clean = newPlayerName.trim();
    if (!clean || !game || !canEdit) return;
    const updated = await applyLocalOrCloudPatch({
      action: 'addPlayer',
      name: clean,
      initialBuyIn: newPlayerBuyIn,
    });
    if (updated) {
      setNewPlayerName('');
      showNotice(t.noticeAdded(clean));
    }
  }

  async function handleDeleteCurrentGame() {
    if (!game || !isHost) return;
    const deletedId = game.id;
    const deletedTitle = game.title;
    setError(null);

    if (isLocalTexasId(deletedId)) {
      deleteLocalTexasGame(deletedId);
    } else {
      setIsBusy(true);
      try {
        await api.texasDelete(deletedId);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to delete record.');
        return;
      } finally {
        setIsBusy(false);
      }
    }

    setConfirmDelete(false);
    setConfirmEnd(false);
    setEditingPlayerId(null);
    const lists = await refreshLists();
    const next = [...lists.hosted, ...lists.saved, ...lists.local].find(
      (item) => item.id !== deletedId,
    );
    if (next) void loadGameById(next.id);
    else {
      setGame(null);
      setTexasUrl(null);
    }
    showNotice(t.noticeTableDeleted(deletedTitle));
  }

  async function handleCopyInvite() {
    if (!game || !game.inviteToken) return;
    try {
      const url = new URL(`${window.location.origin}/texas`);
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
        await api.texasPatch(game.id, { action: 'unsave' });
        setIsSaved(false);
        showNotice(t.noticeUnsaved);
      } else {
        await api.texasPatch(game.id, { action: 'save', inviteToken: activeInviteToken });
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

  const stats = useMemo(() => (game ? computeTexasStats(game) : {}), [game]);
  const totals = useMemo(() => (game ? computeTexasTableTotals(game, stats) : null), [game, stats]);
  const transfers = useMemo(
    () => (game ? computeTexasTransfers(game.players, stats) : []),
    [game, stats],
  );
  const editingPlayer =
    editingPlayerId && game ? (game.players.find((p) => p.id === editingPlayerId) ?? null) : null;

  return (
    <div className="min-h-screen flex flex-col">
      <TopLoadingBar active={isBusy || isInitializing || pendingOps > 0} />
      <header className="theme-header backdrop-blur sticky top-0 z-20 shadow-md">
        <div className="mx-auto max-w-6xl px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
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
                  {t.tx.title}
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
                <p className="text-[11px] truncate mt-0.5 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                  {game.title} ·{' '}
                  {t.tx.formatSummary(
                    game.rules.smallBlind,
                    game.rules.bigBlind,
                    game.rules.buyInChips,
                    game.rules.buyInCash,
                    game.rules.currency,
                  )}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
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
                        {item.title} ({t.tx.buyInCountMeta(item.buyInCount)})
                      </option>
                    ))}
                  </optgroup>
                )}
                {savedGames.length > 0 && (
                  <optgroup label={t.savedTablesTitle}>
                    {savedGames.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title} ({t.tx.buyInCountMeta(item.buyInCount)})
                      </option>
                    ))}
                  </optgroup>
                )}
                {localGames.length > 0 && (
                  <optgroup label={t.localTablesTitle}>
                    {localGames.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title} ({t.tx.buyInCountMeta(item.buyInCount)})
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

      <main className="flex-1 mx-auto w-full max-w-6xl px-2 sm:px-4 py-3 sm:py-5 space-y-3 sm:space-y-4">
        {error && (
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
        ) : !game || !totals ? (
          <NewTexasModal
            mode="card"
            isLocalMode={!user}
            isSubmitting={isBusy}
            onCreate={handleCreateGame}
          />
        ) : (
          <div key={game.id} className="page-enter space-y-3 sm:space-y-4">
            {/* Session Status Banner */}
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
                  {isEnded ? t.statusEnded : t.statusLive}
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
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {/* Play Table / Ledger Mode Switch */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={playTableMode}
                  aria-label={t.tx.playTableToggleAria}
                  onClick={() => togglePlayTableMode(!playTableMode)}
                  className="inline-flex items-center rounded-lg overflow-hidden cursor-pointer shrink-0"
                  style={{
                    background: 'var(--surface-control)',
                    border: '1px solid var(--border-panel)',
                  }}
                >
                  <span
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold transition-colors"
                    style={
                      playTableMode
                        ? { background: 'var(--cta-bg)', color: 'var(--cta-text)' }
                        : { color: 'var(--text-secondary)' }
                    }
                  >
                    <CircleDot className="w-3 h-3" />
                    {t.tx.viewPlayTable}
                  </span>
                  <span
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold transition-colors"
                    style={
                      !playTableMode
                        ? { background: 'var(--cta-bg)', color: 'var(--cta-text)' }
                        : { color: 'var(--text-secondary)' }
                    }
                  >
                    <LayoutList className="w-3 h-3" />
                    {t.tx.viewLedger}
                  </span>
                </button>

                {isHost && (
                  <>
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
                      onClick={() => {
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
                        setConfirmEnd(false);
                        setConfirmDelete(true);
                      }}
                      className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                      {t.deleteTableBtn}
                    </button>
                  )}
                  </>
                )}
              </div>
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

            {/* Bank & Chip Integrity Bar */}
            <section className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
              <div className="theme-panel p-3 sm:p-4 space-y-0.5">
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {t.tx.potTotalLabel}
                </div>
                <div
                  className="text-xl sm:text-2xl font-extrabold tabular-nums"
                  style={{ color: 'var(--accent)' }}
                >
                  {game.rules.currency}
                  {totals.totalBuyInCash}
                </div>
                <div className="text-[10px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {t.tx.buyInCountMeta(totals.totalBuyInCount)}
                </div>
              </div>

              <div className="theme-panel p-3 sm:p-4 space-y-0.5">
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {t.tx.chipsInPlayLabel}
                </div>
                <div
                  className="text-xl sm:text-2xl font-extrabold tabular-nums"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {totals.totalBuyInChips}
                </div>
              </div>

              <div className="theme-panel p-3 sm:p-4 space-y-0.5">
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {t.tx.countedChipsLabel}
                </div>
                <div
                  className="text-xl sm:text-2xl font-extrabold tabular-nums"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {totals.totalCountedChips}
                </div>
                <div className="text-[10px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {totals.countedPlayers}/{game.players.length}
                </div>
              </div>

              <div className="theme-panel p-3 sm:p-4 space-y-0.5">
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {t.tx.balanceLabel}
                </div>
                <div
                  className="text-sm sm:text-base font-extrabold tabular-nums leading-tight pt-1"
                  style={{
                    color: totals.isBalanced
                      ? 'var(--winner-text)'
                      : totals.uncountedPlayers > 0
                        ? 'var(--accent)'
                        : 'var(--suit-red)',
                  }}
                >
                  {totals.isBalanced
                    ? t.tx.balancedBadge
                    : totals.uncountedPlayers > 0
                      ? t.tx.uncountedBadge(totals.uncountedPlayers)
                      : t.tx.discrepancyBadge(totals.discrepancyChips)}
                </div>
              </div>
            </section>

            {/* Players Ledger / Play Table */}
            <section className="theme-panel p-3.5 sm:p-4 space-y-3">
              {playTableMode ? (
                <TexasTableView
                  game={game}
                  stats={stats}
                  totals={totals}
                  canEdit={canEdit}
                  isBusy={isBusy}
                  onAdvanceDealer={(dir) => void handleAdvanceDealer(dir)}
                  onSetDealer={(id) => void handleSetDealer(id)}
                  onSwapSeats={(a, b) => void handleSwapSeats(a, b)}
                  onShuffleSeats={() => void handleShuffleSeats()}
                  onQuickRebuy={(id) => void handleAddRebuy(id)}
                  onOpenPlayerModal={(id) => setEditingPlayerId(id)}
                />
              ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {game.players.map((p) => {
                  const st = stats[p.id];
                  const netCash = st?.netCash ?? null;
                  const draft = chipDrafts[p.id] ?? '';
                  return (
                    <div key={p.id} className="theme-subcard rounded-xl p-3 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => setEditingPlayerId(p.id)}
                              className="text-sm sm:text-base font-bold truncate cursor-pointer hover:opacity-80"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {p.name}
                            </button>
                            <span
                              className="rounded-full px-1.5 py-0.5 text-[10px] font-bold shrink-0"
                              style={
                                p.status === 'cashed_out'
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
                              {p.status === 'cashed_out'
                                ? t.tx.statusCashedOut
                                : t.tx.statusPlaying}
                            </span>
                          </div>
                          <div
                            className="text-[11px] tabular-nums mt-0.5"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {t.tx.buyInsShort(
                              st?.buyInCount ?? 0,
                              st?.totalBuyInChips ?? 0,
                              st?.totalBuyInCash ?? 0,
                              game.rules.currency,
                            )}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                            {t.tx.netLabel}
                          </div>
                          <div
                            className="text-base sm:text-lg font-extrabold tabular-nums leading-tight"
                            style={{
                              color:
                                netCash === null
                                  ? 'var(--text-muted)'
                                  : netCash > 0
                                    ? 'var(--winner-text)'
                                    : netCash < 0
                                      ? 'var(--suit-red)'
                                      : 'var(--text-primary)',
                            }}
                          >
                            {netCash === null ? '—' : formatSigned(netCash, game.rules.currency)}
                          </div>
                        </div>
                      </div>

                      {canEdit && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleAddRebuy(p.id)}
                            className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-40"
                          >
                            <Coins className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                            {t.tx.plusOneRebuy}
                          </button>

                          <div className="flex items-center gap-1 flex-1 min-w-[140px]">
                            <input
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="any"
                              value={draft}
                              onChange={(e) =>
                                setChipDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                              }
                              onBlur={() => {
                                if (!draft.trim()) {
                                  if (p.finalChips !== null) void handleSetChips(p.id, null, false);
                                  return;
                                }
                                const num = Number(draft);
                                if (
                                  Number.isFinite(num) &&
                                  num >= 0 &&
                                  num !== p.finalChips
                                ) {
                                  void handleSetChips(p.id, num, false);
                                }
                              }}
                              placeholder={t.tx.finalChipsLabel}
                              className="theme-input flex-1 min-w-0 rounded-lg px-2 py-1 text-xs font-bold tabular-nums"
                            />
                            {p.status === 'cashed_out' ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleReenter(p.id, false)}
                                className="theme-btn-secondary rounded-lg px-2 py-1 text-xs font-semibold cursor-pointer shrink-0"
                              >
                                {t.tx.reenterBtn}
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy || !draft.trim()}
                                onClick={() => {
                                  const num = Number(draft);
                                  if (Number.isFinite(num) && num >= 0) {
                                    void handleSetChips(p.id, num, true);
                                  }
                                }}
                                className="theme-btn-primary rounded-lg px-2 py-1 text-xs font-bold cursor-pointer disabled:opacity-40 shrink-0"
                              >
                                {t.tx.cashOutBtn}
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              )}

              {/* Add Player */}
              {canEdit && game.players.length < 12 && (
                <form
                  onSubmit={handleAddPlayerSubmit}
                  className="pt-3 flex flex-wrap items-center gap-2"
                  style={{ borderTop: '1px solid var(--border-subtle)' }}
                >
                  <input
                    type="text"
                    value={newPlayerName}
                    onChange={(e) => setNewPlayerName(e.target.value)}
                    maxLength={24}
                    placeholder={t.addPlayerPlaceholder}
                    className="theme-input flex-1 min-w-[140px] rounded-lg px-2.5 py-1.5 text-xs"
                  />
                  <label
                    className="inline-flex items-center gap-1.5 text-xs cursor-pointer select-none"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <input
                      type="checkbox"
                      checked={newPlayerBuyIn}
                      onChange={(e) => setNewPlayerBuyIn(e.target.checked)}
                      style={{ accentColor: 'var(--accent)' }}
                    />
                    {t.tx.addPlayerInitialBuyIn}
                  </label>
                  <button
                    type="submit"
                    disabled={isBusy || !newPlayerName.trim()}
                    className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                    {t.addBtn}
                  </button>
                </form>
              )}
            </section>

            {/* Settlement Transfers */}
            <section className="theme-panel card-enter p-4 space-y-2.5">
              <h3
                className="font-display text-xs font-bold uppercase tracking-wider"
                style={{ color: 'var(--accent)' }}
              >
                {t.tx.transfersTitle}
              </h3>

              {totals.uncountedPlayers > 0 && (
                <div
                  className="rounded-xl px-3 py-2 text-xs flex items-start gap-2"
                  style={{
                    background: 'var(--accent-soft)',
                    border: '1px solid var(--border-accent)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
                  <span>{t.tx.transfersWarningUncounted(totals.uncountedPlayers)}</span>
                </div>
              )}

              {totals.uncountedPlayers === 0 && !totals.isBalanced && (
                <div className="theme-danger-box rounded-xl px-3 py-2 text-xs flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    {t.tx.transfersWarningMismatch(
                      totals.discrepancyChips,
                      totals.discrepancyCash,
                      game.rules.currency,
                    )}
                  </span>
                </div>
              )}

              {totals.countedPlayers === 0 ? (
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {t.tx.noCountedPlayers}
                </p>
              ) : transfers.length === 0 ? (
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {t.tx.allEven}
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
                          {game.rules.currency}
                          {tr.amount}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Collapsible Ledger History */}
            <section className="theme-panel overflow-hidden">
              <button
                type="button"
                onClick={() => setShowLedger((prev) => !prev)}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-xs font-bold cursor-pointer"
                style={{ color: 'var(--text-primary)' }}
              >
                <span>
                  {t.tx.ledgerTitle} ({game.entries.length})
                </span>
                {showLedger ? (
                  <ChevronUp className="w-4 h-4 opacity-70" />
                ) : (
                  <ChevronDown className="w-4 h-4 opacity-70" />
                )}
              </button>

              {showLedger && (
                <div
                  className="panel-expand px-4 pb-4 space-y-1.5"
                  style={{ borderTop: '1px solid var(--border-subtle)' }}
                >
                  {game.entries.length === 0 ? (
                    <p className="text-xs pt-3" style={{ color: 'var(--text-muted)' }}>
                      {t.tx.noEntriesYet}
                    </p>
                  ) : (
                    game.entries
                      .slice()
                      .reverse()
                      .map((entry) => {
                        const player = game.players.find((p) => p.id === entry.playerId);
                        return (
                          <div
                            key={entry.id}
                            className="theme-subcard rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs tabular-nums mt-2"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                                  style={{
                                    background: 'var(--accent-soft)',
                                    color: 'var(--accent)',
                                  }}
                                >
                                  {entry.type === 'buy_in' ? t.tx.entryBuyIn : t.tx.entryRebuy}
                                </span>
                                <span className="font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                                  {player?.name ?? entry.playerId}
                                </span>
                                <span style={{ color: 'var(--text-secondary)' }}>
                                  {entry.chips} · {game.rules.currency}
                                  {entry.cash}
                                </span>
                              </div>
                              <div className="text-[10px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                                {formatDateTime(entry.createdAt, lang)}
                                {entry.note ? ` · ${entry.note}` : ''}
                              </div>
                            </div>

                            {canEdit && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDeleteEntry(entry.id)}
                                className="rounded-md p-1 opacity-60 hover:opacity-100 cursor-pointer shrink-0"
                                style={{ color: 'var(--danger-text)' }}
                                title={t.tx.deleteEntry}
                                aria-label={t.tx.deleteEntry}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      })
                  )}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {showNewModal && (
        <NewTexasModal
          mode="modal"
          isLocalMode={!user}
          isSubmitting={isBusy}
          onCreate={handleCreateGame}
          onCancel={() => setShowNewModal(false)}
        />
      )}

      {editingPlayer && game && stats[editingPlayer.id] && (
        <TexasPlayerModal
          game={game}
          player={editingPlayer}
          stats={stats[editingPlayer.id]}
          canEdit={canEdit}
          isBusy={isBusy}
          onRename={async (name) => {
            await applyLocalOrCloudPatch({ action: 'renamePlayer', playerId: editingPlayer.id, name });
          }}
          onAddRebuy={(payload) => handleAddRebuy(editingPlayer.id, payload)}
          onSetChips={(chips, markCashedOut) => handleSetChips(editingPlayer.id, chips, markCashedOut)}
          onReenter={(addBuyIn) => handleReenter(editingPlayer.id, addBuyIn)}
          onDeleteEntry={(entryId) => handleDeleteEntry(entryId)}
          onClose={() => setEditingPlayerId(null)}
        />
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
