import type { RoundCardsPayload, UpdateRoundPayload } from '../../../shared/types.js';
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
  return withApiMetrics('rounds.add', async () => {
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

    const body = await parseJsonBody<RoundCardsPayload>(request);
    if (!body?.entries) {
      return { backend, response: errorResponse('Missing round entries.', 400) };
    }

    try {
      const game = await store.addRound(id, body.entries, user.id, {
        lastManLoserId: body.lastManLoserId,
        tieBreakDraw: body.tieBreakDraw,
      });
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
  return withApiMetrics('rounds.update', async () => {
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

    const body = await parseJsonBody<UpdateRoundPayload>(request);
    if (!body?.roundId || !body?.entries) {
      return { backend, response: errorResponse('Missing roundId or entries.', 400) };
    }

    try {
      const game = await store.updateRound(id, body.roundId, body.entries, user.id, {
        lastManLoserId: body.lastManLoserId,
        tieBreakDraw: body.tieBreakDraw,
      });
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
  return withApiMetrics('rounds.delete', async () => {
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
    const roundId = url.searchParams.get('roundId') ?? undefined;

    try {
      const game = await store.deleteRound(id, user.id, roundId);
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
