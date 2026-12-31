import type { RoundCardsPayload, UpdateRoundPayload } from '../../../shared/types.js';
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
    const id = extractGameId(request);
    if (!id) {
      return { backend, response: errorResponse('Missing game ID.', 400) };
    }

    const body = await parseJsonBody<RoundCardsPayload>(request);
    if (!body?.entries) {
      return { backend, response: errorResponse('Missing round entries.', 400) };
    }

    try {
      const game = await store.addRound(id, body.entries);
      return {
        backend,
        response: jsonResponse({ game, storageBackend: backend }, 201),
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
    const id = extractGameId(request);
    if (!id) {
      return { backend, response: errorResponse('Missing game ID.', 400) };
    }

    const body = await parseJsonBody<UpdateRoundPayload>(request);
    if (!body?.roundId || !body?.entries) {
      return { backend, response: errorResponse('Missing roundId or entries.', 400) };
    }

    try {
      const game = await store.updateRound(id, body.roundId, body.entries);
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
  return withApiMetrics('rounds.delete', async () => {
    const { store, backend } = getStore();
    const id = extractGameId(request);
    if (!id) {
      return { backend, response: errorResponse('Missing game ID.', 400) };
    }

    const url = new URL(request.url);
    const roundId = url.searchParams.get('roundId') ?? undefined;

    try {
      const game = await store.deleteRound(id, roundId);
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
