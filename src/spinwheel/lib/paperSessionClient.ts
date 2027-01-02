import type {
  PaperSessionCredentials,
  PaperSessionView,
} from '../../../shared/spinwheel/paperSession';

const CREDS_KEY = 'spinwheel:paper:creds:v1';

export interface PaperApiResult {
  view: PaperSessionView;
  credentials?: Partial<PaperSessionCredentials>;
}

export class PaperApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function authHeaders(creds: PaperSessionCredentials | null): Record<string, string> {
  const headers: Record<string, string> = {};
  if (creds?.hostToken) headers['x-host-token'] = creds.hostToken;
  if (creds?.playerToken) headers['x-player-token'] = creds.playerToken;
  return headers;
}

async function parse(res: Response): Promise<PaperApiResult> {
  const json = (await res.json().catch(() => null)) as
    | { ok: boolean; error?: string; view?: PaperSessionView; credentials?: Partial<PaperSessionCredentials> }
    | null;
  if (!res.ok || !json?.ok || !json.view) {
    throw new PaperApiError(res.status, json?.error ?? `Request failed (HTTP ${res.status})`);
  }
  return { view: json.view, credentials: json.credentials };
}

export async function fetchPaperSession(
  code: string,
  creds: PaperSessionCredentials | null
): Promise<PaperApiResult> {
  const res = await fetch(`/api/spinwheel/paper-session?code=${encodeURIComponent(code)}`, {
    headers: { Accept: 'application/json', ...authHeaders(creds) },
    cache: 'no-store',
  });
  return parse(res);
}

export async function postPaperAction(
  action: string,
  payload: Record<string, unknown>,
  creds: PaperSessionCredentials | null
): Promise<PaperApiResult> {
  const res = await fetch('/api/spinwheel/paper-session', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...authHeaders(creds),
    },
    body: JSON.stringify({ action, ...payload }),
  });
  return parse(res);
}

export function loadPaperCredentials(code?: string): PaperSessionCredentials | null {
  try {
    const raw = window.localStorage.getItem(CREDS_KEY);
    if (!raw) return null;
    const all = JSON.parse(raw) as Record<string, PaperSessionCredentials> & {
      __last?: string;
    };
    const target = code ?? all.__last;
    if (!target) return null;
    const found = all[target];
    return found && typeof found === 'object' ? found : null;
  } catch {
    return null;
  }
}

export function savePaperCredentials(creds: PaperSessionCredentials): void {
  try {
    const raw = window.localStorage.getItem(CREDS_KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    all[creds.code] = creds;
    all.__last = creds.code;
    window.localStorage.setItem(CREDS_KEY, JSON.stringify(all));
  } catch {
    // storage unavailable
  }
}

export function clearPaperCredentials(code: string): void {
  try {
    const raw = window.localStorage.getItem(CREDS_KEY);
    if (!raw) return;
    const all = JSON.parse(raw) as Record<string, unknown>;
    delete all[code];
    if (all.__last === code) delete all.__last;
    window.localStorage.setItem(CREDS_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
}

export function getPaperCodeFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const code = new URLSearchParams(window.location.search).get('paper');
  return code && /^[A-Za-z0-9]{6}$/.test(code) ? code.toUpperCase() : null;
}

export function buildPaperInviteUrl(code: string): string {
  const url = new URL(window.location.href);
  url.pathname = '/spin-wheel';
  url.search = '';
  url.hash = '';
  url.searchParams.set('paper', code);
  return url.toString();
}
