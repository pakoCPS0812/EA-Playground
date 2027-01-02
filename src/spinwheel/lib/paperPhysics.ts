/**
 * Lightweight 2D rigid-body + spring physics for the folded-paper bowl.
 * Coordinates are normalized: the bowl is a circle of radius 1 centred at (0,0).
 * Pure functions (no DOM) so it is unit-testable and runs 60fps on phones.
 */

export interface PaperBody {
  index: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number; // degrees
  angularVel: number; // degrees / second
  tiltX: number; // degrees, 3D tilt from drag velocity
  tiltY: number;
  scale: number;
  zIndex: number;
  radius: number;
}

export interface PaperSlipSeed {
  index: number;
  x: number;
  y: number;
  rotation: number;
}

export interface PaperPhysicsOptions {
  gx: number;
  gy: number;
  linearDamping: number;
  angularDamping: number;
  restitution: number;
  bowlRadius: number;
  dragIndex: number | null;
  dragTargetX: number;
  dragTargetY: number;
}

export const DEFAULT_PAPER_OPTIONS: PaperPhysicsOptions = {
  gx: 0,
  gy: 0,
  linearDamping: 3.2,
  angularDamping: 2.6,
  restitution: 0.42,
  bowlRadius: 0.96,
  dragIndex: null,
  dragTargetX: 0,
  dragTargetY: 0,
};

/** Pull-out threshold: a slip dragged beyond this distance from centre is "plucked". */
export const PULL_OUT_DISTANCE = 1.02;

export function slipRadiusFor(count: number): number {
  return Math.min(0.24, 0.62 / Math.sqrt(Math.max(1, count)));
}

export function createPaperBodies(slips: PaperSlipSeed[]): PaperBody[] {
  const radius = slipRadiusFor(slips.length);
  return slips.map((slip, i) => ({
    index: slip.index,
    x: slip.x,
    y: slip.y,
    vx: 0,
    vy: 0,
    angle: slip.rotation,
    angularVel: 0,
    tiltX: 0,
    tiltY: 0,
    scale: 1,
    zIndex: i,
    radius,
  }));
}

export function isPulledOut(body: Pick<PaperBody, 'x' | 'y'>): boolean {
  return Math.hypot(body.x, body.y) > PULL_OUT_DISTANCE;
}

export function kineticEnergy(bodies: PaperBody[]): number {
  return bodies.reduce(
    (sum, b) => sum + b.vx * b.vx + b.vy * b.vy + (b.angularVel * b.angularVel) / 40000,
    0
  );
}

export interface StepResult {
  settled: boolean;
}

export function stepPaperPhysics(
  bodies: PaperBody[],
  dtRaw: number,
  options: Partial<PaperPhysicsOptions> = {}
): StepResult {
  const opt = { ...DEFAULT_PAPER_OPTIONS, ...options };
  // Clamp dt for stability (tab switches / slow frames) and substep.
  const dt = Math.min(Math.max(dtRaw, 0), 1 / 20);
  const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / steps;

  for (let s = 0; s < steps; s += 1) {
    for (const b of bodies) {
      const dragging = opt.dragIndex === b.index;

      if (dragging) {
        // Critically-damped spring toward the pointer.
        const k = 160;
        const c = 2 * Math.sqrt(k);
        b.vx += ((opt.dragTargetX - b.x) * k - b.vx * c) * h;
        b.vy += ((opt.dragTargetY - b.y) * k - b.vy * c) * h;
        b.scale += (1.18 - b.scale) * Math.min(1, h * 14);
        b.zIndex = 10_000;
      } else {
        b.vx += opt.gx * h;
        b.vy += opt.gy * h;
        const lin = Math.exp(-opt.linearDamping * h);
        b.vx *= lin;
        b.vy *= lin;
        b.scale += (1 - b.scale) * Math.min(1, h * 10);
      }
      b.angularVel *= Math.exp(-opt.angularDamping * h);

      b.x += b.vx * h;
      b.y += b.vy * h;
      b.angle += b.angularVel * h;

      // Velocity-coupled 3D tilt with spring return.
      const targetTiltX = Math.max(-35, Math.min(35, -b.vy * 18));
      const targetTiltY = Math.max(-35, Math.min(35, b.vx * 18));
      b.tiltX += (targetTiltX - b.tiltX) * Math.min(1, h * 12);
      b.tiltY += (targetTiltY - b.tiltY) * Math.min(1, h * 12);
    }

    // Slip-to-slip soft collisions.
    for (let i = 0; i < bodies.length; i += 1) {
      for (let j = i + 1; j < bodies.length; j += 1) {
        const a = bodies[i];
        const b = bodies[j];
        if (opt.dragIndex === a.index || opt.dragIndex === b.index) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = (a.radius + b.radius) * 0.92;
        const distSq = dx * dx + dy * dy;
        if (distSq >= minDist * minDist) continue;
        const dist = Math.sqrt(distSq) || 0.0001;
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = minDist - dist;
        a.x -= nx * overlap * 0.5;
        a.y -= ny * overlap * 0.5;
        b.x += nx * overlap * 0.5;
        b.y += ny * overlap * 0.5;

        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const velAlongNormal = rvx * nx + rvy * ny;
        if (velAlongNormal < 0) {
          const impulse = -(1 + opt.restitution) * velAlongNormal * 0.5;
          a.vx -= impulse * nx;
          a.vy -= impulse * ny;
          b.vx += impulse * nx;
          b.vy += impulse * ny;
          // Tangential component induces spin.
          const tangent = rvx * -ny + rvy * nx;
          a.angularVel -= tangent * 40;
          b.angularVel += tangent * 40;
        }
      }
    }

    // Bowl rim collision (skip for the dragged slip so it can be pulled out).
    for (const b of bodies) {
      if (opt.dragIndex === b.index) continue;
      const dist = Math.hypot(b.x, b.y);
      const limit = opt.bowlRadius - b.radius;
      if (dist > limit && dist > 0) {
        const nx = b.x / dist;
        const ny = b.y / dist;
        b.x = nx * limit;
        b.y = ny * limit;
        const vn = b.vx * nx + b.vy * ny;
        if (vn > 0) {
          b.vx -= (1 + opt.restitution) * vn * nx;
          b.vy -= (1 + opt.restitution) * vn * ny;
          const tangent = b.vx * -ny + b.vy * nx;
          b.angularVel += tangent * 30;
        }
      }
    }
  }

  const settled =
    opt.dragIndex === null &&
    opt.gx === 0 &&
    opt.gy === 0 &&
    kineticEnergy(bodies) < 0.0006 &&
    bodies.every((b) => Math.abs(b.tiltX) < 0.2 && Math.abs(b.tiltY) < 0.2 && Math.abs(b.scale - 1) < 0.005);
  return { settled };
}

/** Injects randomized radial + tangential velocity and spin (shake bowl / phone shake). */
export function applyShakeImpulse(
  bodies: PaperBody[],
  intensity = 1,
  random: () => number = Math.random
): void {
  for (const b of bodies) {
    const theta = random() * Math.PI * 2;
    const speed = (1.6 + random() * 2.4) * intensity;
    b.vx += Math.cos(theta) * speed;
    b.vy += Math.sin(theta) * speed;
    b.angularVel += (random() - 0.5) * 900 * intensity;
  }
}

export function triggerHaptic(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Haptics unsupported (e.g., iOS Safari).
  }
}
