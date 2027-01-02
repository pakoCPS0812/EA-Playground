import type { FrictionCurve, PhysicsConfig } from '../../../shared/spinwheel/wheel';

export const DEFAULT_PHYSICS: PhysicsConfig = {
  durationSec: 5.0,
  friction: 'quartic',
  launchSpins: 6,
};

export interface FrictionMeta {
  id: FrictionCurve;
  label: string;
  exponent: number;
  description: string;
}

export const FRICTION_CURVES: Record<FrictionCurve, FrictionMeta> = {
  cubic: {
    id: 'cubic',
    label: 'Smooth Cubic',
    exponent: 3,
    description: 'Balanced, brisk deceleration',
  },
  quartic: {
    id: 'quartic',
    label: 'Natural Quartic',
    exponent: 4,
    description: 'Realistic bearing friction feel',
  },
  quintic: {
    id: 'quintic',
    label: 'Dramatic Quintic',
    exponent: 5,
    description: 'Long suspenseful final crawl',
  },
};

export const FRICTION_CURVE_LIST: FrictionMeta[] = Object.values(FRICTION_CURVES);

/**
 * Evaluates ease-out polynomial E(p) = 1 - (1 - p)^k for p in [0, 1].
 */
export function easeOut(progress: number, curve: FrictionCurve): number {
  const p = Math.min(1, Math.max(0, progress));
  const k = FRICTION_CURVES[curve].exponent;
  return 1 - Math.pow(1 - p, k);
}

/**
 * Analytical derivative E'(p) = k * (1 - p)^(k - 1) for instantaneous velocity.
 */
export function easeOutDerivative(progress: number, curve: FrictionCurve): number {
  const p = Math.min(1, Math.max(0, progress));
  const k = FRICTION_CURVES[curve].exponent;
  return k * Math.pow(1 - p, k - 1);
}

/**
 * Instantaneous angular velocity in degrees/second at normalized progress p.
 */
export function computeAngularVelocityDegPerSec(
  targetDeltaDeg: number,
  durationSec: number,
  progress: number,
  curve: FrictionCurve
): number {
  if (durationSec <= 0 || progress >= 1) return 0;
  return (targetDeltaDeg / durationSec) * easeOutDerivative(progress, curve);
}

/**
 * Converts angular velocity from deg/s to RPM (revolutions per minute).
 */
export function degPerSecToRpm(degPerSec: number): number {
  return degPerSec / 6;
}

/**
 * Clamps physics parameters to safe interactive ranges.
 */
export function sanitizePhysicsConfig(input: Partial<PhysicsConfig>): PhysicsConfig {
  const durationSec =
    typeof input.durationSec === 'number' && Number.isFinite(input.durationSec)
      ? Math.min(10, Math.max(2, Math.round(input.durationSec * 10) / 10))
      : DEFAULT_PHYSICS.durationSec;

  const launchSpins =
    typeof input.launchSpins === 'number' && Number.isFinite(input.launchSpins)
      ? Math.min(12, Math.max(3, Math.round(input.launchSpins)))
      : DEFAULT_PHYSICS.launchSpins;

  const friction: FrictionCurve =
    input.friction === 'cubic' ||
    input.friction === 'quartic' ||
    input.friction === 'quintic'
      ? input.friction
      : DEFAULT_PHYSICS.friction;

  return { durationSec, launchSpins, friction };
}
