import { metric } from '@vercel/functions';
import type { StorageBackend } from '../../shared/types.js';

export function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders?: HeadersInit,
): Response {
  const headers = new Headers(extraHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  return new Response(JSON.stringify(data), {
    status,
    headers,
  });
}

export function errorResponse(
  message: string,
  status = 400,
  extraHeaders?: HeadersInit,
): Response {
  return jsonResponse({ error: message }, status, extraHeaders);
}

export function extractGameId(request: Request): string | null {
  try {
    const url = new URL(request.url);
    const match = url.pathname.match(/^\/api\/games\/([^/]+)(?:\/|$)/);
    if (!match?.[1]) return null;
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

export function extractAuthAction(request: Request): string | null {
  try {
    const url = new URL(request.url);
    const match = url.pathname.match(/^\/api\/auth\/([^/]+)(?:\/|$)/);
    if (!match?.[1]) return null;
    return decodeURIComponent(match[1]).toLowerCase();
  } catch {
    return null;
  }
}

export async function parseJsonBody<T>(request: Request): Promise<T | null> {
  try {
    const text = await request.text();
    if (!text.trim()) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export async function withApiMetrics(
  action: string,
  handler: () => Promise<{ response: Response; backend: StorageBackend }>,
): Promise<Response> {
  const startedAt = performance.now();
  let backend: StorageBackend =
    (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) ||
    (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN)
      ? 'upstash'
      : 'memory';

  try {
    const result = await handler();
    backend = result.backend;
    const outcome = result.response.ok ? 'success' : 'client_error';
    metric('scoreboard.request', 1, { action, backend, outcome });
    metric('scoreboard.duration_ms', Math.round(performance.now() - startedAt), { action, backend });
    return result.response;
  } catch (err) {
    console.error(`[api:${action}] unhandled error:`, err);
    metric('scoreboard.request', 1, { action, backend, outcome: 'error' });
    metric('scoreboard.duration_ms', Math.round(performance.now() - startedAt), { action, backend });
    return errorResponse(
      err instanceof Error ? err.message : 'Internal server error',
      500,
    );
  }
}
