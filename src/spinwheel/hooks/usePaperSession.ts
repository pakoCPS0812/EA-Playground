import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  PaperSessionCredentials,
  PaperSessionView,
} from '../../../shared/spinwheel/paperSession';
import {
  PaperApiError,
  clearPaperCredentials,
  fetchPaperSession,
  getPaperCodeFromUrl,
  loadPaperCredentials,
  postPaperAction,
  savePaperCredentials,
  type PaperApiResult,
} from '../lib/paperSessionClient';
import {
  isPaperSoundMuted,
  playChime,
  playTick,
  setPaperSoundMuted,
} from '../lib/paperSound';
import { triggerHaptic } from '../lib/paperPhysics';

function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export function usePaperSession() {
  const [activeCode, setActiveCode] = useState<string | null>(() => getPaperCodeFromUrl());
  const [creds, setCreds] = useState<PaperSessionCredentials | null>(() => {
    const code = getPaperCodeFromUrl();
    return code ? loadPaperCredentials(code) : null;
  });
  const [view, setView] = useState<PaperSessionView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [countdownSec, setCountdownSec] = useState(0);
  const [isUnfolded, setIsUnfolded] = useState(false);
  const [muted, setMuted] = useState<boolean>(() => isPaperSoundMuted());
  const [pollNonce, setPollNonce] = useState(0);

  const credsRef = useRef(creds);
  credsRef.current = creds;
  const viewRef = useRef(view);
  viewRef.current = view;
  const clockOffsetRef = useRef(0);
  const lastSecRef = useRef<number | null>(null);
  const unfoldedRef = useRef(false);

  const applyView = useCallback((next: PaperSessionView) => {
    clockOffsetRef.current = next.serverNow - Date.now();
    setView(next);
  }, []);

  const mergeCredentials = useCallback((result: PaperApiResult) => {
    const incoming = result.credentials;
    if (!incoming?.code) return;
    const existing =
      credsRef.current && credsRef.current.code === incoming.code ? credsRef.current : null;
    const merged: PaperSessionCredentials = {
      code: incoming.code,
      hostToken: incoming.hostToken ?? existing?.hostToken,
      playerId: incoming.playerId ?? existing?.playerId,
      playerToken: incoming.playerToken ?? existing?.playerToken,
      playerName: incoming.playerName ?? existing?.playerName,
    };
    savePaperCredentials(merged);
    credsRef.current = merged;
    setCreds(merged);
  }, []);

  const refresh = useCallback(async () => {
    if (!activeCode) return;
    try {
      const result = await fetchPaperSession(activeCode, credsRef.current);
      applyView(result.view);
      setError(null);
    } catch (err) {
      if (err instanceof PaperApiError && err.status === 404) {
        setView(null);
        setError('Session not found or expired. Check the code and try again.');
      } else {
        setError(err instanceof Error ? err.message : 'Connection problem.');
      }
    } finally {
      setLoading(false);
    }
  }, [activeCode, applyView]);

  // Visibility-aware smart polling.
  useEffect(() => {
    if (!activeCode) return undefined;
    let cancelled = false;
    let timer: number | undefined;
    setLoading(viewRef.current?.code !== activeCode);

    const loop = async () => {
      if (cancelled) return;
      if (!document.hidden) await refresh();
      if (cancelled) return;
      const v = viewRef.current;
      let interval = 2500;
      if (v?.status === 'drawing') interval = 2000;
      if (v?.status === 'revealed') {
        const remaining = (v.revealAt ?? 0) - (Date.now() + clockOffsetRef.current);
        interval = v.boardRevealed ? 8000 : remaining > -1500 ? 1000 : 2500;
      }
      timer = window.setTimeout(() => void loop(), interval);
    };

    const onVisibility = () => {
      if (!document.hidden) {
        window.clearTimeout(timer);
        void loop();
      }
    };

    void loop();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [activeCode, refresh, pollNonce]);

  // Synchronized 3-2-1 countdown using server clock offset.
  const status = view?.status;
  const revealAt = view?.revealAt ?? null;
  useEffect(() => {
    if (status !== 'revealed' || !revealAt) {
      setCountdownSec(0);
      setIsUnfolded(false);
      lastSecRef.current = null;
      unfoldedRef.current = false;
      return undefined;
    }
    lastSecRef.current = null;
    unfoldedRef.current = false;

    const tick = () => {
      const remaining = revealAt - (Date.now() + clockOffsetRef.current);
      if (remaining > 0) {
        const sec = Math.min(3, Math.max(1, Math.ceil(remaining / 1000)));
        setCountdownSec(sec);
        setIsUnfolded(false);
        if (lastSecRef.current !== sec) {
          lastSecRef.current = sec;
          playTick(sec === 1);
          triggerHaptic(12);
        }
      } else {
        setCountdownSec(0);
        if (!unfoldedRef.current) {
          unfoldedRef.current = true;
          setIsUnfolded(true);
          playChime();
          triggerHaptic([25, 35, 50]);
        }
      }
    };
    tick();
    const id = window.setInterval(tick, 100);
    return () => window.clearInterval(id);
  }, [status, revealAt]);

  const run = useCallback(
    async (fn: () => Promise<PaperApiResult>): Promise<boolean> => {
      setBusy(true);
      setError(null);
      try {
        const result = await fn();
        mergeCredentials(result);
        applyView(result.view);
        setActiveCode(result.view.code);
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Something went wrong.');
        // Re-sync after contention errors (e.g. slip taken).
        void refresh();
        return false;
      } finally {
        setBusy(false);
      }
    },
    [applyView, mergeCredentials, refresh]
  );

  const act = useCallback(
    (action: string, payload: Record<string, unknown> = {}) =>
      run(() =>
        postPaperAction(action, { code: activeCode, ...payload }, credsRef.current)
      ),
    [run, activeCode]
  );

  const openSession = useCallback((rawCode: string) => {
    const code = normalizeCode(rawCode);
    if (code.length !== 6) {
      setError('Enter the 6-character session code.');
      return false;
    }
    setError(null);
    setView(null);
    setCreds(loadPaperCredentials(code));
    setActiveCode(code);
    return true;
  }, []);

  const createSession = useCallback(
    (input: {
      title: string;
      hostName: string;
      hostPin: string;
      hostParticipates: boolean;
      initialPlayerNames?: string[];
    }) => run(() => postPaperAction('create', input, null)),
    [run]
  );

  const hostLogin = useCallback(
    (rawCode: string, hostPin: string) =>
      run(() =>
        postPaperAction('host-login', { code: normalizeCode(rawCode), hostPin }, null)
      ),
    [run]
  );

  const joinSession = useCallback(
    (input: { code?: string; playerName?: string; claimPlayerId?: string }) => {
      const targetCode = input.code ? normalizeCode(input.code) : activeCode;
      return run(() =>
        postPaperAction(
          'join',
          {
            code: targetCode,
            playerName: input.playerName,
            claimPlayerId: input.claimPlayerId,
          },
          credsRef.current
        )
      );
    },
    [run, activeCode]
  );

  const exitSession = useCallback(() => {
    setActiveCode(null);
    setView(null);
    setCreds(null);
    setError(null);
    if (typeof window !== 'undefined' && window.location.search.includes('paper=')) {
      const url = new URL(window.location.href);
      url.searchParams.delete('paper');
      window.history.replaceState({}, '', url.toString());
    }
  }, []);

  const forgetSession = useCallback(() => {
    if (activeCode) clearPaperCredentials(activeCode);
    exitSession();
  }, [activeCode, exitSession]);

  const resumeSaved = useCallback(() => {
    const saved = loadPaperCredentials();
    if (!saved) return false;
    setCreds(saved);
    setActiveCode(saved.code);
    return true;
  }, []);

  const toggleMuted = useCallback(() => {
    setMuted((prev) => {
      setPaperSoundMuted(!prev);
      return !prev;
    });
  }, []);

  const role = useMemo<'host' | 'player' | 'visitor'>(() => {
    if (view?.isHost) return 'host';
    if (view?.myPlayer) return 'player';
    return 'visitor';
  }, [view]);

  return {
    activeCode,
    creds,
    view,
    role,
    error,
    busy,
    loading,
    countdownSec,
    isUnfolded,
    muted,
    savedCredentials: activeCode ? null : loadPaperCredentials(),
    toggleMuted,
    clearError: () => setError(null),
    refresh: () => {
      setPollNonce((n) => n + 1);
    },
    openSession,
    createSession,
    hostLogin,
    joinSession,
    exitSession,
    forgetSession,
    resumeSaved,
    hostAddPlayers: (names: string[]) => act('host-add-player', { names }),
    resetPlayerDevice: (playerId: string) => act('reset-player-device', { playerId }),
    kickPlayer: (playerId: string) => act('kick', { playerId }),
    leaveSession: async () => {
      const ok = await act('leave');
      if (ok) forgetSession();
      return ok;
    },
    startDraw: () => act('start-draw'),
    pickSlip: (slipIndex: number) => act('pick-slip', { slipIndex }),
    revealNow: (autoPickRemaining = false) => act('reveal', { autoPickRemaining }),
    toggleRevealBoard: (revealed: boolean) => act('reveal-board', { revealed }),
    resetRound: () => act('reset'),
  };
}
