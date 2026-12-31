import { beforeEach, describe, expect, it } from 'vitest';
import { GET as listGames, POST as createGame } from '../api/games/index.ts';
import { GET as getGame, PATCH as updateGame } from '../api/games/[id].ts';
import { POST as addRound } from '../api/games/[id]/rounds.ts';
import { POST as settleGame } from '../api/games/[id]/settle.ts';
import { clearMemoryStoreForTests, getUpstashCredentials } from '../api/_lib/store.ts';
import { computePlayerSummary } from '../shared/scoring.ts';
import type { GameResponse, GamesListResponse } from '../shared/types.ts';

function jsonReq(url: string, method: string, body?: unknown): Request {
  return new Request(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe('Big Two Scoreboard API handlers', () => {
  beforeEach(() => {
    clearMemoryStoreForTests();
  });

  it('handles 5-player custom 雙炒/三炒, swap, sat-out rounds, and 找數', async () => {
    // 1. Create 5-player game with custom rules (8+ = 2x, 11+ = 3x)
    const createRes = await createGame(
      jsonReq('http://localhost/api/games', 'POST', {
        title: 'Friday Table',
        playerNames: ['Alice', 'Bob', 'Carol', 'Dave', 'Eve'],
        rules: { enabled: true, doubleAt: 8, tripleAt: 11 },
      }),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as GameResponse;
    expect(created.storageBackend).toBe('memory');
    expect(created.game.players).toHaveLength(5);
    expect(created.game.activePlayerIds).toHaveLength(4);

    const gameId = created.game.id;
    const [p1, p2, p3, p4] = created.game.activePlayerIds;
    const p5 = created.game.players[4].id;

    // 2. Add Round 1 for the 4 active players (Bob=8 -> 16, Carol=11 -> 33)
    const round1Res = await addRound(
      jsonReq(`http://localhost/api/games/${gameId}/rounds`, 'POST', {
        entries: { [p1]: 0, [p2]: 8, [p3]: 11, [p4]: 2 },
      }),
    );
    expect(round1Res.status).toBe(201);
    const afterR1 = ((await round1Res.json()) as GameResponse).game;
    expect(afterR1.rounds).toHaveLength(1);
    expect(afterR1.rounds[0].entries[p5]).toBeUndefined();
    expect(computePlayerSummary(p5, afterR1.rounds, afterR1.rules).roundsPlayed).toBe(0);

    // 3. Swap Eve (p5) in for Dave (p4)
    const swapRes = await updateGame(
      jsonReq(`http://localhost/api/games/${gameId}`, 'PATCH', {
        swapPlayer: { activePlayerId: p4, benchPlayerId: p5 },
      }),
    );
    expect(swapRes.status).toBe(200);
    const afterSwap = ((await swapRes.json()) as GameResponse).game;
    expect(afterSwap.activePlayerIds).toEqual([p1, p2, p3, p5]);

    // 4. Add Round 2 — Dave (p4) is on bench and must NOT be recorded
    const round2Res = await addRound(
      jsonReq(`http://localhost/api/games/${gameId}/rounds`, 'POST', {
        entries: { [p1]: 3, [p2]: 4, [p3]: 0, [p5]: 5 },
      }),
    );
    expect(round2Res.status).toBe(201);
    const afterR2 = ((await round2Res.json()) as GameResponse).game;
    expect(afterR2.rounds[1].entries[p4]).toBeUndefined();
    expect(computePlayerSummary(p4, afterR2.rounds, afterR2.rules).roundsPlayed).toBe(1);
    expect(computePlayerSummary(p4, afterR2.rounds, afterR2.rules).unpaidTotal).toBe(2);

    // 5. 找數 by cell: cross out Carol's Round 1 (11*3 = 33)
    const cellSettleRes = await settleGame(
      jsonReq(`http://localhost/api/games/${gameId}/settle`, 'POST', {
        mode: 'cells',
        changes: [{ roundId: afterR2.rounds[0].id, playerId: p3, settled: true }],
      }),
    );
    expect(cellSettleRes.status).toBe(200);
    const afterCellSettle = (await cellSettleRes.json()) as GameResponse;
    expect(afterCellSettle.meta?.settledNow).toBe(33);
    expect(computePlayerSummary(p3, afterCellSettle.game.rounds, afterCellSettle.game.rules).unpaidTotal).toBe(0);
    expect(afterCellSettle.game.rounds[0].entries[p3].settledPoints).toBe(33);

    // 6. 找數 by amount: settle 18 pts for Bob (R1=16 + R2=4 -> leaves 2 unpaid)
    const amtSettleRes = await settleGame(
      jsonReq(`http://localhost/api/games/${gameId}/settle`, 'POST', {
        mode: 'amount',
        playerId: p2,
        amount: 18,
      }),
    );
    expect(amtSettleRes.status).toBe(200);
    const afterAmtSettle = (await amtSettleRes.json()) as GameResponse;
    expect(afterAmtSettle.meta?.settledNow).toBe(18);
    expect(computePlayerSummary(p2, afterAmtSettle.game.rounds, afterAmtSettle.game.rules).unpaidTotal).toBe(2);
    expect(computePlayerSummary(p2, afterAmtSettle.game.rounds, afterAmtSettle.game.rules).settledTotal).toBe(18);

    // 7. Verify GET /api/games and GET /api/games/:id
    const listRes = await listGames();
    const listData = (await listRes.json()) as GamesListResponse;
    expect(listData.games).toHaveLength(1);
    expect(listData.games[0].totalPlayers).toBe(5);
    expect(listData.games[0].roundCount).toBe(2);

    const getRes = await getGame(new Request(`http://localhost/api/games/${gameId}`));
    expect(getRes.status).toBe(200);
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
