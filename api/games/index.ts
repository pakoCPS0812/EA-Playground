import type { CreateGameInput } from '../../shared/types.js';
import { parseSessionToken } from '../_lib/auth.js';
import { errorResponse, jsonResponse, parseJsonBody, withApiMetrics } from '../_lib/http.js';
import { StoreError, getStore } from '../_lib/store.js';

export async function GET(request: Request): Promise<Response> {
  return withApiMetrics('games.list', async () => {
    const { store, backend } = getStore();
    const token = parseSessionToken(request);
    const user = token ? await store.getSessionUser(token) : null;
    if (!user) {
      return {
        backend,
        response: jsonResponse({ hosted: [], saved: [], storageBackend: backend }),
      };
    }

    const { hosted, saved } = await store.listUserGames(user.id);
    return {
      backend,
      response: jsonResponse({ hosted, saved, storageBackend: backend }),
    };
  });
}

export async function POST(request: Request): Promise<Response> {
  return withApiMetrics('games.create', async () => {
    const { store, backend } = getStore();
    const token = parseSessionToken(request);
    const user = token ? await store.getSessionUser(token) : null;
    if (!user) {
      return { backend, response: errorResponse('Please sign in to create a game.', 401) };
    }

    const body = await parseJsonBody<CreateGameInput>(request);
    if (!body) {
      return { backend, response: errorResponse('Invalid JSON request body.', 400) };
    }

    try {
      const game = await store.createGame(body, user);
      return {
        backend,
        response: jsonResponse(
          { game, role: 'host', isSaved: false, storageBackend: backend },
          201,
        ),
      };
    } catch (err) {
      if (err instanceof StoreError) {
        return { backend, response: errorResponse(err.message, err.status) };
      }
      throw err;
    }
  });
}
