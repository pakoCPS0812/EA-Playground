import {
  randomBytes,
  randomInt,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import { Redis } from '@upstash/redis';
import type {
  AssetDocument,
  AssetKind,
  WorkspaceDocument,
} from '../../shared/spinwheel/assets.js';
import type {
  PaperFoldStyle,
  PaperPlayerRecord,
  PaperSessionMeta,
  PaperSessionView,
  PaperSlipLayout,
  PaperTone,
  PersonalDrawReveal,
  PublicPaperPlayer,
  PublicPaperSlip,
  RevealedPairing,
} from '../../shared/spinwheel/paperSession.js';

/* -------------------------------------------------------------------------- */
/*                               NoSQL Store                                  */
/* -------------------------------------------------------------------------- */

const VALID_ASSET_KINDS = new Set<AssetKind>([
  'wheel',
  'draw-session',
  'palette',
  'media',
  'history',
]);

let cachedRedis: Redis | null = null;

export function getUpstashCredentials(): { url: string; token: string } | null {
  const url =
    process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';

  if (!url || !token) return null;
  return { url, token };
}

/**
 * Lazily initializes the Upstash Redis REST client so build-time module evaluation
 * never crashes when environment variables are not yet provisioned.
 */
export function getRedisClient(): Redis | null {
  if (cachedRedis) return cachedRedis;
  const creds = getUpstashCredentials();
  if (!creds) return null;

  cachedRedis = new Redis({
    url: creds.url,
    token: creds.token,
  });
  return cachedRedis;
}

export function sanitizeWorkspaceId(raw: string | null | undefined): string {
  const cleaned = (raw ?? 'default')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 40);
  return cleaned || 'default';
}

export function isValidAssetKind(value: unknown): value is AssetKind {
  return typeof value === 'string' && VALID_ASSET_KINDS.has(value as AssetKind);
}

export function workspaceKey(workspaceId: string): string {
  return `spinwheel:v1:workspace:${workspaceId}`;
}

export function assetsHashKey(workspaceId: string): string {
  return `spinwheel:v1:assets:${workspaceId}`;
}

export function parseStoredDoc<T>(raw: unknown): T | null {
  if (raw == null) return null;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }
  if (typeof raw === 'object') {
    return raw as T;
  }
  return null;
}

export async function readWorkspaceFromRedis(
  redis: Redis,
  workspaceId: string,
): Promise<WorkspaceDocument | null> {
  const raw = await redis.get(workspaceKey(workspaceId));
  return parseStoredDoc<WorkspaceDocument>(raw);
}

export async function writeWorkspaceToRedis(
  redis: Redis,
  workspace: WorkspaceDocument,
): Promise<WorkspaceDocument> {
  const next: WorkspaceDocument = {
    ...workspace,
    workspaceId: sanitizeWorkspaceId(workspace.workspaceId),
    updatedAt: Date.now(),
  };
  await redis.set(workspaceKey(next.workspaceId), next);
  return next;
}

