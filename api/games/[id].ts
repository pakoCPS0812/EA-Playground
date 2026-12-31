import type { UpdateGameInput } from '../../shared/types.ts';
import {
  errorResponse,
  extractGameId,
  jsonResponse,
  parseJsonBody,
  withApiMetrics,
} from '../_lib/http.ts';
import { StoreError, getStore } from '../_lib/store.ts';

export async function GET(request: Request): Promise<Response> {
  return withApiMetrics('games.get', async () => {
    const { store, backend } = getStore();
    const id = extractGameId(request);
    if (!id) {
      return { backend, response: errorResponse('Missing game ID.', 400) };
    }

    const game = await store.getGame(id);
    if (!game) {
      return { backend, response: errorResponse('Game not found.', 404) };
    }

    return {
      backend,
      response: jsonResponse({ game, storageBackend: backend }),
    };
  });
}

export async function PATCH(request: Request): Promise<Response> {
  return withApiMetrics('games.update', async () => {
    const { store, backend } = getStore();
    const id = extractGameId(request);
    if (!id) {
      return { backend, response: errorResponse('Missing game ID.', 400) };
    }

    const body = await parseJsonBody<UpdateGameInput>(request);
    if (!body) {
      return { backend, response: errorResponse('Invalid JSON request body.', 400) };
    }

    try {
      const game = await store.updateGame(id, body);
      return {
        backend,
        response: jsonResponse({ game, storageBackend: backend }),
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
    const id = extractGameId(request);
    if (!id) {
      return { backend, response: errorResponse('Missing game ID.', 400) };
    }

    const url = new URL(request.url);
    const mode = url.searchParams.get('mode');

    try {
      if (mode === 'reset') {
        const game = await store.resetRounds(id);
        return {
          backend,
          response: jsonResponse({ game, storageBackend: backend }),
        };
      }

      const deleted = await store.deleteGame(id);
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
