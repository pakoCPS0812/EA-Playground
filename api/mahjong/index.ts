import type { CreateMahjongInput, MahjongPatchInput } from '../../shared/mahjong.js';
import { parseSessionToken } from '../_lib/auth.js';
import { errorResponse, jsonResponse, parseJsonBody, withApiMetrics } from '../_lib/http.js';
import { getMahjongStore } from '../_lib/mahjongStore.js';
import { StoreError, getStore } from '../_lib/store.js';

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const id = url.searchParams.get('id');
  const op = id ? 'mahjong.get' : 'mahjong.list';

  return withApiMetrics(op, async () => {
    const { store: authStore } = getStore();
    const { store, backend } = getMahjongStore();
    const token = parseSessionToken(request);
    const user = token ? await authStore.getSessionUser(token) : null;

    if (id) {
      const inviteToken = url.searchParams.get('invite');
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
    }

    if (!user) {
      return {
        backend,
        response: jsonResponse({ hosted: [], saved: [], storageBackend: backend }),
      };
    }

    const lists = await store.listUserGames(user.id);
    return {
      backend,
      response: jsonResponse({ ...lists, storageBackend: backend }),
    };
  });
}

export async function POST(request: Request): Promise<Response> {
  return withApiMetrics('mahjong.create', async () => {
    const { store: authStore } = getStore();
    const { store, backend } = getMahjongStore();
    const token = parseSessionToken(request);
    const user = token ? await authStore.getSessionUser(token) : null;
    if (!user) {
      return { backend, response: errorResponse('Please sign in to create a Mahjong table.', 401) };
    }

    const body = await parseJsonBody<CreateMahjongInput>(request);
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

export async function PATCH(request: Request): Promise<Response> {
  return withApiMetrics('mahjong.patch', async () => {
    const { store: authStore } = getStore();
    const { store, backend } = getMahjongStore();
    const token = parseSessionToken(request);
    const user = token ? await authStore.getSessionUser(token) : null;
    if (!user) {
      return { backend, response: errorResponse('Please sign in first.', 401) };
    }

    const url = new URL(request.url);
    const id = url.searchParams.get('id');
    if (!id) {
      return { backend, response: errorResponse('Missing Mahjong table ID.', 400) };
    }

    const body = await parseJsonBody<MahjongPatchInput>(request);
    if (!body || !('action' in body)) {
      return { backend, response: errorResponse('Invalid patch payload.', 400) };
    }

    try {
      if (body.action === 'save') {
        const access = await store.saveGameForUser(user.id, id, body.inviteToken);
        return {
          backend,
          response: jsonResponse({ ...access, storageBackend: backend }),
        };
      }

      if (body.action === 'unsave') {
        await store.unsaveGameForUser(user.id, id);
        return {
          backend,
          response: jsonResponse({ ok: true, isSaved: false, storageBackend: backend }),
        };
      }

      const game = await store.patchGame(id, body, user.id);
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
  return withApiMetrics('mahjong.delete', async () => {
    const { store: authStore } = getStore();
    const { store, backend } = getMahjongStore();
    const token = parseSessionToken(request);
    const user = token ? await authStore.getSessionUser(token) : null;
    if (!user) {
      return { backend, response: errorResponse('Please sign in first.', 401) };
    }

    const url = new URL(request.url);
    const id = url.searchParams.get('id');
    if (!id) {
      return { backend, response: errorResponse('Missing Mahjong table ID.', 400) };
    }

    try {
      const deleted = await store.deleteGame(id, user.id);
      if (!deleted) {
        return { backend, response: errorResponse('Mahjong table not found.', 404) };
      }
      return { backend, response: jsonResponse({ ok: true, deletedId: id, storageBackend: backend }) };
    } catch (err) {
      if (err instanceof StoreError) {
        return { backend, response: errorResponse(err.message, err.status) };
      }
      throw err;
    }
  });
}
