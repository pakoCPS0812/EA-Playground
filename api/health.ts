import { jsonResponse } from './_lib/http.js';
import { getStore } from './_lib/store.js';

export async function GET(): Promise<Response> {
  const { backend } = getStore();
  return jsonResponse({
    ok: true,
    storageBackend: backend,
    timestamp: new Date().toISOString(),
  });
}
