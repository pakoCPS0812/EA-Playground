import type { PhysicsConfig, SpinProof } from '../../../shared/spinwheel/wheel';

const UINT32_RANGE = 0x100000000; // 2^32

export type RandomUint32Source = () => number;

/**
 * Cryptographically secure 32-bit unsigned integer via Web Crypto API.
 */
export function secureRandomUint32(): number {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0];
}

/**
 * Normalizes any angle in degrees into [0, 360).
 */
export function normalizeAngleDeg(angleDeg: number): number {
  return ((angleDeg % 360) + 360) % 360;
}

/**
 * Maps a clockwise wheel rotation angle (relative to 12 o'clock) to the active
 * slice index under the 12 o'clock pointer.
 *
 * Slice `i` occupies wheel-local `[i * sliceDeg, (i + 1) * sliceDeg)` clockwise
 * starting from 12 o'clock when `angleDeg === 0`.
 */
export function getSliceIndexAtAngle(angleDeg: number, entryCount: number): number {
  if (entryCount <= 0) return -1;
  const sliceDeg = 360 / entryCount;
  const pointerLocalAngle = normalizeAngleDeg(-angleDeg);
  const idx = Math.floor(pointerLocalAngle / sliceDeg);
  return Math.min(entryCount - 1, Math.max(0, idx));
}

export interface FairSpinResult {
  targetIndex: number;
  targetDeltaDeg: number;
  finalAngleDeg: number;
  proof: SpinProof;
}

/**
 * Selects a uniformly distributed winning slice using CSPRNG rejection sampling
 * (eliminating modulo bias), plus a separate safe intra-slice landing offset
 * inside [8%, 92%] of the slice arc so the pointer never lands ambiguously on a divider.
 */
export function pickFairSpin(
  entryCount: number,
  currentAngleDeg: number,
  physics: PhysicsConfig,
  randomSource: RandomUint32Source = secureRandomUint32
): FairSpinResult {
  if (entryCount < 1) {
    throw new Error('Cannot spin a wheel with zero entries.');
  }

  // Rejection sampling eliminates modulo bias when 2^32 is not divisible by entryCount
  const limit = Math.floor(UINT32_RANGE / entryCount) * entryCount;
  let rawUint32 = randomSource();
  while (rawUint32 >= limit) {
    rawUint32 = randomSource();
  }

  const targetIndex = rawUint32 % entryCount;
  const normalizedU = rawUint32 / UINT32_RANGE;

  // Separate CSPRNG draw for visual landing position inside the winning slice
  const jitterU = randomSource() / UINT32_RANGE;
  const intraSliceOffset = 0.08 + jitterU * 0.84;

  const sliceDeg = 360 / entryCount;
  const targetLocalAngle = (targetIndex + intraSliceOffset) * sliceDeg;

  const currentMod = normalizeAngleDeg(currentAngleDeg);
  const desiredMod = normalizeAngleDeg(360 - targetLocalAngle);
  const forwardAdjustment = normalizeAngleDeg(desiredMod - currentMod);

  const targetDeltaDeg = physics.launchSpins * 360 + forwardAdjustment;
  const finalAngleDeg = currentAngleDeg + targetDeltaDeg;

  const proof: SpinProof = {
    rawUint32,
    rawHex: `0x${rawUint32.toString(16).toUpperCase().padStart(8, '0')}`,
    normalizedU,
    targetIndex,
    entryCount,
    targetDeltaDeg,
    finalAngleDeg,
    intraSliceOffset,
    timestamp: Date.now(),
    method: 'crypto.getRandomValues',
  };

  return {
    targetIndex,
    targetDeltaDeg,
    finalAngleDeg,
    proof,
  };
}
