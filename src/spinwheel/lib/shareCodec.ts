import type { PaletteId, WheelConfig } from '../../../shared/spinwheel/wheel';
import { PALETTES } from './palettes';
import { sanitizePhysicsConfig } from './physics';
import { createEntryId } from './presets';

const MAX_SHARED_ENTRIES = 60;
const MAX_LABEL_LENGTH = 60;
const MAX_TITLE_LENGTH = 64;

/** Compact wire representation for URL query sharing (?w=...) */
interface CompactSharePayload {
  v: 1;
  t: string;
  p: PaletteId;
  /** Entries encoded as either plain string or [label, hexColor] */
  e: Array<string | [string, string]>;
  /** Physics tuple: [durationSec, frictionCode, launchSpins] */
  ph?: [number, 'c' | 'q' | 'u', number];
}

const FRICTION_TO_CODE = {
  cubic: 'c',
  quartic: 'q',
  quintic: 'u',
} as const;

const CODE_TO_FRICTION = {
  c: 'cubic',
  q: 'quartic',
  u: 'quintic',
} as const;

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(base64Url: string): Uint8Array {
  const padded = base64Url
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(base64Url.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Serializes a WheelConfig into a compact UTF-8 safe base64url token suitable
 * for zero-backend `?w=...` share links.
 */
export function encodeWheelToParam(config: WheelConfig): string {
  const payload: CompactSharePayload = {
    v: 1,
    t: config.title.trim().slice(0, MAX_TITLE_LENGTH) || 'Spin Wheel',
    p: config.paletteId in PALETTES ? config.paletteId : 'jewel',
    e: config.entries.slice(0, MAX_SHARED_ENTRIES).map((entry) => {
      const label = entry.label.trim().slice(0, MAX_LABEL_LENGTH) || 'Option';
      if (entry.color && /^#[0-9a-fA-F]{6}$/.test(entry.color)) {
        return [label, entry.color];
      }
      return label;
    }),
    ph: [
      config.physics.durationSec,
      FRICTION_TO_CODE[config.physics.friction],
      config.physics.launchSpins,
    ],
  };

  const json = JSON.stringify(payload);
  const utf8Bytes = new TextEncoder().encode(json);
  return bytesToBase64Url(utf8Bytes);
}

/**
 * Decodes and validates a `?w=...` token back into a sanitized WheelConfig.
 * Returns null if the token is malformed, corrupted, or has fewer than 2 entries.
 */
export function decodeWheelFromParam(param: string): WheelConfig | null {
  if (!param || param.length > 8000) return null;

  try {
    const bytes = base64UrlToBytes(param);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as Partial<CompactSharePayload>;

    if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.e)) {
      return null;
    }

    const entries = parsed.e
      .slice(0, MAX_SHARED_ENTRIES)
      .map((item) => {
        if (typeof item === 'string') {
          const label = item.trim().slice(0, MAX_LABEL_LENGTH);
          return label ? { id: createEntryId(), label } : null;
        }
        if (Array.isArray(item) && typeof item[0] === 'string') {
          const label = item[0].trim().slice(0, MAX_LABEL_LENGTH);
          const color =
            typeof item[1] === 'string' && /^#[0-9a-fA-F]{6}$/.test(item[1])
              ? item[1]
              : undefined;
          return label ? { id: createEntryId(), label, color } : null;
        }
        return null;
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

    if (entries.length < 2) {
      return null;
    }

    const title =
      typeof parsed.t === 'string' && parsed.t.trim()
        ? parsed.t.trim().slice(0, MAX_TITLE_LENGTH)
        : 'Shared Wheel';

    const paletteId: PaletteId =
      typeof parsed.p === 'string' && parsed.p in PALETTES
        ? (parsed.p as PaletteId)
        : 'jewel';

    const physicsTuple = Array.isArray(parsed.ph) ? parsed.ph : undefined;
    const physics = sanitizePhysicsConfig({
      durationSec: typeof physicsTuple?.[0] === 'number' ? physicsTuple[0] : undefined,
      friction:
        physicsTuple?.[1] && physicsTuple[1] in CODE_TO_FRICTION
          ? CODE_TO_FRICTION[physicsTuple[1]]
          : undefined,
      launchSpins: typeof physicsTuple?.[2] === 'number' ? physicsTuple[2] : undefined,
    });

    return {
      title,
      entries,
      paletteId,
      physics,
    };
  } catch {
    return null;
  }
}

export function buildShareUrl(config: WheelConfig, currentHref: string): string {
  const url = new URL(currentHref);
  url.searchParams.set('w', encodeWheelToParam(config));
  return url.toString();
}
