import type {
  CreateGameInput,
  GameResponse,
  GamesListResponse,
  HealthResponse,
  SettleRequest,
  UpdateGameInput,
} from '../../shared/types.ts';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  const data = (await res.json().catch(() => null)) as ({ error?: string } & T) | null;
  if (!res.ok) {
    throw new Error(data?.error ?? `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  health(): Promise<HealthResponse> {
    return requestJson<HealthResponse>('/api/health');
  },

  listGames(): Promise<GamesListResponse> {
    return requestJson<GamesListResponse>('/api/games');
  },

  getGame(id: string): Promise<GameResponse> {
    return requestJson<GameResponse>(`/api/games/${encodeURIComponent(id)}`);
  },

  createGame(input: CreateGameInput): Promise<GameResponse> {
    return requestJson<GameResponse>('/api/games', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  updateGame(id: string, patch: UpdateGameInput): Promise<GameResponse> {
    return requestJson<GameResponse>(`/api/games/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  resetRounds(id: string): Promise<GameResponse> {
    return requestJson<GameResponse>(`/api/games/${encodeURIComponent(id)}?mode=reset`, {
      method: 'DELETE',
    });
  },

  deleteGame(id: string): Promise<{ ok: true; deletedId: string }> {
    return requestJson<{ ok: true; deletedId: string }>(`/api/games/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  addRound(id: string, entries: Record<string, number>): Promise<GameResponse> {
    return requestJson<GameResponse>(`/api/games/${encodeURIComponent(id)}/rounds`, {
      method: 'POST',
      body: JSON.stringify({ entries }),
    });
  },

  updateRound(id: string, roundId: string, entries: Record<string, number>): Promise<GameResponse> {
    return requestJson<GameResponse>(`/api/games/${encodeURIComponent(id)}/rounds`, {
      method: 'PATCH',
      body: JSON.stringify({ roundId, entries }),
    });
  },

  deleteRound(id: string, roundId?: string): Promise<GameResponse> {
    const query = roundId ? `?roundId=${encodeURIComponent(roundId)}` : '';
    return requestJson<GameResponse>(`/api/games/${encodeURIComponent(id)}/rounds${query}`, {
      method: 'DELETE',
    });
  },

  settle(id: string, payload: SettleRequest): Promise<GameResponse> {
    return requestJson<GameResponse>(`/api/games/${encodeURIComponent(id)}/settle`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
