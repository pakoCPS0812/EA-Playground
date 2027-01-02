import { describe, expect, it } from 'vitest';
import {
  DELETE as spinwheelDelete,
  GET as spinwheelGet,
  POST as spinwheelPost,
  PUT as spinwheelPut,
} from '../api/spinwheel/[resource].ts';
import {
  assetsHashKey,
  generateUniformDerangement,
  hashPin,
  isValidAssetKind,
  sanitizeWorkspaceId,
  verifyPin,
  workspaceKey,
} from '../api/_lib/spinwheelStore.ts';
import type { PhysicsConfig, WheelConfig, WheelEntry } from '../shared/spinwheel/wheel.ts';
import {
  createDrawSession,
  getCurrentDrawer,
  getEligibleTargets,
  recordDrawOutcome,
} from '../src/spinwheel/lib/drawSession.ts';
import {
  getSliceIndexAtAngle,
  normalizeAngleDeg,
  pickFairSpin,
  secureRandomUint32,
} from '../src/spinwheel/lib/fairness.ts';
import {
  applyShakeImpulse,
  createPaperBodies,
  isPulledOut,
  stepPaperPhysics,
} from '../src/spinwheel/lib/paperPhysics.ts';
import {
  computeAngularVelocityDegPerSec,
  degPerSecToRpm,
  easeOut,
  easeOutDerivative,
  sanitizePhysicsConfig,
} from '../src/spinwheel/lib/physics.ts';
import { generateQrSvgDataUrl } from '../src/spinwheel/lib/qrSvg.ts';
import {
  buildShareUrl,
  decodeWheelFromParam,
  encodeWheelToParam,
} from '../src/spinwheel/lib/shareCodec.ts';

const TEST_PHYSICS: PhysicsConfig = {
  durationSec: 4,
  friction: 'quartic',
  launchSpins: 6,
};

function makeEntries(names: string[]): WheelEntry[] {
  return names.map((label, i) => ({ id: `id_${i}`, label }));
}

describe('spinwheel fairness engine', () => {
  it('normalizes positive, negative, and multi-revolution angles', () => {
    expect(normalizeAngleDeg(0)).toBe(0);
    expect(normalizeAngleDeg(360)).toBe(0);
    expect(normalizeAngleDeg(-45)).toBe(315);
    expect(normalizeAngleDeg(735)).toBe(15);
  });

  it('maps 12-o-clock pointer angles accurately to slice indices', () => {
    expect(getSliceIndexAtAngle(0, 4)).toBe(0);
    expect(getSliceIndexAtAngle(10, 4)).toBe(3);
    expect(getSliceIndexAtAngle(90, 4)).toBe(3);
    expect(getSliceIndexAtAngle(180, 4)).toBe(2);
    expect(getSliceIndexAtAngle(270, 4)).toBe(1);
  });

  it('always lands strictly inside the CSPRNG-chosen target slice', () => {
    const counts = [2, 3, 5, 8, 12];
    for (const count of counts) {
      for (let i = 0; i < 40; i += 1) {
        const start = (i * 37) % 360;
        const result = pickFairSpin(count, start, TEST_PHYSICS);
        expect(result.targetIndex).toBeGreaterThanOrEqual(0);
        expect(result.targetIndex).toBeLessThan(count);
        const landed = getSliceIndexAtAngle(result.finalAngleDeg, count);
        expect(landed).toBe(result.targetIndex);
      }
    }
  });

  it('produces valid 32-bit unsigned integers with secureRandomUint32', () => {
    for (let i = 0; i < 100; i += 1) {
      const value = secureRandomUint32();
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(0x100000000);
    }
  });
});

describe('spinwheel physics', () => {
  it('satisfies boundary conditions and monotonic increase for all friction curves', () => {
    const curves = ['cubic', 'quartic', 'quintic'] as const;
    for (const curve of curves) {
      expect(easeOut(0, curve)).toBeCloseTo(0, 6);
      expect(easeOut(1, curve)).toBeCloseTo(1, 6);
      let prev = -1;
      for (let i = 0; i <= 20; i += 1) {
        const val = easeOut(i / 20, curve);
        expect(val).toBeGreaterThanOrEqual(prev);
        prev = val;
      }
    }
  });

  it('matches analytical derivative and RPM conversion', () => {
    const h = 1e-4;
    const t = 0.35;
    const numeric = (easeOut(t + h, 'quartic') - easeOut(t - h, 'quartic')) / (2 * h);
    expect(easeOutDerivative(t, 'quartic')).toBeCloseTo(numeric, 4);

    const omega = computeAngularVelocityDegPerSec(1800, 5, 0, 'cubic');
    expect(omega).toBeGreaterThan(0);
    expect(degPerSecToRpm(360)).toBeCloseTo(60, 6);
  });

  it('clamps out-of-range physics inputs safely', () => {
    const clamped = sanitizePhysicsConfig({ durationSec: 99, launchSpins: -5 });
    expect(clamped.durationSec).toBe(10);
    expect(clamped.launchSpins).toBe(3);
  });
});

