import { parseSessionToken } from '../_lib/auth.js';
import {
  errorResponse,
  jsonResponse,
  parseJsonBody,
  withApiMetrics,
} from '../_lib/http.js';
import { StoreError, getStore } from '../_lib/store.js';

export async function GET(request: Request): Promise<Response> {
  return withApiMetrics('friends.get', async () => {
    const { store, backend } = getStore();
    const token = parseSessionToken(request);
    const user = token ? await store.getSessionUser(token) : null;
    if (!user) {
      return { backend, response: errorResponse('Please sign in first.', 401) };
    }

    const url = new URL(request.url);
    const friendUserId = url.searchParams.get('userId');

    try {
      if (friendUserId) {
        const data = await store.listFriendGames(user.id, friendUserId);
        return {
          backend,
          response: jsonResponse({ ...data, storageBackend: backend }),
        };
      }

      const data = await store.listFriendsData(user.id);
      return {
        backend,
        response: jsonResponse({ ...data, storageBackend: backend }),
      };
    } catch (err) {
      if (err instanceof StoreError) {
        return { backend, response: errorResponse(err.message, err.status) };
      }
      throw err;
    }
  });
}

export async function POST(request: Request): Promise<Response> {
  return withApiMetrics('friends.request', async () => {
    const { store, backend } = getStore();
    const token = parseSessionToken(request);
    const user = token ? await store.getSessionUser(token) : null;
    if (!user) {
      return { backend, response: errorResponse('Please sign in first.', 401) };
    }

    const body = await parseJsonBody<{ username?: string }>(request);
    if (!body?.username || typeof body.username !== 'string') {
      return { backend, response: errorResponse('Friend username is required.', 400) };
    }

    try {
      const result = await store.sendFriendRequest(user.id, body.username);
      const data = await store.listFriendsData(user.id);
      return {
        backend,
        response: jsonResponse({ ...data, ...result, storageBackend: backend }, 201),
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
  return withApiMetrics('friends.respond', async () => {
    const { store, backend } = getStore();
    const token = parseSessionToken(request);
    const user = token ? await store.getSessionUser(token) : null;
    if (!user) {
      return { backend, response: errorResponse('Please sign in first.', 401) };
    }

    const body = await parseJsonBody<{ requesterId?: string; action?: 'accept' | 'decline' }>(
      request,
    );
    if (!body?.requesterId || (body.action !== 'accept' && body.action !== 'decline')) {
      return { backend, response: errorResponse('Invalid friend response payload.', 400) };
    }

    try {
      await store.respondFriendRequest(user.id, body.requesterId, body.action === 'accept');
      const data = await store.listFriendsData(user.id);
      return {
        backend,
        response: jsonResponse({ ...data, storageBackend: backend }),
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
  return withApiMetrics('friends.remove', async () => {
    const { store, backend } = getStore();
    const token = parseSessionToken(request);
    const user = token ? await store.getSessionUser(token) : null;
    if (!user) {
      return { backend, response: errorResponse('Please sign in first.', 401) };
    }

    const url = new URL(request.url);
    const otherUserId = url.searchParams.get('userId');
    if (!otherUserId) {
      return { backend, response: errorResponse('Missing userId.', 400) };
    }

    try {
      await store.removeFriendOrRequest(user.id, otherUserId);
      const data = await store.listFriendsData(user.id);
      return {
        backend,
        response: jsonResponse({ ...data, storageBackend: backend }),
      };
    } catch (err) {
      if (err instanceof StoreError) {
        return { backend, response: errorResponse(err.message, err.status) };
      }
      throw err;
    }
  });
}
