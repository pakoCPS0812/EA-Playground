import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { GameHub } from './components/GameHub.tsx';
import { RecordsLoadingSkeleton, TableLoadingSkeleton } from './components/LoadingSkeleton.tsx';
import type { GameSlug } from './lib/gamesCatalog.ts';
import {
  loadBigTwoPage,
  loadMahjongPage,
  loadRecordsPage,
  loadSpinWheelPage,
  loadTexasPage,
  preloadRoute,
} from './lib/preload.ts';
import { applyTheme, getInitialTheme, type ThemeId } from './lib/themes.ts';

const BigTwoPage = lazy(() => loadBigTwoPage().then((m) => ({ default: m.BigTwoPage })));
const MahjongPage = lazy(() => loadMahjongPage().then((m) => ({ default: m.MahjongPage })));
const TexasPage = lazy(() => loadTexasPage().then((m) => ({ default: m.TexasPage })));
const SpinWheelPage = lazy(() => loadSpinWheelPage().then((m) => ({ default: m.SpinWheelPage })));
const RecordsPage = lazy(() => loadRecordsPage().then((m) => ({ default: m.RecordsPage })));

type RouteState =
  | { page: 'hub' }
  | { page: 'records' }
  | { page: 'spin-wheel' }
  | { page: 'big-two'; gameId: string | null; inviteToken: string | null }
  | { page: 'mahjong'; gameId: string | null; inviteToken: string | null }
  | { page: 'texas-holdem'; gameId: string | null; inviteToken: string | null };

function parseRoute(): RouteState {
  try {
    const pathname = window.location.pathname;
    const params = new URLSearchParams(window.location.search);
    const gameId = params.get('game');
    const inviteToken = params.get('invite');
    if (pathname.startsWith('/records')) {
      return { page: 'records' };
    }
    if (pathname.startsWith('/spin-wheel')) {
      return { page: 'spin-wheel' };
    }
    if (pathname.startsWith('/mahjong')) {
      return { page: 'mahjong', gameId, inviteToken };
    }
    if (pathname.startsWith('/texas')) {
      return { page: 'texas-holdem', gameId, inviteToken };
    }
    if (pathname.startsWith('/big-two') || gameId) {
      return { page: 'big-two', gameId, inviteToken };
    }
    if (params.get('paper') || params.get('w')) {
      return { page: 'spin-wheel' };
    }
  } catch {
    // Default to hub on parse errors.
  }
  return { page: 'hub' };
}

export function App() {
  const [theme, setTheme] = useState<ThemeId>(() => getInitialTheme());
  const [route, setRoute] = useState<RouteState>(() => parseRoute());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    function handlePopState() {
      setRoute(parseRoute());
    }
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    const preloadAll = () => {
      preloadRoute('big-two');
      preloadRoute('mahjong');
      preloadRoute('texas-holdem');
      preloadRoute('spin-wheel');
      preloadRoute('records');
    };
    const win = window as typeof window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(preloadAll, { timeout: 2500 });
      return () => win.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(preloadAll, 1200);
    return () => window.clearTimeout(timer);
  }, []);

  const openGame = useCallback((slug: GameSlug, gameId?: string) => {
    if (slug === 'spin-wheel') {
      preloadRoute('spin-wheel');
      try {
        window.history.pushState({}, '', '/spin-wheel');
      } catch {
        // Ignore history API restrictions.
      }
      setRoute({ page: 'spin-wheel' });
      return;
    }
    if (slug !== 'big-two' && slug !== 'mahjong' && slug !== 'texas-holdem') return;
    preloadRoute(slug);
    const base =
      slug === 'mahjong' ? '/mahjong' : slug === 'texas-holdem' ? '/texas' : '/big-two';
    const nextUrl = gameId ? `${base}?game=${encodeURIComponent(gameId)}` : base;
    try {
      window.history.pushState({}, '', nextUrl);
    } catch {
      // Ignore history API restrictions.
    }
    setRoute({ page: slug, gameId: gameId ?? null, inviteToken: null });
  }, []);

  const backToHub = useCallback(() => {
    try {
      window.history.pushState({}, '', '/');
    } catch {
      // Ignore history API restrictions.
    }
    setRoute({ page: 'hub' });
  }, []);

  const openRecords = useCallback(() => {
    preloadRoute('records');
    try {
      window.history.pushState({}, '', '/records');
    } catch {
      // Ignore history API restrictions.
    }
    setRoute({ page: 'records' });
  }, []);

  const tableFallback = (
    <div className="min-h-screen">
      <div className="mx-auto max-w-7xl px-2 sm:px-4 py-6">
        <TableLoadingSkeleton />
      </div>
    </div>
  );

  const recordsFallback = (
    <div className="min-h-screen">
      <div className="mx-auto max-w-6xl px-3 sm:px-4 py-6">
        <RecordsLoadingSkeleton />
      </div>
    </div>
  );

  const content =
    route.page === 'records' ? (
      <Suspense fallback={recordsFallback}>
        <RecordsPage
          theme={theme}
          onChangeTheme={setTheme}
          onBackToHub={backToHub}
          onOpenGame={openGame}
        />
      </Suspense>
    ) : route.page === 'spin-wheel' ? (
      <Suspense fallback={tableFallback}>
        <SpinWheelPage
          theme={theme}
          onChangeTheme={setTheme}
          onBackToHub={backToHub}
          onOpenRecords={openRecords}
        />
      </Suspense>
    ) : route.page === 'big-two' ? (
      <Suspense fallback={tableFallback}>
        <BigTwoPage
          theme={theme}
          initialGameId={route.gameId}
          initialInviteToken={route.inviteToken}
          onChangeTheme={setTheme}
          onBackToHub={backToHub}
          onOpenRecords={openRecords}
        />
      </Suspense>
    ) : route.page === 'mahjong' ? (
      <Suspense fallback={tableFallback}>
        <MahjongPage
          theme={theme}
          initialGameId={route.gameId}
          initialInviteToken={route.inviteToken}
          onChangeTheme={setTheme}
          onBackToHub={backToHub}
          onOpenRecords={openRecords}
          onOpenBigTwoGame={(id) => openGame('big-two', id)}
        />
      </Suspense>
    ) : route.page === 'texas-holdem' ? (
      <Suspense fallback={tableFallback}>
        <TexasPage
          theme={theme}
          initialGameId={route.gameId}
          initialInviteToken={route.inviteToken}
          onChangeTheme={setTheme}
          onBackToHub={backToHub}
          onOpenRecords={openRecords}
          onOpenBigTwoGame={(id) => openGame('big-two', id)}
        />
      </Suspense>
    ) : (
      <GameHub
        theme={theme}
        onChangeTheme={setTheme}
        onOpenGame={openGame}
        onOpenRecords={openRecords}
      />
    );

  return (
    <div key={route.page} className="page-enter">
      {content}
    </div>
  );
}
