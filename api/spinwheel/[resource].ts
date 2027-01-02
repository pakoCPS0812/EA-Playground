import { metric } from '@vercel/functions';
import type {
  AssetDocument,
  AssetKind,
  WorkspaceDocument,
} from '../../shared/spinwheel/assets.js';
import {
  createUpstashKv,
  deleteAssetFromMemory,
  deleteAssetFromRedis,
  getMemoryPaperKv,
  getRedisClient,
  handlePaperSessionRequest,
  isValidAssetKind,
  jsonError,
  listAssetsFromMemory,
  listAssetsFromRedis,
  readWorkspaceFromMemory,
  readWorkspaceFromRedis,
  sanitizeWorkspaceId,
  saveAssetToMemory,
  saveAssetToRedis,
  writeWorkspaceToMemory,
  writeWorkspaceToRedis,
} from '../_lib/spinwheelStore.js';

const MAX_WORKSPACE_BYTES = 512_000;
const MAX_ASSET_BYTES = 350_000;

function extractResource(request: Request): string | null {
  try {
    const url = new URL(request.url);
    const match = url.pathname.match(/^\/api\/spinwheel\/([^/]+)\/?$/);
    return match?.[1] ? decodeURIComponent(match[1]).toLowerCase() : null;
  } catch {
    return null;
  }
}

async function handleWorkspace(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const method = request.method.toUpperCase();
  const url = new URL(request.url);
  const workspaceId = sanitizeWorkspaceId(url.searchParams.get('workspace'));
  const redis = getRedisClient();
  const provider = redis ? 'upstash-redis' : 'local-nosql-dev';

  try {
    if (method === 'GET') {
      const workspace = redis
        ? await readWorkspaceFromRedis(redis, workspaceId)
        : readWorkspaceFromMemory(workspaceId);
      metric('spinwheel.workspace.requests', 1, { method, provider, outcome: 'success' });
      return Response.json({ ok: true, provider, workspace });
    }

    if (method === 'PUT') {
      const rawBody = await request.text();
      if (rawBody.length > MAX_WORKSPACE_BYTES) {
        metric('spinwheel.workspace.requests', 1, { method, provider, outcome: 'rejected' });
        return jsonError('Workspace payload exceeds 512 KB limit.', 413);
      }

      let body: Partial<WorkspaceDocument> | null = null;
      try {
        body = JSON.parse(rawBody) as Partial<WorkspaceDocument>;
      } catch {
        return jsonError('Invalid JSON workspace payload.', 400);
      }

      if (!body || !body.config || !Array.isArray(body.config.entries)) {
        metric('spinwheel.workspace.requests', 1, { method, provider, outcome: 'invalid' });
        return jsonError('Invalid workspace document payload.', 400);
      }

      const payload: WorkspaceDocument = {
        ...(body as WorkspaceDocument),
        workspaceId,
      };
      const saved = redis
        ? await writeWorkspaceToRedis(redis, payload)
        : writeWorkspaceToMemory(payload);

      metric('spinwheel.workspace.requests', 1, { method, provider, outcome: 'success' });
      return Response.json({ ok: true, provider, workspace: saved });
    }

    return jsonError(`Method ${method} not allowed.`, 405);
  } catch (error) {
    console.error('[api/spinwheel/workspace] failed', { workspaceId, method, error });
    metric('spinwheel.workspace.requests', 1, { method, provider, outcome: 'error' });
    return jsonError('Failed to process workspace request.', 500);
  } finally {
    metric('spinwheel.workspace.duration_ms', Math.round(performance.now() - startedAt), {
      method,
      provider,
    });
  }
}

