import { useCallback, useEffect, useState } from 'react';
import { GameHub } from './components/GameHub.tsx';
import { BigTwoPage } from './pages/BigTwoPage.tsx';
import type { GameSlug } from './lib/gamesCatalog.ts';
import { applyTheme, getInitialTheme, type ThemeId } from './lib/themes.ts';

type RouteState =
  | { page: 'hub' }
  | { page: 'big-two'; gameId: string | null; inviteToken: string | null };

function parseRoute(): RouteState {
  try {
    const pathname = window.location.pathname;
    const params = new URLSearchParams(window.location.search);
    const gameId = params.get('game');
    const inviteToken = params.get('invite');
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
    if (slug !== 'big-two') return;
    const nextUrl = gameId ? `/big-two?game=${encodeURIComponent(gameId)}` : '/big-two';
    try {
      window.history.pushState({}, '', nextUrl);
    } catch {
      // Ignore history API restrictions.
    }
    setRoute({ page: 'big-two', gameId: gameId ?? null, inviteToken: null });
  }, []);

  const backToHub = useCallback(() => {
    try {
      window.history.pushState({}, '', '/');
    } catch {
      // Ignore history API restrictions.
    }
    setRoute({ page: 'hub' });
  }, []);

  if (route.page === 'big-two') {
    return (
      <BigTwoPage
        theme={theme}
        initialGameId={route.gameId}
        initialInviteToken={route.inviteToken}
        onChangeTheme={setTheme}
        onBackToHub={backToHub}
      />
    );
  }

  return (
    <GameHub
      theme={theme}
      onChangeTheme={setTheme}
      onOpenGame={openGame}
    />
  );
}
