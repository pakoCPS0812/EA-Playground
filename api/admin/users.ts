import type { AdminUserActionRequest } from '../../shared/types.js';
import { parseSessionToken } from '../_lib/auth.js';
import {
  errorResponse,
  jsonResponse,
  parseJsonBody,
  withApiMetrics,
} from '../_lib/http.js';
import { StoreError, getStore } from '../_lib/store.js';

export async function GET(request: Request): Promise<Response> {
  return withApiMetrics('admin.users.list', async () => {
    const { store, backend } = getStore();
    const token = parseSessionToken(request);
    const user = token ? await store.getSessionUser(token) : null;
    if (!user) {
      return { backend, response: errorResponse('Please sign in first.', 401) };
    }
    if (!user.isAdmin) {
      return { backend, response: errorResponse('Admin access required.', 403) };
    }

    const users = await store.listAllUsers();
    return {
      backend,
      response: jsonResponse({ users, storageBackend: backend }),
    };
  });
}

export async function POST(request: Request): Promise<Response> {
  return withApiMetrics('admin.users.action', async () => {
    const { store, backend } = getStore();
    const token = parseSessionToken(request);
    const user = token ? await store.getSessionUser(token) : null;
    if (!user) {
      return { backend, response: errorResponse('Please sign in first.', 401) };
    }
    if (!user.isAdmin) {
      return { backend, response: errorResponse('Admin access required.', 403) };
    }

    const body = await parseJsonBody<AdminUserActionRequest>(request);
    if (!body || !('action' in body)) {
      return { backend, response: errorResponse('Invalid admin request.', 400) };
    }

    try {
      if (body.action === 'resetGames') {
        const res = await store.adminResetAllGames();
        const users = await store.listAllUsers();
        return {
          backend,
          response: jsonResponse({
            deletedGames: res.deletedGames,
            users,
            storageBackend: backend,
          }),
        };
      }

      if (!('userId' in body) || !body.userId) {
        return { backend, response: errorResponse('Missing userId.', 400) };
      }

      if (body.action === 'resetPassword') {
        const updated = await store.adminResetPassword(body.userId, body.newPassword);
        const users = await store.listAllUsers();
        return {
          backend,
          response: jsonResponse({ user: updated, users, storageBackend: backend }),
        };
      }

      if (body.action === 'setRole') {
        const updated = await store.adminSetUserRole(user.id, body.userId, Boolean(body.isAdmin));
        const users = await store.listAllUsers();
        return {
          backend,
          response: jsonResponse({ user: updated, users, storageBackend: backend }),
        };
      }

      return { backend, response: errorResponse('Unsupported admin action.', 400) };
    } catch (err) {
      if (err instanceof StoreError) {
        return { backend, response: errorResponse(err.message, err.status) };
      }
      throw err;
    }
  });
}