export async function listAssetsFromRedis(
  redis: Redis,
  workspaceId: string,
  kind?: AssetKind,
): Promise<AssetDocument[]> {
  const map = await redis.hgetall<Record<string, unknown>>(
    assetsHashKey(workspaceId),
  );
  if (!map) return [];

  const docs: AssetDocument[] = [];
  for (const rawVal of Object.values(map)) {
    const parsed = parseStoredDoc<AssetDocument>(rawVal);
    if (!parsed) continue;
    if (kind && parsed.kind !== kind) continue;
    docs.push(parsed);
  }

  return docs.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveAssetToRedis(
  redis: Redis,
  doc: AssetDocument,
): Promise<AssetDocument> {
  await redis.hset(assetsHashKey(doc.workspaceId), {
    [doc.id]: doc,
  });
  return doc;
}

export async function deleteAssetFromRedis(
  redis: Redis,
  workspaceId: string,
  assetId: string,
): Promise<boolean> {
  const deleted = await redis.hdel(assetsHashKey(workspaceId), assetId);
  return deleted > 0;
}

/* --------------------- In-Memory Fallback (No Redis) ---------------------- */

const memoryWorkspaces = new Map<string, WorkspaceDocument>();
const memoryAssets = new Map<string, Map<string, AssetDocument>>();

function cloneValue<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

export function readWorkspaceFromMemory(
  workspaceId: string,
): WorkspaceDocument | null {
  const doc = memoryWorkspaces.get(workspaceId);
  return doc ? cloneValue(doc) : null;
}

export function writeWorkspaceToMemory(
  workspace: WorkspaceDocument,
): WorkspaceDocument {
  const next: WorkspaceDocument = {
    ...workspace,
    workspaceId: sanitizeWorkspaceId(workspace.workspaceId),
    updatedAt: Date.now(),
  };
  memoryWorkspaces.set(next.workspaceId, cloneValue(next));
  return cloneValue(next);
}

export function listAssetsFromMemory(
  workspaceId: string,
  kind?: AssetKind,
): AssetDocument[] {
  const map = memoryAssets.get(workspaceId);
  if (!map) return [];
  const docs: AssetDocument[] = [];
  for (const doc of map.values()) {
    if (kind && doc.kind !== kind) continue;
    docs.push(cloneValue(doc));
  }
  return docs.sort((a, b) => b.updatedAt - a.updatedAt);
}

export function saveAssetToMemory(doc: AssetDocument): AssetDocument {
  let map = memoryAssets.get(doc.workspaceId);
  if (!map) {
    map = new Map();
    memoryAssets.set(doc.workspaceId, map);
  }
  map.set(doc.id, cloneValue(doc));
  return cloneValue(doc);
}

export function deleteAssetFromMemory(
  workspaceId: string,
  assetId: string,
): boolean {
  const map = memoryAssets.get(workspaceId);
  if (!map) return false;
  return map.delete(assetId);
}

export function jsonError(message: string, status: number): Response {
  return Response.json({ ok: false, error: message }, { status });
}

/* -------------------------------------------------------------------------- */
/*                           Paper Session Store                              */
/* -------------------------------------------------------------------------- */

export const PAPER_TTL_SECONDS = 604_800; // 7 days
export const REVEAL_DELAY_MS = 3200;
const MAX_PLAYERS = 40;
const MAX_NAME_LENGTH = 24;

export type PaperProvider = PaperSessionView['provider'];

/** Minimal atomic hash store implemented by Upstash and in-memory backends. */
export interface PaperKv {
  hget(key: string, field: string): Promise<unknown>;
  hset(key: string, values: Record<string, unknown>): Promise<void>;
  hsetnx(key: string, field: string, value: unknown): Promise<boolean>;
  hgetall(key: string): Promise<Record<string, unknown>>;
  hdel(key: string, ...fields: string[]): Promise<void>;
  del(...keys: string[]): Promise<void>;
  expire(key: string, seconds: number): Promise<void>;
}

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const TONES: PaperTone[] = ['crimson', 'emerald', 'gold', 'sapphire', 'ivory', 'plum'];
const FOLDS: PaperFoldStyle[] = ['diamond', 'envelope', 'square', 'origami'];

export function generateSessionCode(): string {
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return code;
}

export function hashPin(pin: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(pin, salt, 32);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

export function verifyPin(pin: string, stored: string): boolean {
  const [saltHex, hashHex] = stored.split(':');
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(pin, Buffer.from(saltHex, 'hex'), expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/**
 * Uniformly random derangement (no fixed points) using CSPRNG Fisher-Yates
 * plus rejection sampling. Uniform over all derangements.
 */
export function generateUniformDerangement(ids: string[]): string[] {
  if (ids.length < 2) {
    throw new Error('A derangement requires at least 2 participants.');
  }
  for (;;) {
    const arr = [...ids];
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = randomInt(i + 1);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    if (arr.every((value, idx) => value !== ids[idx])) return arr;
  }
}

export function generateSlipLayouts(count: number): PaperSlipLayout[] {
  const slipR = Math.min(0.24, 0.62 / Math.sqrt(Math.max(1, count)));
  const placed: PaperSlipLayout[] = [];
  for (let i = 0; i < count; i += 1) {
    let minDist = slipR * 1.8;
    let x = 0;
    let y = 0;
    for (let attempt = 0; attempt < 240; attempt += 1) {
      if (attempt > 0 && attempt % 40 === 0) minDist *= 0.8;
      const radius = Math.sqrt(Math.random()) * 0.68;
      const theta = Math.random() * Math.PI * 2;
      x = Math.cos(theta) * radius;
      y = Math.sin(theta) * radius;
      if (placed.every((p) => Math.hypot(p.x - x, p.y - y) >= minDist)) break;
    }
    placed.push({
      index: i,
      x,
      y,
      rotation: Math.random() * 360 - 180,
      tone: TONES[randomInt(TONES.length)],
      foldStyle: FOLDS[randomInt(FOLDS.length)],
    });
  }
  return placed;
}

function newId(prefix: string): string {
  return `${prefix}${randomBytes(4).toString('hex')}`;
}

function newToken(): string {
  return randomBytes(16).toString('hex');
}

const k = {
  meta: (code: string) => `spinwheel:v1:paper:meta:${code}`,
  players: (code: string) => `spinwheel:v1:paper:players:${code}`,
  names: (code: string) => `spinwheel:v1:paper:names:${code}`,
  claims: (code: string) => `spinwheel:v1:paper:claims:${code}`,
  data: (code: string) => `spinwheel:v1:paper:data:${code}`,
};

async function touch(kv: PaperKv, code: string): Promise<void> {
  await Promise.all(
    [k.meta, k.players, k.names, k.claims, k.data].map((fn) =>
      kv.expire(fn(code), PAPER_TTL_SECONDS),
    ),
  );
}

async function readMeta(kv: PaperKv, code: string): Promise<PaperSessionMeta | null> {
  const raw = await kv.hget(k.meta(code), 'doc');
  return (raw as PaperSessionMeta | null) ?? null;
}

async function writeMeta(kv: PaperKv, meta: PaperSessionMeta): Promise<void> {
  await kv.hset(k.meta(meta.code), { doc: meta });
}

async function readPlayers(kv: PaperKv, code: string): Promise<PaperPlayerRecord[]> {
  const all = await kv.hgetall(k.players(code));
  return (Object.values(all) as PaperPlayerRecord[]).sort(
    (a, b) => a.joinedAt - b.joinedAt,
  );
}

async function readLayouts(kv: PaperKv, code: string): Promise<PaperSlipLayout[]> {
  const raw = await kv.hget(k.data(code), 'slips');
  return (raw as PaperSlipLayout[] | null) ?? [];
}

async function readAssignments(
  kv: PaperKv,
  code: string,
): Promise<Record<string, string>> {
  const raw = await kv.hget(k.data(code), 'assignments');
  return (raw as Record<string, string> | null) ?? {};
}

async function buildView(
  kv: PaperKv,
  code: string,
  provider: PaperProvider,
  hostToken: string | null,
  playerToken: string | null,
): Promise<PaperSessionView | null> {
  const [meta, players, layouts, claims] = await Promise.all([
    readMeta(kv, code),
    readPlayers(kv, code),
    readLayouts(kv, code),
    kv.hgetall(k.claims(code)),
  ]);
  if (!meta) return null;

  const isHost = Boolean(hostToken) && safeEqual(hostToken as string, meta.hostToken);
  const me = playerToken
    ? players.find((p) => safeEqual(p.token, playerToken))
    : undefined;

  const playerSlip = (id: string): number | null => {
    const v = claims[`player:${id}`];
    return typeof v === 'number' ? v : null;
  };

  const publicPlayers: PublicPaperPlayer[] = players.map((p) => {
    const slip = playerSlip(p.id);
    return {
      id: p.id,
      name: p.name,
      joinedAt: p.joinedAt,
      claimedDevice: p.claimedDevice,
      hasPicked: slip !== null,
      pickedSlipIndex: slip,
      isHost: p.isHost,
    };
  });

  const nameById = new Map(players.map((p) => [p.id, p.name]));
  const publicSlips: PublicPaperSlip[] = layouts.map((layout) => {
    const owner = claims[`slip:${layout.index}`];
    const ownerId = typeof owner === 'string' ? owner : null;
    return {
      ...layout,
      pickedByPlayerId: ownerId,
      pickedByName: ownerId ? (nameById.get(ownerId) ?? null) : null,
    };
  });

  let myDraw: PersonalDrawReveal | null = null;
  let pairings: RevealedPairing[] | null = null;

  if (meta.status === 'revealed') {
    const assignments = await readAssignments(kv, code);
    if (me) {
      const targetId = assignments[me.id];
      const target = players.find((p) => p.id === targetId);
      const slipIndex = playerSlip(me.id);
      const layout = layouts.find((l) => l.index === slipIndex);
      if (target) {
        myDraw = {
          targetPlayerId: target.id,
          targetName: target.name,
          slipIndex,
          tone: layout?.tone ?? 'crimson',
          foldStyle: layout?.foldStyle ?? 'diamond',
        };
      }
    }
    if (meta.boardRevealed) {
      pairings = players
        .map((p) => {
          const target = players.find((t) => t.id === assignments[p.id]);
          if (!target) return null;
          return {
            drawerId: p.id,
            drawerName: p.name,
            targetId: target.id,
            targetName: target.name,
            slipIndex: playerSlip(p.id),
          } satisfies RevealedPairing;
        })
        .filter((x): x is RevealedPairing => x !== null);
    }
  }

  return {
    code: meta.code,
    title: meta.title,
    status: meta.status,
    version: meta.version,
    serverNow: Date.now(),
    revealAt: meta.revealAt,
    boardRevealed: meta.boardRevealed,
    players: publicPlayers,
    slips: publicSlips,
    myPlayer: me ? (publicPlayers.find((p) => p.id === me.id) ?? null) : null,
    myDraw,
    pairings,
    isHost,
    provider,
  };
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function cleanName(raw: unknown): string {
  const name = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
  if (!name) throw new HttpError(400, 'Please enter a name.');
  return name.slice(0, MAX_NAME_LENGTH);
}

function cleanCode(raw: unknown): string {
  const code = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (!/^[A-Z0-9]{6}$/.test(code)) throw new HttpError(400, 'Invalid session code.');
  return code;
}

async function requireMeta(kv: PaperKv, code: string): Promise<PaperSessionMeta> {
  const meta = await readMeta(kv, code);
  if (!meta) throw new HttpError(404, 'Session not found or expired.');
  return meta;
}

function requireHost(meta: PaperSessionMeta, hostToken: string | null): void {
  if (!hostToken || !safeEqual(hostToken, meta.hostToken)) {
    throw new HttpError(403, 'Host authorization required.');
  }
}

async function addPlayer(
  kv: PaperKv,
  code: string,
  name: string,
  opts: { claimed: boolean; isHost: boolean },
): Promise<PaperPlayerRecord | null> {
  const player: PaperPlayerRecord = {
    id: newId('p'),
    name,
    joinedAt: Date.now(),
    claimedDevice: opts.claimed,
    token: newToken(),
    isHost: opts.isHost,
  };
  const reserved = await kv.hsetnx(k.names(code), name.toLowerCase(), player.id);
  if (!reserved) return null;
  await kv.hset(k.players(code), { [player.id]: player });
  return player;
}

async function ensureCapacity(kv: PaperKv, code: string): Promise<void> {
  const players = await readPlayers(kv, code);
  if (players.length >= MAX_PLAYERS) {
    throw new HttpError(409, `Session is full (max ${MAX_PLAYERS} players).`);
  }
}

async function bump(kv: PaperKv, meta: PaperSessionMeta, patch: Partial<PaperSessionMeta>) {
  const next: PaperSessionMeta = { ...meta, ...patch, version: meta.version + 1 };
  await writeMeta(kv, next);
  return next;
}

export async function handlePaperSessionRequest(
  request: Request,
  kv: PaperKv,
  provider: PaperProvider,
): Promise<Response> {
  try {
    const url = new URL(request.url);
    const hostToken = request.headers.get('x-host-token');
    const playerToken = request.headers.get('x-player-token');

    if (request.method === 'GET') {
      const code = cleanCode(url.searchParams.get('code'));
      const view = await buildView(kv, code, provider, hostToken, playerToken);
      if (!view) throw new HttpError(404, 'Session not found or expired.');
      return Response.json({ ok: true, view });
    }

    if (request.method !== 'POST') {
      throw new HttpError(405, 'Method not allowed.');
    }

    const body = (await request.json().catch(() => null)) as
      | (Record<string, unknown> & { action?: string })
      | null;
    if (!body || typeof body.action !== 'string') {
      throw new HttpError(400, 'Missing action.');
    }

    const respond = async (
      code: string,
      credentials?: Record<string, unknown>,
      status = 200,
    ) => {
      await touch(kv, code);
      const view = await buildView(
        kv,
        code,
        provider,
        (credentials?.hostToken as string | undefined) ?? hostToken,
        (credentials?.playerToken as string | undefined) ?? playerToken,
      );
      return Response.json({ ok: true, view, credentials }, { status });
    };

    if (body.action === 'create') {
      const title =
        (typeof body.title === 'string' ? body.title.trim() : '').slice(0, 60) || '聖誕交換禮物';
      const pin = typeof body.hostPin === 'string' ? body.hostPin.trim() : '';
      if (pin.length < 4 || pin.length > 12) {
        throw new HttpError(400, 'Host PIN must be 4-12 characters.');
      }
      const hostName = cleanName(body.hostName ?? 'Host');
      const hostParticipates = body.hostParticipates !== false;
      const initialNames = Array.isArray(body.initialPlayerNames)
        ? (body.initialPlayerNames as unknown[]).slice(0, MAX_PLAYERS)
        : [];

      let code = '';
      const meta: PaperSessionMeta = {
        code: '',
        title,
        status: 'lobby',
        hostPinHash: hashPin(pin),
        hostToken: newToken(),
        hostPlayerId: null,
        createdAt: Date.now(),
        version: 1,
        revealAt: null,
        boardRevealed: false,
      };
      for (let attempt = 0; attempt < 8 && !code; attempt += 1) {
        const candidate = generateSessionCode();
        meta.code = candidate;
        if (await kv.hsetnx(k.meta(candidate), 'doc', meta)) code = candidate;
      }
      if (!code) throw new HttpError(503, 'Could not allocate a session code. Try again.');

      let hostPlayer: PaperPlayerRecord | null = null;
      if (hostParticipates) {
        hostPlayer = await addPlayer(kv, code, hostName, { claimed: true, isHost: true });
        if (hostPlayer) await writeMeta(kv, { ...meta, hostPlayerId: hostPlayer.id });
      }
      for (const raw of initialNames) {
        try {
          const name = cleanName(raw);
          await addPlayer(kv, code, name, { claimed: false, isHost: false });
        } catch {
          // skip blank / duplicate names
        }
      }

      return respond(
        code,
        {
          code,
          hostToken: meta.hostToken,
          playerId: hostPlayer?.id,
          playerToken: hostPlayer?.token,
          playerName: hostPlayer?.name,
        },
        201,
      );
    }

    const code = cleanCode(body.code ?? url.searchParams.get('code'));
    const meta = await requireMeta(kv, code);

    if (body.action === 'host-login') {
      const pin = typeof body.hostPin === 'string' ? body.hostPin : '';
      if (!verifyPin(pin, meta.hostPinHash)) throw new HttpError(401, 'Incorrect host PIN.');
      const players = await readPlayers(kv, code);
      const hostPlayer = players.find((p) => p.id === meta.hostPlayerId);
      return respond(code, {
        code,
        hostToken: meta.hostToken,
        playerId: hostPlayer?.id,
        playerToken: hostPlayer?.token,
        playerName: hostPlayer?.name,
      });
    }

    if (body.action === 'join') {
      const players = await readPlayers(kv, code);

      const claimSlot = async (target: PaperPlayerRecord) => {
        const claimed: PaperPlayerRecord = { ...target, claimedDevice: true, token: newToken() };
        await kv.hset(k.players(code), { [claimed.id]: claimed });
        await bump(kv, meta, {});
        return respond(code, {
          code,
          playerId: claimed.id,
          playerToken: claimed.token,
          playerName: claimed.name,
        });
      };

      if (typeof body.claimPlayerId === 'string') {
        const target = players.find((p) => p.id === body.claimPlayerId);
        if (!target) throw new HttpError(404, 'Player slot not found.');
        if (target.claimedDevice) throw new HttpError(409, 'That name is already claimed.');
        return claimSlot(target);
      }

      const name = cleanName(body.playerName);
      const existing = players.find((p) => p.name.toLowerCase() === name.toLowerCase());
      if (existing) {
        if (!existing.claimedDevice) return claimSlot(existing);
        throw new HttpError(409, 'That name is already taken in this session.');
      }

      if (meta.status !== 'lobby') {
        throw new HttpError(409, 'The draw has already started.');
      }
      await ensureCapacity(kv, code);
      const created = await addPlayer(kv, code, name, { claimed: true, isHost: false });
      if (!created) throw new HttpError(409, 'That name is already taken in this session.');
      await bump(kv, meta, {});
      return respond(code, {
        code,
        playerId: created.id,
        playerToken: created.token,
        playerName: created.name,
      });
    }

    if (body.action === 'host-add-player') {
      requireHost(meta, hostToken);
      if (meta.status !== 'lobby') throw new HttpError(409, 'Players can only be added in the lobby.');
      const raw = Array.isArray(body.names) ? body.names : [body.name];
      let added = 0;
      for (const item of raw as unknown[]) {
        await ensureCapacity(kv, code);
        try {
          const created = await addPlayer(kv, code, cleanName(item), {
            claimed: false,
            isHost: false,
          });
          if (created) added += 1;
        } catch (err) {
          if (err instanceof HttpError && err.status === 409) throw err;
        }
      }
      if (added === 0) throw new HttpError(409, 'No new players were added (blank or duplicate).');
      await bump(kv, meta, {});
      return respond(code);
    }

    if (body.action === 'reset-player-device') {
      requireHost(meta, hostToken);
      const players = await readPlayers(kv, code);
      const target = players.find((p) => p.id === body.playerId);
      if (!target) throw new HttpError(404, 'Player not found.');
      if (target.isHost) throw new HttpError(400, 'Host device cannot be reset.');
      const reset: PaperPlayerRecord = { ...target, claimedDevice: false, token: newToken() };
      await kv.hset(k.players(code), { [reset.id]: reset });
      await bump(kv, meta, {});
      return respond(code);
    }

    if (body.action === 'kick') {
      requireHost(meta, hostToken);
      if (meta.status !== 'lobby') throw new HttpError(409, 'Players can only be removed in the lobby.');
      const players = await readPlayers(kv, code);
      const target = players.find((p) => p.id === body.playerId);
      if (!target) throw new HttpError(404, 'Player not found.');
      if (target.isHost) throw new HttpError(400, 'The host cannot be removed.');
      await kv.hdel(k.players(code), target.id);
      await kv.hdel(k.names(code), target.name.toLowerCase());
      await bump(kv, meta, {});
      return respond(code);
    }

    if (body.action === 'leave') {
      if (meta.status !== 'lobby') throw new HttpError(409, 'You cannot leave after the draw starts.');
      const players = await readPlayers(kv, code);
      const me = playerToken ? players.find((p) => safeEqual(p.token, playerToken)) : undefined;
      if (!me) throw new HttpError(403, 'Player authorization required.');
      if (me.isHost) throw new HttpError(400, 'The host cannot leave.');
      await kv.hdel(k.players(code), me.id);
      await kv.hdel(k.names(code), me.name.toLowerCase());
      await bump(kv, meta, {});
      return respond(code);
    }

    if (body.action === 'start-draw') {
      requireHost(meta, hostToken);
      if (meta.status !== 'lobby') throw new HttpError(409, 'Draw already started.');
      const players = await readPlayers(kv, code);
      if (players.length < 2) throw new HttpError(400, 'At least 2 players are required.');
      const ids = players.map((p) => p.id);
      const targets = generateUniformDerangement(ids);
      const assignments: Record<string, string> = {};
      ids.forEach((id, i) => {
        assignments[id] = targets[i];
      });
      await kv.del(k.claims(code));
      await kv.hset(k.data(code), {
        assignments,
        slips: generateSlipLayouts(players.length),
      });
      await bump(kv, meta, { status: 'drawing', revealAt: null, boardRevealed: false });
      return respond(code);
    }

    if (body.action === 'pick-slip') {
      if (meta.status !== 'drawing') throw new HttpError(409, 'Slips can only be picked while drawing.');
      const players = await readPlayers(kv, code);
      const me = playerToken ? players.find((p) => safeEqual(p.token, playerToken)) : undefined;
      if (!me) throw new HttpError(403, 'Player authorization required.');
      const slipIndex = Number(body.slipIndex);
      const layouts = await readLayouts(kv, code);
      if (!Number.isInteger(slipIndex) || slipIndex < 0 || slipIndex >= layouts.length) {
        throw new HttpError(400, 'Invalid slip.');
      }
      const result = await claimSlip(kv, code, me.id, slipIndex);
      if (result === 'player-has-other') throw new HttpError(409, 'You already picked a slip.');
      if (result === 'slip-taken') throw new HttpError(409, 'That slip was just taken. Pick another!');
      await bump(kv, meta, {});
      return respond(code);
    }

    if (body.action === 'reveal') {
      requireHost(meta, hostToken);
      if (meta.status !== 'drawing') throw new HttpError(409, 'Nothing to reveal yet.');
      const players = await readPlayers(kv, code);
      const claims = await kv.hgetall(k.claims(code));
      const unpicked = players.filter((p) => typeof claims[`player:${p.id}`] !== 'number');
      if (unpicked.length > 0) {
        if (body.autoPickRemaining !== true) {
          throw new HttpError(409, `${unpicked.length} player(s) have not picked a slip yet.`);
        }
        const layouts = await readLayouts(kv, code);
        const free = layouts
          .map((l) => l.index)
          .filter((i) => typeof claims[`slip:${i}`] !== 'string');
        for (let i = free.length - 1; i > 0; i -= 1) {
          const j = randomInt(i + 1);
          [free[i], free[j]] = [free[j], free[i]];
        }
        for (const player of unpicked) {
          let claimedOk = false;
          while (!claimedOk && free.length > 0) {
            const idx = free.pop() as number;
            claimedOk = (await claimSlip(kv, code, player.id, idx)) === 'ok';
          }
        }
      }
      await bump(kv, meta, {
        status: 'revealed',
        revealAt: Date.now() + REVEAL_DELAY_MS,
        boardRevealed: false,
      });
      return respond(code);
    }

    if (body.action === 'reveal-board') {
      requireHost(meta, hostToken);
      if (meta.status !== 'revealed') throw new HttpError(409, 'Reveal the draw first.');
      await bump(kv, meta, { boardRevealed: body.revealed !== false });
      return respond(code);
    }

    if (body.action === 'reset') {
      requireHost(meta, hostToken);
      await kv.del(k.claims(code), k.data(code));
      await bump(kv, meta, { status: 'lobby', revealAt: null, boardRevealed: false });
      return respond(code);
    }

    throw new HttpError(400, `Unknown action "${body.action}".`);
  } catch (error) {
    if (error instanceof HttpError) {
      return Response.json({ ok: false, error: error.message }, { status: error.status });
    }
    console.error('[paper-session] unexpected error', error);
    return Response.json({ ok: false, error: 'Internal server error.' }, { status: 500 });
  }
}

async function claimSlip(
  kv: PaperKv,
  code: string,
  playerId: string,
  slipIndex: number,
): Promise<'ok' | 'player-has-other' | 'slip-taken'> {
  const claimsKey = k.claims(code);
  const playerField = `player:${playerId}`;
  const gotPlayerLock = await kv.hsetnx(claimsKey, playerField, slipIndex);
  if (!gotPlayerLock) {
    const existing = await kv.hget(claimsKey, playerField);
    if (existing === slipIndex) return 'ok';
    return 'player-has-other';
  }
  const gotSlipLock = await kv.hsetnx(claimsKey, `slip:${slipIndex}`, playerId);
  if (!gotSlipLock) {
    const owner = await kv.hget(claimsKey, `slip:${slipIndex}`);
    if (owner === playerId) return 'ok';
    await kv.hdel(claimsKey, playerField);
    return 'slip-taken';
  }
  return 'ok';
}

export function createInMemoryKv(): PaperKv {
  const store = new Map<string, Map<string, unknown>>();
  const bucket = (key: string) => {
    let b = store.get(key);
    if (!b) {
      b = new Map();
      store.set(key, b);
    }
    return b;
  };
  return {
    async hget(key, field) {
      const v = store.get(key)?.get(field);
      return v === undefined ? null : cloneValue(v);
    },
    async hset(key, values) {
      const b = bucket(key);
      for (const [f, v] of Object.entries(values)) b.set(f, cloneValue(v));
    },
    async hsetnx(key, field, value) {
      const b = bucket(key);
      if (b.has(field)) return false;
      b.set(field, cloneValue(value));
      return true;
    },
    async hgetall(key) {
      const b = store.get(key);
      return b ? (cloneValue(Object.fromEntries(b)) as Record<string, unknown>) : {};
    },
    async hdel(key, ...fields) {
      const b = store.get(key);
      fields.forEach((f) => b?.delete(f));
    },
    async del(...keys) {
      keys.forEach((key) => store.delete(key));
    },
    async expire() {
      /* no-op */
    },
  };
}

export function createUpstashKv(redis: Redis): PaperKv {
  return {
    async hget(key, field) {
      return (await redis.hget(key, field)) ?? null;
    },
    async hset(key, values) {
      await redis.hset(key, values);
    },
    async hsetnx(key, field, value) {
      return (await redis.hsetnx(key, field, value)) === 1;
    },
    async hgetall(key) {
      return (await redis.hgetall<Record<string, unknown>>(key)) ?? {};
    },
    async hdel(key, ...fields) {
      if (fields.length > 0) await redis.hdel(key, ...fields);
    },
    async del(...keys) {
      if (keys.length > 0) await redis.del(...keys);
    },
    async expire(key, seconds) {
      await redis.expire(key, seconds);
    },
  };
}

const memoryPaperKv = createInMemoryKv();

export function getMemoryPaperKv(): PaperKv {
  return memoryPaperKv;
}