describe('spinwheel turn-by-turn derangement engine', () => {
  it('handles 2 participants cleanly with zero self-draw', () => {
    const entries = makeEntries(['Alice', 'Bob']);
    let session = createDrawSession(entries, false);
    const firstDrawer = getCurrentDrawer(session)!;
    const firstEligible = getEligibleTargets(session);
    expect(firstEligible.eligible.map((e) => e.id)).not.toContain(firstDrawer.id);

    const pick1 = firstEligible.eligible[0];
    session = recordDrawOutcome(
      session,
      pick1,
      '#fff',
      pickFairSpin(firstEligible.eligible.length, 0, TEST_PHYSICS).proof,
    );
    const secondEligible = getEligibleTargets(session);
    expect(secondEligible.eligible.map((e) => e.id)).toEqual([firstDrawer.id]);
  });

  it('activates deadlock guard on 3-person draw', () => {
    const entries = makeEntries(['Alice', 'Bob', 'Carol']);
    let session = createDrawSession(entries, false);
    const bob = entries[1];
    session = recordDrawOutcome(
      session,
      bob,
      '#fff',
      pickFairSpin(2, 0, TEST_PHYSICS).proof,
    );
    const bobEligible = getEligibleTargets(session);
    expect(bobEligible.deadlockGuarded).toBe(true);
    expect(bobEligible.eligible.map((e) => e.label)).toEqual(['Carol']);
  });

  it('produces valid derangements across randomized sessions', () => {
    for (let n = 2; n <= 12; n += 1) {
      const entries = makeEntries(Array.from({ length: n }, (_, i) => `P${i}`));
      let session = createDrawSession(entries, true);
      for (let step = 0; step < n; step += 1) {
        const res = getEligibleTargets(session);
        expect(res.eligible.length).toBeGreaterThanOrEqual(1);
        const drawer = getCurrentDrawer(session)!;
        expect(res.eligible.some((e) => e.id === drawer.id)).toBe(false);
        const picked = res.eligible[secureRandomUint32() % res.eligible.length];
        session = recordDrawOutcome(
          session,
          picked,
          '#6366f1',
          pickFairSpin(res.eligible.length, 0, TEST_PHYSICS).proof,
        );
      }
      expect(session.pairings).toHaveLength(n);
      for (const p of session.pairings) {
        expect(p.drawer.id).not.toBe(p.drawn.id);
      }
    }
  });
});

describe('spinwheel paper physics & qr', () => {
  it('creates bodies, shakes inside bowl, and supports dragging out', () => {
    const seeds = Array.from({ length: 6 }, (_, i) => ({
      index: i,
      x: (i - 2.5) * 0.12,
      y: 0,
      rotation: i * 30,
    }));
    const bodies = createPaperBodies(seeds);
    expect(bodies).toHaveLength(6);
    applyShakeImpulse(bodies, 1.5);
    stepPaperPhysics(bodies, 0.016);
    for (const b of bodies) {
      expect(Number.isFinite(b.x)).toBe(true);
      expect(Number.isFinite(b.y)).toBe(true);
      expect(Math.hypot(b.x, b.y)).toBeLessThanOrEqual(1.05);
    }
    for (let i = 0; i < 40; i += 1) {
      stepPaperPhysics(bodies, 0.016, {
        dragIndex: 0,
        dragTargetX: 1.3,
        dragTargetY: 0,
      });
    }
    expect(isPulledOut(bodies[0])).toBe(true);
  });

  it('generates an SVG data URL for invite links', () => {
    const url = generateQrSvgDataUrl('https://example.com/spin-wheel?paper=ABC123', 4);
    expect(url).toMatch(/^data:image\/svg\+xml/);
  });
});

describe('spinwheel URL share codec', () => {
  const sampleConfig: WheelConfig = {
    title: '聖誕抽獎',
    paletteId: 'aurora',
    entries: [
      { id: '1', label: '🎁 Gift A', color: '#ff3366' },
      { id: '2', label: '🎉 Gift B' },
      { id: '3', label: '🍜 Dinner' },
    ],
    physics: { durationSec: 5, friction: 'quartic', launchSpins: 7 },
  };

  it('round-trips configs including Unicode/emoji and custom colors', () => {
    const encoded = encodeWheelToParam(sampleConfig);
    const decoded = decodeWheelFromParam(encoded);
    expect(decoded).not.toBeNull();
    expect(decoded!.title).toBe('聖誕抽獎');
    expect(decoded!.paletteId).toBe('aurora');
    expect(decoded!.entries.map((e) => e.label)).toEqual(['🎁 Gift A', '🎉 Gift B', '🍜 Dinner']);
    expect(decoded!.entries[0].color).toBe('#ff3366');
    expect(decoded!.physics).toEqual(sampleConfig.physics);
  });

  it('rejects invalid payloads and preserves path in buildShareUrl', () => {
    expect(decodeWheelFromParam('not-valid-base64!!!')).toBeNull();
    const url = buildShareUrl(sampleConfig, 'https://ea.example/spin-wheel');
    expect(url.startsWith('https://ea.example/spin-wheel?w=')).toBe(true);
  });
});

