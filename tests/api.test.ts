import { beforeEach, describe, expect, it } from 'vitest';
import { GET as authMe, POST as authPost } from '../api/auth/[action].ts';
import {
  DELETE as deleteFriend,
  GET as getFriends,
  PATCH as respondFriend,
  POST as requestFriend,
} from '../api/friends/index.ts';
import { GET as adminListUsers, POST as adminUserAction } from '../api/admin/users.ts';
import { GET as listGames, POST as createGame } from '../api/games/index.ts';
import { DELETE as deleteGame, GET as getGame, PATCH as updateGame } from '../api/games/[id].ts';
import { POST as addRound } from '../api/games/[id]/rounds.ts';
import { POST as settleGame } from '../api/games/[id]/settle.ts';
import { POST as saveGame } from '../api/games/[id]/save.ts';
import { clearMemoryStoreForTests, getUpstashCredentials } from '../api/_lib/store.ts';
import { computePlayerSummary } from '../shared/scoring.ts';
import type {
  AdminUsersResponse,
  AuthResponse,
  FriendGamesResponse,
  FriendsListResponse,
  GameResponse,
  GamesListResponse,
} from '../shared/types.ts';

function extractCookie(res: Response): string {
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) throw new Error('Expected Set-Cookie header');
  return setCookie.split(';')[0];
}

