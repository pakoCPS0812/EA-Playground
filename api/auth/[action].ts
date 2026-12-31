import {
  buildClearSessionCookie,
  buildSessionCookie,
  getClientIp,
  parseSessionToken,
} from '../_lib/auth.js';
import {
  errorResponse,
  extractAuthAction,
  jsonResponse,
  parseJsonBody,
  withApiMetrics,
} from '../_lib/http.js';
import { StoreError, getStore } from '../_lib/store.js';

export async function GET(request: Request): Promise<Response> {
  return withApiMetrics('auth.me', async () => {
    const { store, backend } = getStore();
    const action = extractAuthAction(request);
    if (action !== 'me') {
      return { backend, response: errorResponse('Not found.', 404) };
    }
    const token = parseSessionToken(request);
    const user = token ? await store.getSessionUser(token) : null;
    return {
      backend,
      response: jsonResponse({ user, storageBackend: backend }),
    };
  });
}

export async function POST(request: Request): Promise<Response> {
  const action = extractAuthAction(request);
  return withApiMetrics(`auth.${action ?? 'unknown'}`, async () => {
    const { store, backend } = getStore();

    if (action === 'logout') {
      const token = parseSessionToken(request);
      if (token) await store.deleteSession(token);
      return {
        backend,
        response: jsonResponse(
          { ok: true, storageBackend: backend },
          200,
          { 'Set-Cookie': buildClearSessionCookie(request) },
        ),
      };
    }

    if (action !== 'register' && action !== 'login') {
      return { backend, response: errorResponse('Not found.', 404) };
    }

    try {
      await store.checkAuthRateLimit(getClientIp(request));
      const body = await parseJsonBody<{
        username?: string;
        displayName?: string;
        password?: string;
      }>(request);

      if (!body || typeof body.username !== 'string' || typeof body.password !== 'string') {
        return { backend, response: errorResponse('Username and password are required.', 400) };
      }

      if (action === 'register') {
        const result = await store.registerUser({
          username: body.username,
          displayName: body.displayName,
          password: body.password,
        });
        return {
          backend,
          response: jsonResponse(
            { user: result.user, storageBackend: backend },
            201,
            { 'Set-Cookie': buildSessionCookie(result.sessionToken, request) },
          ),
        };
      }

      const result = await store.loginUser({
        username: body.username,
        password: body.password,
      });
      return {
        backend,
        response: jsonResponse(
          { user: result.user, storageBackend: backend },
          200,
          { 'Set-Cookie': buildSessionCookie(result.sessionToken, request) },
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