describe('spinwheel store helpers & consolidated API route', () => {
  it('sanitizes workspace IDs and builds expected Redis keys', () => {
    expect(sanitizeWorkspaceId(' Team Alpha! ')).toBe('teamalpha');
    expect(sanitizeWorkspaceId('')).toBe('default');
    expect(workspaceKey('demo')).toBe('spinwheel:v1:workspace:demo');
    expect(assetsHashKey('demo')).toBe('spinwheel:v1:assets:demo');
    expect(isValidAssetKind('wheel')).toBe(true);
    expect(isValidAssetKind('invalid')).toBe(false);
  });

  it('hashes and verifies host PINs and generates valid derangements', () => {
    const hashed = hashPin('2468');
    expect(verifyPin('2468', hashed)).toBe(true);
    expect(verifyPin('0000', hashed)).toBe(false);
    const ids = ['a', 'b', 'c', 'd', 'e'];
    const perm = generateUniformDerangement(ids);
    expect(perm).toHaveLength(ids.length);
    for (let i = 0; i < ids.length; i += 1) {
      expect(perm[i]).not.toBe(ids[i]);
    }
  });

  it('handles workspace, assets, and paper-session endpoints in memory mode', async () => {
    const wsId = `test_${Date.now()}`;
    const sampleConfig: WheelConfig = {
      title: 'API Test Wheel',
      paletteId: 'jewel',
      entries: makeEntries(['A', 'B']),
      physics: { durationSec: 4, friction: 'cubic', launchSpins: 5 },
    };

    // Workspace PUT -> GET
    const putRes = await spinwheelPut(
      new Request(`http://localhost/api/spinwheel/workspace?workspace=${wsId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId: wsId,
          theme: 'dark',
          mode: 'free',
          config: sampleConfig,
          drawSession: createDrawSession(sampleConfig.entries),
          history: [],
        }),
      }),
    );
    expect(putRes.status).toBe(200);
    const getWsRes = await spinwheelGet(
      new Request(`http://localhost/api/spinwheel/workspace?workspace=${wsId}`),
    );
    expect(getWsRes.status).toBe(200);
    const getWsJson = (await getWsRes.json()) as { ok: boolean; workspace: { config: WheelConfig } };
    expect(getWsJson.ok).toBe(true);
    expect(getWsJson.workspace.config.title).toBe('API Test Wheel');

    // Assets POST -> GET -> DELETE
    const createAssetRes = await spinwheelPost(
      new Request(`http://localhost/api/spinwheel/assets?workspace=${wsId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'wheel',
          name: 'Saved Test Wheel',
          payload: sampleConfig,
        }),
      }),
    );
    expect(createAssetRes.status).toBe(201);
    const assetJson = (await createAssetRes.json()) as { ok: boolean; asset: { id: string } };
    const listAssetsRes = await spinwheelGet(
      new Request(`http://localhost/api/spinwheel/assets?workspace=${wsId}`),
    );
    const listAssetsJson = (await listAssetsRes.json()) as { assets: Array<{ id: string }> };
    expect(listAssetsJson.assets.some((a) => a.id === assetJson.asset.id)).toBe(true);
    const delAssetRes = await spinwheelDelete(
      new Request(
        `http://localhost/api/spinwheel/assets?workspace=${wsId}&id=${assetJson.asset.id}`,
        { method: 'DELETE' },
      ),
    );
    expect(delAssetRes.status).toBe(200);

    // Paper Session POST create -> GET -> POST join -> start-draw
    const createPaperRes = await spinwheelPost(
      new Request('http://localhost/api/spinwheel/paper-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          title: 'Party Draw',
          hostName: 'Alice',
          hostPin: '1234',
        }),
      }),
    );
    expect(createPaperRes.status).toBe(201);
    const paperCreateJson = (await createPaperRes.json()) as {
      ok: boolean;
      view: { code: string; status: string };
      credentials: { hostToken: string };
    };
    const { code } = paperCreateJson.view;
    const { hostToken } = paperCreateJson.credentials;

    const joinRes = await spinwheelPost(
      new Request('http://localhost/api/spinwheel/paper-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'join', code, playerName: 'Bob' }),
      }),
    );
    expect(joinRes.status).toBe(200);

    const startRes = await spinwheelPost(
      new Request('http://localhost/api/spinwheel/paper-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-host-token': hostToken },
        body: JSON.stringify({ action: 'start-draw', code }),
      }),
    );
    expect(startRes.status).toBe(200);
    const startJson = (await startRes.json()) as { view: { status: string; slips: unknown[] } };
    expect(startJson.view.status).toBe('drawing');
    expect(startJson.view.slips).toHaveLength(2);

    // Unknown resource & wrong method
    const notFoundRes = await spinwheelGet(new Request('http://localhost/api/spinwheel/nope'));
    expect(notFoundRes.status).toBe(404);
    const badMethodRes = await spinwheelDelete(
      new Request('http://localhost/api/spinwheel/paper-session', { method: 'DELETE' }),
    );
    expect(badMethodRes.status).toBe(405);
  });
});
