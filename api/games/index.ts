import type { CreateGameInput } from '../../shared/types.js';
import { errorResponse, jsonResponse, parseJsonBody, withApiMetrics } from '../_lib/http.js';
import { StoreError, getStore } from '../_lib/store.js';

export async function GET(): Promise<Response> {
  return withApiMetrics('games.list', async () => {
    const { store, backend } = getStore();
    const games = await store.listRecentGames();
    return {
      backend,
      response: jsonResponse({ games, storageBackend: backend }),
    };
  });
}

export async function POST(request: Request): Promise<Response> {
  return withApiMetrics('games.create', async () => {
    const { store, backend } = getStore();
    const body = await parseJsonBody<CreateGameInput>(request);
    if (!body) {
      return { backend, response: errorResponse('Invalid JSON request body.', 400) };
    }

    try {
      const game = await store.createGame(body);
      return {
        backend,
        response: jsonResponse({ game, storageBackend: backend }, 201),
      };
    } catch (err) {
      if (err instanceof StoreError) {
        return { backend, response: errorResponse(err.message, err.status) };
      }
      throw err;
    }
  });
}
