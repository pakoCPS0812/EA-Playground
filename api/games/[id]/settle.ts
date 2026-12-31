import type { SettleRequest } from '../../../shared/types.js';
import {
  errorResponse,
  extractGameId,
  jsonResponse,
  parseJsonBody,
  withApiMetrics,
} from '../../_lib/http.js';
import { StoreError, getStore } from '../../_lib/store.js';

export async function POST(request: Request): Promise<Response> {
  return withApiMetrics('games.settle', async () => {
    const { store, backend } = getStore();
    const id = extractGameId(request);
    if (!id) {
      return { backend, response: errorResponse('Missing game ID.', 400) };
    }

    const body = await parseJsonBody<SettleRequest>(request);
    if (!body || !('mode' in body)) {
      return { backend, response: errorResponse('Invalid settle request payload.', 400) };
    }

    try {
      const result = await store.settleGame(id, body);
      return {
        backend,
        response: jsonResponse({
          game: result.game,
          storageBackend: backend,
          meta: {
            settledNow: result.settledNow,
            affectedRounds: result.affectedRounds,
          },
        }),
      };
    } catch (err) {
      if (err instanceof StoreError) {
        return { backend, response: errorResponse(err.message, err.status) };
      }
      throw err;
    }
  });
}
