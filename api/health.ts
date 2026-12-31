import { jsonResponse } from './_lib/http.ts';
import { getStore } from './_lib/store.ts';

export async function GET(): Promise<Response> {
  const { backend } = getStore();
  return jsonResponse({
    ok: true,
    storageBackend: backend,
    timestamp: new Date().toISOString(),
  });
}
