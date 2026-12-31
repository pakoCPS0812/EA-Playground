import { parseSessionToken } from '../../_lib/auth.js';
import {
  errorResponse,
  extractGameId,
  jsonResponse,
  parseJsonBody,
  withApiMetrics,
} from '../../_lib/http.js';
import { StoreError, getStore } from '../../_lib/store.js';

export async function POST(request: Request): Promise<Response> {
  return withApiMetrics('games.save', async () => {
    const { store, backend } = getStore();
    const token = parseSessionToken(request);
    const user = token ? await store.getSessionUser(token) : null;
    if (!user) {
      return { backend, response: errorResponse('Please sign in to save this game.', 401) };
    }

    const id = extractGameId(request);
    if (!id) {
      return { backend, response: errorResponse('Missing game ID.', 400) };
    }

    const body = await parseJsonBody<{ inviteToken?: string | null }>(request);
    try {
      const access = await store.saveGameForUser(user.id, id, body?.inviteToken ?? null);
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

export async function DELETE(request: Request): Promise<Response> {
  return withApiMetrics('games.unsave', async () => {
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

    await store.unsaveGameForUser(user.id, id);
    return {
      backend,
      response: jsonResponse({ ok: true, isSaved: false, storageBackend: backend }),
    };
  });
}
