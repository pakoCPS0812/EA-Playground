import type { UpdateGameInput } from '../../shared/types.js';
import { parseSessionToken } from '../_lib/auth.js';
import {
  errorResponse,
  extractGameId,
  jsonResponse,
  parseJsonBody,
  withApiMetrics,
} from '../_lib/http.js';
import { StoreError, getStore } from '../_lib/store.js';

export async function GET(request: Request): Promise<Response> {
  return withApiMetrics('games.get', async () => {
    const { store, backend } = getStore();
    const id = extractGameId(request);
    if (!id) {
      return { backend, response: errorResponse('Missing game ID.', 400) };
    }

    const url = new URL(request.url);
    const inviteToken = url.searchParams.get('invite');
    const token = parseSessionToken(request);
    const user = token ? await store.getSessionUser(token) : null;

    try {
      const access = await store.getGameWithAccess(id, user?.id ?? null, inviteToken);
      return {
        backend,
        response: jsonResponse({ ...access, storageBackend: backend }),
      };
    } catch (err) {
      if (err instanceof StoreError) {
        return { backend, response: errorResponse(err.message, err.status) };
      }
      throw err;
    }
  });
}

export async function PATCH(request: Request): Promise<Response> {
  return withApiMetrics('games.update', async () => {
    const { store, backend } = getStore();
    const token = parseSessionToken(request);
    const user = token ? await store.getSessionUser(token) : null;
    if (!user) {
      return { backend, response: errorResponse('Please sign in first.', 401) };
    }

    const id = extractGameId(request);
    if (!id) {
      return { backend, response: errorResponse('Missing game ID.', 400) };
    }

    const body = await parseJsonBody<UpdateGameInput>(request);
    if (!body) {
      return { backend, response: errorResponse('Invalid JSON request body.', 400) };
    }

    try {
      const game = await store.updateGame(id, body, user.id);
      return {
        backend,
        response: jsonResponse({ game, role: 'host', isSaved: false, storageBackend: backend }),
      };
    } catch (err) {
      if (err instanceof StoreError) {
        return { backend, response: errorResponse(err.message, err.status) };
      }
      throw err;
    }
  });
}

export async function DELETE(request: Request): Promise<Response> {
  return withApiMetrics('games.delete', async () => {
    const { store, backend } = getStore();
    const token = parseSessionToken(request);
    const user = token ? await store.getSessionUser(token) : null;
    if (!user) {
      return { backend, response: errorResponse('Please sign in first.', 401) };
    }

    const id = extractGameId(request);
    if (!id) {
      return { backend, response: errorResponse('Missing game ID.', 400) };
    }

    const url = new URL(request.url);
    const mode = url.searchParams.get('mode');

    try {
      if (mode === 'reset') {
        const game = await store.resetRounds(id, user.id);
        return {
          backend,
          response: jsonResponse({ game, role: 'host', isSaved: false, storageBackend: backend }),
        };
      }

      const deleted = await store.deleteGame(id, user.id);
      if (!deleted) {
        return { backend, response: errorResponse('Game not found.', 404) };
      }
      return {
        backend,
        response: jsonResponse({ ok: true, deletedId: id, storageBackend: backend }),
      };
    } catch (err) {
      if (err instanceof StoreError) {
        return { backend, response: errorResponse(err.message, err.status) };
      }
      throw err;
    }
  });
}
