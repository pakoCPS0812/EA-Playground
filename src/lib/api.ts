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
import type {
  CreateTexasInput,
  TexasGameResponse,
  TexasListResponse,
  TexasPatchInput,
} from '../../shared/texas.ts';
import { dedupeInFlight, isCacheFresh, removeCached, setCached } from './cache.ts';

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
    return dedupeInFlight('auth:me', async () => {
      const res = await requestJson<AuthResponse>('/api/auth/me');
      setCached('auth:me', res);
      return res;
    });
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
    return dedupeInFlight('friends:list', async () => {
      const res = await requestJson<FriendsListResponse>('/api/friends');
      setCached('friends:list', res);
      return res;
    });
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
    return dedupeInFlight('games:list', async () => {
      const res = await requestJson<GamesListResponse>('/api/games');
      setCached('games:list', res);
      return res;
    });
  },

  getGame(id: string, inviteToken?: string | null): Promise<GameResponse> {
    const query = inviteToken ? `?invite=${encodeURIComponent(inviteToken)}` : '';
    const dedupeKey = inviteToken ? `game:${id}:inv:${inviteToken}` : `game:${id}`;
    return dedupeInFlight(dedupeKey, async () => {
      const res = await requestJson<GameResponse>(`/api/games/${encodeURIComponent(id)}${query}`);
      setCached(`game:${id}`, res);
      return res;
    });
  },

  async createGame(input: CreateGameInput): Promise<GameResponse> {
    const res = await requestJson<GameResponse>('/api/games', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    setCached(`game:${res.game.id}`, res);
    return res;
  },

  async saveGame(id: string, inviteToken?: string | null): Promise<GameResponse> {
    const res = await requestJson<GameResponse>(`/api/games/${encodeURIComponent(id)}/save`, {
      method: 'POST',
      body: JSON.stringify({ inviteToken: inviteToken ?? null }),
    });
    setCached(`game:${id}`, res);
    return res;
  },

  async unsaveGame(id: string): Promise<{ ok: true; isSaved: false }> {
    const res = await requestJson<{ ok: true; isSaved: false }>(
      `/api/games/${encodeURIComponent(id)}/save`,
      { method: 'DELETE' },
    );
    return res;
  },

  async updateGame(id: string, patch: UpdateGameInput): Promise<GameResponse> {
    const res = await requestJson<GameResponse>(`/api/games/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    setCached(`game:${id}`, res);
    return res;
  },

  async resetRounds(id: string): Promise<GameResponse> {
    const res = await requestJson<GameResponse>(
      `/api/games/${encodeURIComponent(id)}?mode=reset`,
      { method: 'DELETE' },
    );
    setCached(`game:${id}`, res);
    return res;
  },

  async deleteGame(id: string): Promise<{ ok: true; deletedId: string }> {
    const res = await requestJson<{ ok: true; deletedId: string }>(
      `/api/games/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
    removeCached(`game:${id}`);
    return res;
  },

  async addRound(
    id: string,
    entries: Record<string, number>,
    tieBreak?: { lastManLoserId?: string | null; tieBreakDraw?: Record<string, string> | null },
  ): Promise<GameResponse> {
    const res = await requestJson<GameResponse>(`/api/games/${encodeURIComponent(id)}/rounds`, {
      method: 'POST',
      body: JSON.stringify({
        entries,
        ...(tieBreak?.lastManLoserId !== undefined ? { lastManLoserId: tieBreak.lastManLoserId } : {}),
        ...(tieBreak?.tieBreakDraw !== undefined ? { tieBreakDraw: tieBreak.tieBreakDraw } : {}),
      }),
    });
    setCached(`game:${id}`, res);
    return res;
  },

  async updateRound(
    id: string,
    roundId: string,
    entries: Record<string, number>,
    tieBreak?: { lastManLoserId?: string | null; tieBreakDraw?: Record<string, string> | null },
  ): Promise<GameResponse> {
    const res = await requestJson<GameResponse>(`/api/games/${encodeURIComponent(id)}/rounds`, {
      method: 'PATCH',
      body: JSON.stringify({
        roundId,
        entries,
        ...(tieBreak?.lastManLoserId !== undefined ? { lastManLoserId: tieBreak.lastManLoserId } : {}),
        ...(tieBreak?.tieBreakDraw !== undefined ? { tieBreakDraw: tieBreak.tieBreakDraw } : {}),
      }),
    });
    setCached(`game:${id}`, res);
    return res;
  },

  async deleteRound(id: string, roundId?: string): Promise<GameResponse> {
    const query = roundId ? `?roundId=${encodeURIComponent(roundId)}` : '';
    const res = await requestJson<GameResponse>(
      `/api/games/${encodeURIComponent(id)}/rounds${query}`,
      { method: 'DELETE' },
    );
    setCached(`game:${id}`, res);
    return res;
  },

  async settle(id: string, payload: SettleRequest): Promise<GameResponse> {
    const res = await requestJson<GameResponse>(`/api/games/${encodeURIComponent(id)}/settle`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setCached(`game:${id}`, res);
    return res;
  },

  // Mahjong
  mahjongList(): Promise<MahjongListResponse> {
    return dedupeInFlight('mahjong:list', async () => {
      const res = await requestJson<MahjongListResponse>('/api/mahjong');
      setCached('mahjong:list', res);
      return res;
    });
  },

  mahjongGet(id: string, inviteToken?: string | null): Promise<MahjongGameResponse> {
    const params = new URLSearchParams({ id });
    if (inviteToken) params.set('invite', inviteToken);
    const dedupeKey = inviteToken ? `mahjong:${id}:inv:${inviteToken}` : `mahjong:${id}`;
    return dedupeInFlight(dedupeKey, async () => {
      const res = await requestJson<MahjongGameResponse>(`/api/mahjong?${params.toString()}`);
      setCached(`mahjong:${id}`, res);
      return res;
    });
  },

  async mahjongCreate(input: CreateMahjongInput): Promise<MahjongGameResponse> {
    const res = await requestJson<MahjongGameResponse>('/api/mahjong', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    setCached(`mahjong:${res.game.id}`, res);
    return res;
  },

  async mahjongPatch(
    id: string,
    patch: MahjongPatchInput,
  ): Promise<MahjongGameResponse | { ok: true; isSaved: false; storageBackend: string }> {
    const res = await requestJson<
      MahjongGameResponse | { ok: true; isSaved: false; storageBackend: string }
    >(`/api/mahjong?id=${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if ('game' in res) {
      setCached(`mahjong:${id}`, res);
    }
    return res;
  },

  async mahjongDelete(id: string): Promise<{ ok: true; deletedId: string }> {
    const res = await requestJson<{ ok: true; deletedId: string }>(
      `/api/mahjong?id=${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
    removeCached(`mahjong:${id}`);
    return res;
  },

  // Texas Hold'em
  texasList(): Promise<TexasListResponse> {
    return dedupeInFlight('texas:list', async () => {
      const res = await requestJson<TexasListResponse>('/api/texas');
      setCached('texas:list', res);
      return res;
    });
  },

  texasGet(id: string, inviteToken?: string | null): Promise<TexasGameResponse> {
    const params = new URLSearchParams({ id });
    if (inviteToken) params.set('invite', inviteToken);
    const dedupeKey = inviteToken ? `texas:${id}:inv:${inviteToken}` : `texas:${id}`;
    return dedupeInFlight(dedupeKey, async () => {
      const res = await requestJson<TexasGameResponse>(`/api/texas?${params.toString()}`);
      setCached(`texas:${id}`, res);
      return res;
    });
  },

  async texasCreate(input: CreateTexasInput): Promise<TexasGameResponse> {
    const res = await requestJson<TexasGameResponse>('/api/texas', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    setCached(`texas:${res.game.id}`, res);
    return res;
  },

  async texasPatch(
    id: string,
    patch: TexasPatchInput,
  ): Promise<TexasGameResponse | { ok: true; isSaved: false; storageBackend: string }> {
    const res = await requestJson<
      TexasGameResponse | { ok: true; isSaved: false; storageBackend: string }
    >(`/api/texas?id=${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if ('game' in res) {
      setCached(`texas:${id}`, res);
    }
    return res;
  },

  async texasDelete(id: string): Promise<{ ok: true; deletedId: string }> {
    const res = await requestJson<{ ok: true; deletedId: string }>(
      `/api/texas?id=${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
    removeCached(`texas:${id}`);
    return res;
  },
};

export function prefetchGame(slug: 'big-two' | 'mahjong' | 'texas-holdem', id: string): void {
  if (!id || id.startsWith('local_')) return;
  const cacheKey =
    slug === 'mahjong'
      ? `mahjong:${id}`
      : slug === 'texas-holdem'
        ? `texas:${id}`
        : `game:${id}`;
  if (isCacheFresh(cacheKey, 15_000)) return;
  const promise =
    slug === 'mahjong'
      ? api.mahjongGet(id)
      : slug === 'texas-holdem'
        ? api.texasGet(id)
        : api.getGame(id);
  void promise.catch(() => {
    // Best-effort prefetch; ignore network or permission errors.
  });
}
