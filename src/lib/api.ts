import type {
  AdminUsersResponse,
  AuthResponse,
  CreateGameInput,
  FriendGamesResponse,
  FriendsListResponse,
  GameResponse,
  GamesListResponse,
  HealthResponse,
  SettleRequest,
  UpdateGameInput,
} from '../../shared/types.ts';
import type {
  CreateMahjongInput,
  MahjongGameResponse,
  MahjongListResponse,
  MahjongPatchInput,
} from '../../shared/mahjong.ts';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  const data = (await res.json().catch(() => null)) as ({ error?: string } & T) | null;
  if (!res.ok) {
    throw new ApiError(data?.error ?? `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

export const api = {
  health(): Promise<HealthResponse> {
    return requestJson<HealthResponse>('/api/health');
  },

  // Auth
  authMe(): Promise<AuthResponse> {
    return requestJson<AuthResponse>('/api/auth/me');
  },

  authLogin(username: string, password: string): Promise<AuthResponse> {
    return requestJson<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
  },

  authRegister(input: {
    username: string;
    displayName?: string;
    password: string;
  }): Promise<AuthResponse> {
    return requestJson<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  authLogout(): Promise<{ ok: true }> {
    return requestJson<{ ok: true }>('/api/auth/logout', { method: 'POST' });
  },

  // Friends
  listFriends(): Promise<FriendsListResponse> {
    return requestJson<FriendsListResponse>('/api/friends');
  },

  getFriendGames(userId: string): Promise<FriendGamesResponse> {
    return requestJson<FriendGamesResponse>(`/api/friends?userId=${encodeURIComponent(userId)}`);
  },

  sendFriendRequest(
    username: string,
  ): Promise<FriendsListResponse & { autoAccepted: boolean }> {
    return requestJson<FriendsListResponse & { autoAccepted: boolean }>('/api/friends', {
      method: 'POST',
      body: JSON.stringify({ username }),
    });
  },

  respondFriendRequest(
    requesterId: string,
    action: 'accept' | 'decline',
  ): Promise<FriendsListResponse> {
    return requestJson<FriendsListResponse>('/api/friends', {
      method: 'PATCH',
      body: JSON.stringify({ requesterId, action }),
    });
  },

  removeFriend(userId: string): Promise<FriendsListResponse> {
    return requestJson<FriendsListResponse>(`/api/friends?userId=${encodeURIComponent(userId)}`, {
      method: 'DELETE',
    });
  },

  // Admin
  adminListUsers(): Promise<AdminUsersResponse> {
    return requestJson<AdminUsersResponse>('/api/admin/users');
  },

  adminResetPassword(userId: string, newPassword: string): Promise<AdminUsersResponse> {
    return requestJson<AdminUsersResponse>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify({ action: 'resetPassword', userId, newPassword }),
    });
  },

  adminSetRole(userId: string, isAdmin: boolean): Promise<AdminUsersResponse> {
    return requestJson<AdminUsersResponse>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify({ action: 'setRole', userId, isAdmin }),
    });
  },

  // Games
  listGames(): Promise<GamesListResponse> {
    return requestJson<GamesListResponse>('/api/games');
  },

  getGame(id: string, inviteToken?: string | null): Promise<GameResponse> {
    const query = inviteToken ? `?invite=${encodeURIComponent(inviteToken)}` : '';
    return requestJson<GameResponse>(`/api/games/${encodeURIComponent(id)}${query}`);
  },

  createGame(input: CreateGameInput): Promise<GameResponse> {
    return requestJson<GameResponse>('/api/games', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  saveGame(id: string, inviteToken?: string | null): Promise<GameResponse> {
    return requestJson<GameResponse>(`/api/games/${encodeURIComponent(id)}/save`, {
      method: 'POST',
      body: JSON.stringify({ inviteToken: inviteToken ?? null }),
    });
  },

  unsaveGame(id: string): Promise<{ ok: true; isSaved: false }> {
    return requestJson<{ ok: true; isSaved: false }>(`/api/games/${encodeURIComponent(id)}/save`, {
      method: 'DELETE',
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

  addRound(
    id: string,
    entries: Record<string, number>,
    tieBreak?: { lastManLoserId?: string | null; tieBreakDraw?: Record<string, string> | null },
  ): Promise<GameResponse> {
    return requestJson<GameResponse>(`/api/games/${encodeURIComponent(id)}/rounds`, {
      method: 'POST',
      body: JSON.stringify({
        entries,
        ...(tieBreak?.lastManLoserId !== undefined ? { lastManLoserId: tieBreak.lastManLoserId } : {}),
        ...(tieBreak?.tieBreakDraw !== undefined ? { tieBreakDraw: tieBreak.tieBreakDraw } : {}),
      }),
    });
  },

  updateRound(
    id: string,
    roundId: string,
    entries: Record<string, number>,
    tieBreak?: { lastManLoserId?: string | null; tieBreakDraw?: Record<string, string> | null },
  ): Promise<GameResponse> {
    return requestJson<GameResponse>(`/api/games/${encodeURIComponent(id)}/rounds`, {
      method: 'PATCH',
      body: JSON.stringify({
        roundId,
        entries,
        ...(tieBreak?.lastManLoserId !== undefined ? { lastManLoserId: tieBreak.lastManLoserId } : {}),
        ...(tieBreak?.tieBreakDraw !== undefined ? { tieBreakDraw: tieBreak.tieBreakDraw } : {}),
      }),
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

  // Mahjong
  mahjongList(): Promise<MahjongListResponse> {
    return requestJson<MahjongListResponse>('/api/mahjong');
  },

  mahjongGet(id: string, inviteToken?: string | null): Promise<MahjongGameResponse> {
    const params = new URLSearchParams({ id });
    if (inviteToken) params.set('invite', inviteToken);
    return requestJson<MahjongGameResponse>(`/api/mahjong?${params.toString()}`);
  },

  mahjongCreate(input: CreateMahjongInput): Promise<MahjongGameResponse> {
    return requestJson<MahjongGameResponse>('/api/mahjong', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  mahjongPatch(
    id: string,
    patch: MahjongPatchInput,
  ): Promise<MahjongGameResponse | { ok: true; isSaved: false; storageBackend: string }> {
    return requestJson(`/api/mahjong?id=${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  mahjongDelete(id: string): Promise<{ ok: true; deletedId: string }> {
    return requestJson<{ ok: true; deletedId: string }>(
      `/api/mahjong?id=${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  },
};