async function handleAssets(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const method = request.method.toUpperCase();
  const url = new URL(request.url);
  const workspaceId = sanitizeWorkspaceId(url.searchParams.get('workspace'));
  const redis = getRedisClient();
  const provider = redis ? 'upstash-redis' : 'local-nosql-dev';

  try {
    if (method === 'GET') {
      const kindParam = url.searchParams.get('kind');
      const kind: AssetKind | undefined =
        kindParam && isValidAssetKind(kindParam) ? kindParam : undefined;
      const assets = redis
        ? await listAssetsFromRedis(redis, workspaceId, kind)
        : listAssetsFromMemory(workspaceId, kind);
      metric('spinwheel.assets.requests', 1, { method, provider, outcome: 'success' });
      return Response.json({ ok: true, provider, assets });
    }

    if (method === 'POST') {
      const rawBody = await request.text();
      if (rawBody.length > MAX_ASSET_BYTES) {
        metric('spinwheel.assets.requests', 1, { method, provider, outcome: 'rejected' });
        return jsonError('Asset payload exceeds 350 KB limit.', 413);
      }

      let body: Partial<AssetDocument> | null = null;
      try {
        body = JSON.parse(rawBody) as Partial<AssetDocument>;
      } catch {
        return jsonError('Invalid JSON asset payload.', 400);
      }

      if (!body || !isValidAssetKind(body.kind) || !body.payload) {
        metric('spinwheel.assets.requests', 1, { method, provider, outcome: 'invalid' });
        return jsonError('Asset requires a valid kind and payload.', 400);
      }

      const now = Date.now();
      const id =
        typeof body.id === 'string' && /^[a-zA-Z0-9_-]{4,48}$/.test(body.id)
          ? body.id
          : crypto.randomUUID().replace(/-/g, '').slice(0, 12);

      const name =
        typeof body.name === 'string' && body.name.trim()
          ? body.name.trim().slice(0, 80)
          : `Saved ${body.kind}`;

      const doc: AssetDocument = {
        id,
        workspaceId,
        kind: body.kind,
        name,
        createdAt:
          typeof body.createdAt === 'number' && Number.isFinite(body.createdAt)
            ? body.createdAt
            : now,
        updatedAt: now,
        payload: body.payload,
      };

      const saved = redis ? await saveAssetToRedis(redis, doc) : saveAssetToMemory(doc);
      metric('spinwheel.assets.requests', 1, {
        method,
        provider,
        kind: doc.kind,
        outcome: 'success',
      });
      return Response.json({ ok: true, provider, asset: saved }, { status: 201 });
    }

    if (method === 'DELETE') {
      const assetId = url.searchParams.get('id')?.trim() ?? '';
      if (!assetId) {
        return jsonError('Missing asset id query parameter.', 400);
      }
      const deleted = redis
        ? await deleteAssetFromRedis(redis, workspaceId, assetId)
        : deleteAssetFromMemory(workspaceId, assetId);
      metric('spinwheel.assets.requests', 1, { method, provider, outcome: 'success' });
      return Response.json({ ok: true, provider, deleted, id: assetId });
    }

    return jsonError(`Method ${method} not allowed.`, 405);
  } catch (error) {
    console.error('[api/spinwheel/assets] failed', { workspaceId, method, error });
    metric('spinwheel.assets.requests', 1, { method, provider, outcome: 'error' });
    return jsonError('Failed to process assets request.', 500);
  } finally {
    metric('spinwheel.assets.duration_ms', Math.round(performance.now() - startedAt), {
      method,
      provider,
    });
  }
}

async function handlePaperSession(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'POST') {
    return jsonError(`Method ${method} not allowed.`, 405);
  }

  const redis = getRedisClient();
  const provider = redis ? 'upstash-redis' : 'in-memory';
  const kv = redis ? createUpstashKv(redis) : getMemoryPaperKv();

  try {
    const response = await handlePaperSessionRequest(request, kv, provider);
    metric('spinwheel.paper_session.requests', 1, {
      method,
      provider,
      outcome: response.ok ? 'success' : 'client_error',
    });
    return response;
  } catch (error) {
    console.error('[api/spinwheel/paper-session] failed', error);
    metric('spinwheel.paper_session.requests', 1, { method, provider, outcome: 'error' });
    return jsonError('Paper session service failed.', 500);
  } finally {
    metric('spinwheel.paper_session.duration_ms', Math.round(performance.now() - startedAt), {
      method,
      provider,
    });
  }
}

async function dispatch(request: Request): Promise<Response> {
  const resource = extractResource(request);
  if (resource === 'workspace') return handleWorkspace(request);
  if (resource === 'assets') return handleAssets(request);
  if (resource === 'paper-session') return handlePaperSession(request);
  return jsonError(`Unknown spinwheel resource: ${resource ?? 'none'}`, 404);
}

export async function GET(request: Request): Promise<Response> {
  return dispatch(request);
}

export async function POST(request: Request): Promise<Response> {
  return dispatch(request);
}

export async function PUT(request: Request): Promise<Response> {
  return dispatch(request);
}

export async function DELETE(request: Request): Promise<Response> {
  return dispatch(request);
}