function jsonReq(url: string, method: string, body?: unknown, cookie?: string): Request {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (cookie) headers.cookie = cookie;
  return new Request(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

async function registerHelper(username: string, password: string, displayName?: string) {
  const res = await authPost(
    jsonReq('http://localhost/api/auth/register', 'POST', { username, password, displayName }),
  );
  expect(res.status).toBe(201);
  const data = (await res.json()) as AuthResponse;
  return { user: data.user!, cookie: extractCookie(res) };
}

describe('Big Two Scoreboard API — auth, permissions, friends, end session, admin', () => {
  beforeEach(() => {
    clearMemoryStoreForTests();
  });

  it('supports full host gameplay (5-player custom 雙炒/三炒, swap, sat-out, 找數, end/reopen session)', async () => {
    const host = await registerHelper('alice', 'password123', 'Alice');

    // 1. Create 5-player game with custom rules (8+ = 2x, 11+ = 3x)
    const createRes = await createGame(
      jsonReq(
        'http://localhost/api/games',
        'POST',
        {
          title: 'Friday Table',
          playerNames: ['Alice', 'Bob', 'Carol', 'Dave', 'Eve'],
          rules: { enabled: true, doubleAt: 8, tripleAt: 11 },
        },
        host.cookie,
      ),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as GameResponse;
    expect(created.storageBackend).toBe('memory');
    expect(created.role).toBe('host');
    expect(created.game.inviteToken).toBeTruthy();
    expect(created.game.status).toBe('active');
    expect(created.game.startedAt).toBeTruthy();
    expect(created.game.endedAt).toBeNull();

    const gameId = created.game.id;
    const [p1, p2, p3, p4] = created.game.activePlayerIds;
    const p5 = created.game.players[4].id;

    // 2. Round 1 (Bob=8 -> 16, Carol=11 -> 33)
    const r1Res = await addRound(
      jsonReq(
        `http://localhost/api/games/${gameId}/rounds`,
        'POST',
        { entries: { [p1]: 0, [p2]: 8, [p3]: 11, [p4]: 2 } },
        host.cookie,
      ),
    );
    expect(r1Res.status).toBe(201);
    const afterR1 = ((await r1Res.json()) as GameResponse).game;
    expect(afterR1.rounds[0].entries[p5]).toBeUndefined();

    // 3. Swap Eve in for Dave
    const swapRes = await updateGame(
      jsonReq(
        `http://localhost/api/games/${gameId}`,
        'PATCH',
        { swapPlayer: { activePlayerId: p4, benchPlayerId: p5 } },
        host.cookie,
      ),
    );
    expect(swapRes.status).toBe(200);

    // 4. Round 2 — Dave sits out
    const r2Res = await addRound(
      jsonReq(
        `http://localhost/api/games/${gameId}/rounds`,
        'POST',
        { entries: { [p1]: 3, [p2]: 4, [p3]: 0, [p5]: 5 } },
        host.cookie,
      ),
    );
    expect(r2Res.status).toBe(201);
    const afterR2 = ((await r2Res.json()) as GameResponse).game;
    expect(afterR2.rounds[1].entries[p4]).toBeUndefined();
    expect(computePlayerSummary(p4, afterR2.rounds, afterR2.rules).roundsPlayed).toBe(1);

    // 5. End session -> records endedAt and blocks new rounds, still allows 找數
    const endRes = await updateGame(
      jsonReq(`http://localhost/api/games/${gameId}`, 'PATCH', { endSession: true }, host.cookie),
    );
    expect(endRes.status).toBe(200);
    const endedGame = ((await endRes.json()) as GameResponse).game;
    expect(endedGame.status).toBe('ended');
    expect(endedGame.endedAt).toBeTruthy();

    const blockedRoundRes = await addRound(
      jsonReq(
        `http://localhost/api/games/${gameId}/rounds`,
        'POST',
        { entries: { [p1]: 0, [p2]: 1, [p3]: 2, [p5]: 3 } },
        host.cookie,
      ),
    );
    expect(blockedRoundRes.status).toBe(400);

    const settleRes = await settleGame(
      jsonReq(
        `http://localhost/api/games/${gameId}/settle`,
        'POST',
        { mode: 'amount', playerId: p2, amount: 18 },
        host.cookie,
      ),
    );
    expect(settleRes.status).toBe(200);
    const afterSettle = (await settleRes.json()) as GameResponse;
    expect(afterSettle.meta?.settledNow).toBe(18);
    expect(
      computePlayerSummary(p2, afterSettle.game.rounds, afterSettle.game.rules).unpaidTotal,
    ).toBe(2);

    // 6. Reopen session restores active status
    const reopenRes = await updateGame(
      jsonReq(
        `http://localhost/api/games/${gameId}`,
        'PATCH',
        { reopenSession: true },
        host.cookie,
      ),
    );
    expect(reopenRes.status).toBe(200);
    expect(((await reopenRes.json()) as GameResponse).game.status).toBe('active');
  });

  it('enforces private tables, invite tokens, save flow, and host-only edits', async () => {
    const alice = await registerHelper('alice', 'alice123', 'Alice');
    const bob = await registerHelper('bob', 'bob12345', 'Bob');
    const carol = await registerHelper('carol', 'carol123', 'Carol');

    // Logged-out visitor sees empty list and cannot create games
    const anonList = (await (await listGames(new Request('http://localhost/api/games'))).json()) as GamesListResponse;
    expect(anonList.hosted).toHaveLength(0);
    expect(anonList.saved).toHaveLength(0);

    const anonCreate = await createGame(
      jsonReq('http://localhost/api/games', 'POST', {
        playerNames: ['A', 'B', 'C', 'D'],
        rules: { enabled: false, doubleAt: 10, tripleAt: 13 },
      }),
    );
    expect(anonCreate.status).toBe(401);

    // Alice creates a game
    const created = (await (
      await createGame(
        jsonReq(
          'http://localhost/api/games',
          'POST',
          {
            title: 'Alice Private Table',
            playerNames: ['Alice', 'Bob', 'Carol', 'Dave'],
            rules: { enabled: true, doubleAt: 10, tripleAt: 13 },
          },
          alice.cookie,
        ),
      )
    ).json()) as GameResponse;
    const gameId = created.game.id;
    const inviteToken = created.game.inviteToken!;

    // Bob cannot see Alice's game in list or fetch without invite token
    const bobList = (await (
      await listGames(new Request('http://localhost/api/games', { headers: { cookie: bob.cookie } }))
    ).json()) as GamesListResponse;
    expect(bobList.hosted).toHaveLength(0);
    expect(bobList.saved).toHaveLength(0);

    const bobNoInvite = await getGame(
      new Request(`http://localhost/api/games/${gameId}`, { headers: { cookie: bob.cookie } }),
    );
    expect(bobNoInvite.status).toBe(403);

    // Logged-out visitor CAN read with valid invite token (no inviteToken leaked)
    const anonWithInviteRes = await getGame(
      new Request(`http://localhost/api/games/${gameId}?invite=${inviteToken}`),
    );
    expect(anonWithInviteRes.status).toBe(200);
    const anonWithInvite = (await anonWithInviteRes.json()) as GameResponse;
    expect(anonWithInvite.role).toBe('viewer');
    expect(anonWithInvite.game.inviteToken).toBeUndefined();

    // Bob saves the game using invite token -> now readable without invite token
    const saveRes = await saveGame(
      jsonReq(`http://localhost/api/games/${gameId}/save`, 'POST', { inviteToken }, bob.cookie),
    );
    expect(saveRes.status).toBe(200);
    const bobSavedList = (await (
      await listGames(new Request('http://localhost/api/games', { headers: { cookie: bob.cookie } }))
    ).json()) as GamesListResponse;
    expect(bobSavedList.saved).toHaveLength(1);
    expect(bobSavedList.saved[0].id).toBe(gameId);

    // Bob still CANNOT edit scores/rounds/game settings
    const [p1, p2, p3, p4] = created.game.activePlayerIds;
    expect(
      (
        await addRound(
          jsonReq(
            `http://localhost/api/games/${gameId}/rounds`,
            'POST',
            { entries: { [p1]: 0, [p2]: 1, [p3]: 2, [p4]: 3 } },
            bob.cookie,
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await settleGame(
          jsonReq(
            `http://localhost/api/games/${gameId}/settle`,
            'POST',
            { mode: 'player_all', playerId: p2 },
            bob.cookie,
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await updateGame(
          jsonReq(`http://localhost/api/games/${gameId}`, 'PATCH', { title: 'Hacked' }, bob.cookie),
        )
      ).status,
    ).toBe(403);

    // Alice rotates invite token -> old link rejected for Carol
    await updateGame(
      jsonReq(`http://localhost/api/games/${gameId}`, 'PATCH', { rotateInvite: true }, alice.cookie),
    );
    const carolOldInvite = await getGame(
      new Request(`http://localhost/api/games/${gameId}?invite=${inviteToken}`, {
        headers: { cookie: carol.cookie },
      }),
    );
    expect(carolOldInvite.status).toBe(403);
  });

  it('allows only the host to delete a game record (including ended) and cleans up hosted/saved lists', async () => {
    const alice = await registerHelper('alice', 'alice123', 'Alice');
    const bob = await registerHelper('bob', 'bob12345', 'Bob');

    const created = (await (
      await createGame(
        jsonReq(
          'http://localhost/api/games',
          'POST',
          {
            title: 'Delete Me Table',
            playerNames: ['Alice', 'Bob', 'Carol', 'Dave'],
            rules: { enabled: true, doubleAt: 10, tripleAt: 13 },
          },
          alice.cookie,
        ),
      )
    ).json()) as GameResponse;
    const gameId = created.game.id;
    const inviteToken = created.game.inviteToken!;

    // Bob saves the table so we verify saved list cleanup on delete
    await saveGame(
      jsonReq(`http://localhost/api/games/${gameId}/save`, 'POST', { inviteToken }, bob.cookie),
    );

    // End the session first (ended records must still be deletable)
    const endRes = await updateGame(
      jsonReq(`http://localhost/api/games/${gameId}`, 'PATCH', { endSession: true }, alice.cookie),
    );
    expect(endRes.status).toBe(200);

    // Unauthenticated DELETE -> 401
    const anonDel = await deleteGame(
      new Request(`http://localhost/api/games/${gameId}`, { method: 'DELETE' }),
    );
    expect(anonDel.status).toBe(401);

    // Non-host DELETE -> 403
    const bobDel = await deleteGame(
      new Request(`http://localhost/api/games/${gameId}`, {
        method: 'DELETE',
        headers: { cookie: bob.cookie },
      }),
    );
    expect(bobDel.status).toBe(403);

    // Host DELETE -> 200
    const aliceDel = await deleteGame(
      new Request(`http://localhost/api/games/${gameId}`, {
        method: 'DELETE',
        headers: { cookie: alice.cookie },
      }),
    );
    expect(aliceDel.status).toBe(200);

    // Subsequent GET -> 404
    const afterGet = await getGame(
      new Request(`http://localhost/api/games/${gameId}`, { headers: { cookie: alice.cookie } }),
    );
    expect(afterGet.status).toBe(404);

    // Gone from host's hosted list and guest's saved list
    const aliceList = (await (
      await listGames(new Request('http://localhost/api/games', { headers: { cookie: alice.cookie } }))
    ).json()) as GamesListResponse;
    expect(aliceList.hosted.some((g) => g.id === gameId)).toBe(false);

    const bobList = (await (
      await listGames(new Request('http://localhost/api/games', { headers: { cookie: bob.cookie } }))
    ).json()) as GamesListResponse;
    expect(bobList.saved.some((g) => g.id === gameId)).toBe(false);
  });

  it('supports friend requests, viewing friend games, and revoking access on remove', async () => {
    const alice = await registerHelper('alice', 'alice123', 'Alice');
    const bob = await registerHelper('bob', 'bob12345', 'Bob');

    const created = (await (
      await createGame(
        jsonReq(
          'http://localhost/api/games',
          'POST',
          {
            title: 'Alice Live Game',
            playerNames: ['A', 'B', 'C', 'D'],
            rules: { enabled: true, doubleAt: 10, tripleAt: 13 },
          },
          alice.cookie,
        ),
      )
    ).json()) as GameResponse;

    // Bob requests Alice -> Alice accepts
    const reqRes = await requestFriend(
      jsonReq('http://localhost/api/friends', 'POST', { username: 'alice' }, bob.cookie),
    );
    expect(reqRes.status).toBe(201);

    const acceptRes = await respondFriend(
      jsonReq(
        'http://localhost/api/friends',
        'PATCH',
        { requesterId: bob.user.id, action: 'accept' },
        alice.cookie,
      ),
    );
    expect(acceptRes.status).toBe(200);

    // Bob sees Alice's live game count & list
    const bobFriends = (await (
      await getFriends(new Request('http://localhost/api/friends', { headers: { cookie: bob.cookie } }))
    ).json()) as FriendsListResponse;
    expect(bobFriends.friends).toHaveLength(1);
    expect(bobFriends.friends[0].activeGameCount).toBe(1);

    const friendGames = (await (
      await getFriends(
        new Request(`http://localhost/api/friends?userId=${alice.user.id}`, {
          headers: { cookie: bob.cookie },
        }),
      )
    ).json()) as FriendGamesResponse;
    expect(friendGames.games).toHaveLength(1);
    expect(friendGames.games[0].id).toBe(created.game.id);

    // Bob can read Alice's game without invite token
    const readRes = await getGame(
      new Request(`http://localhost/api/games/${created.game.id}`, {
        headers: { cookie: bob.cookie },
      }),
    );
    expect(readRes.status).toBe(200);

    // Removing friend revokes access
    await deleteFriend(
      new Request(`http://localhost/api/friends?userId=${alice.user.id}`, {
        method: 'DELETE',
        headers: { cookie: bob.cookie },
      }),
    );
    const revokedRes = await getGame(
      new Request(`http://localhost/api/games/${created.game.id}`, {
        headers: { cookie: bob.cookie },
      }),
    );
    expect(revokedRes.status).toBe(403);
  });

  it('allows first-user admin to list users (no passwordHash) and reset passwords (revoking old sessions)', async () => {
    const admin = await registerHelper('adminuser', 'admin123', 'Admin');
    const member = await registerHelper('member1', 'oldpass1', 'Member One');

    expect(admin.user.isAdmin).toBe(true);
    expect(member.user.isAdmin).toBe(false);

    // Non-admin rejected
    const forbidden = await adminListUsers(
      new Request('http://localhost/api/admin/users', { headers: { cookie: member.cookie } }),
    );
    expect(forbidden.status).toBe(403);

    // Admin lists users without exposing passwordHash
    const listRes = await adminListUsers(
      new Request('http://localhost/api/admin/users', { headers: { cookie: admin.cookie } }),
    );
    expect(listRes.status).toBe(200);
    const listData = (await listRes.json()) as AdminUsersResponse;
    expect(listData.users).toHaveLength(2);
    expect('passwordHash' in listData.users[0]).toBe(false);

    // Admin resets member1 password
    const resetRes = await adminUserAction(
      jsonReq(
        'http://localhost/api/admin/users',
        'POST',
        { action: 'resetPassword', userId: member.user.id, newPassword: 'newpassword9' },
        admin.cookie,
      ),
    );
    expect(resetRes.status).toBe(200);

    // Old session revoked
    const meOld = (await (
      await authMe(new Request('http://localhost/api/auth/me', { headers: { cookie: member.cookie } }))
    ).json()) as AuthResponse;
    expect(meOld.user).toBeNull();

    // Old password rejected, new password succeeds
    const oldLogin = await authPost(
      jsonReq('http://localhost/api/auth/login', 'POST', {
        username: 'member1',
        password: 'oldpass1',
      }),
    );
    expect(oldLogin.status).toBe(401);

    const newLogin = await authPost(
      jsonReq('http://localhost/api/auth/login', 'POST', {
        username: 'member1',
        password: 'newpassword9',
      }),
    );
    expect(newLogin.status).toBe(200);
  });

  it('resolves Upstash credentials from both UPSTASH_REDIS_REST_* and KV_REST_API_*', () => {
    const saved = {
      UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
      UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
      KV_REST_API_URL: process.env.KV_REST_API_URL,
      KV_REST_API_TOKEN: process.env.KV_REST_API_TOKEN,
    };

    try {
      delete process.env.UPSTASH_REDIS_REST_URL;
      delete process.env.UPSTASH_REDIS_REST_TOKEN;
      delete process.env.KV_REST_API_URL;
      delete process.env.KV_REST_API_TOKEN;
      expect(getUpstashCredentials()).toBeNull();

      process.env.KV_REST_API_URL = 'https://kv.example.upstash.io';
      process.env.KV_REST_API_TOKEN = 'kv-token';
      expect(getUpstashCredentials()).toEqual({
        url: 'https://kv.example.upstash.io',
        token: 'kv-token',
      });

      process.env.UPSTASH_REDIS_REST_URL = 'https://direct.example.upstash.io';
      process.env.UPSTASH_REDIS_REST_TOKEN = 'direct-token';
      expect(getUpstashCredentials()).toEqual({
        url: 'https://direct.example.upstash.io',
        token: 'direct-token',
      });
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });
});
