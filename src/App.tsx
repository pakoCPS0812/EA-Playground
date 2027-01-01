import { useCallback, useEffect, useState } from 'react';
import { GameHub } from './components/GameHub.tsx';
import { BigTwoPage } from './pages/BigTwoPage.tsx';
import { MahjongPage } from './pages/MahjongPage.tsx';
import { RecordsPage } from './pages/RecordsPage.tsx';
import type { GameSlug } from './lib/gamesCatalog.ts';
import { applyTheme, getInitialTheme, type ThemeId } from './lib/themes.ts';

type RouteState =
  | { page: 'hub' }
  | { page: 'records' }
  | { page: 'big-two'; gameId: string | null; inviteToken: string | null }
  | { page: 'mahjong'; gameId: string | null; inviteToken: string | null };

function parseRoute(): RouteState {
  try {
    const pathname = window.location.pathname;
    const params = new URLSearchParams(window.location.search);
    const gameId = params.get('game');
    const inviteToken = params.get('invite');
    if (pathname.startsWith('/records')) {
      return { page: 'records' };
    }
    if (pathname.startsWith('/mahjong')) {
      return { page: 'mahjong', gameId, inviteToken };
    }
    if (pathname.startsWith('/big-two') || gameId) {
      return { page: 'big-two', gameId, inviteToken };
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

  const openGame = useCallback((slug: GameSlug, gameId?: string) => {
    if (slug !== 'big-two' && slug !== 'mahjong') return;
    const base = slug === 'mahjong' ? '/mahjong' : '/big-two';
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
    try {
      window.history.pushState({}, '', '/records');
    } catch {
      // Ignore history API restrictions.
    }
    setRoute({ page: 'records' });
  }, []);

  const content =
    route.page === 'records' ? (
      <RecordsPage
        theme={theme}
        onChangeTheme={setTheme}
        onBackToHub={backToHub}
        onOpenGame={openGame}
      />
    ) : route.page === 'big-two' ? (
      <BigTwoPage
        theme={theme}
        initialGameId={route.gameId}
        initialInviteToken={route.inviteToken}
        onChangeTheme={setTheme}
        onBackToHub={backToHub}
        onOpenRecords={openRecords}
      />
    ) : route.page === 'mahjong' ? (
      <MahjongPage
        theme={theme}
        initialGameId={route.gameId}
        initialInviteToken={route.inviteToken}
        onChangeTheme={setTheme}
        onBackToHub={backToHub}
        onOpenRecords={openRecords}
        onOpenBigTwoGame={(id) => openGame('big-two', id)}
      />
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
