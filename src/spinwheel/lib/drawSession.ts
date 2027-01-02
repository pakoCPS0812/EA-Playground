import type {
  DrawPairing,
  DrawSessionState,
  EligibleTargetsResult,
  SpinProof,
  WheelEntry,
} from '../../../shared/spinwheel/wheel';
import { secureRandomUint32 } from './fairness';

/**
 * Creates a fresh turn-by-turn pool draw session from the participant list.
 * Optionally shuffles the turn order using CSPRNG Fisher-Yates.
 */
export function createDrawSession(
  participants: WheelEntry[],
  shuffleOrder = false
): DrawSessionState {
  const turnOrder = participants.map((p) => ({ ...p }));

  if (shuffleOrder && turnOrder.length > 1) {
    for (let i = turnOrder.length - 1; i > 0; i -= 1) {
      const j = secureRandomUint32() % (i + 1);
      [turnOrder[i], turnOrder[j]] = [turnOrder[j], turnOrder[i]];
    }
  }

  return {
    turnOrder,
    remainingPoolIds: turnOrder.map((p) => p.id),
    currentTurnIndex: 0,
    pairings: [],
  };
}

export function isDrawComplete(session: DrawSessionState): boolean {
  return (
    session.turnOrder.length >= 2 &&
    session.currentTurnIndex >= session.turnOrder.length
  );
}

export function isDrawInProgress(session: DrawSessionState): boolean {
  return session.pairings.length > 0 && !isDrawComplete(session);
}

export function getCurrentDrawer(session: DrawSessionState): WheelEntry | null {
  if (session.turnOrder.length < 2) return null;
  return session.turnOrder[session.currentTurnIndex] ?? null;
}

export function getNextDrawer(session: DrawSessionState): WheelEntry | null {
  if (session.turnOrder.length < 2) return null;
  return session.turnOrder[session.currentTurnIndex + 1] ?? null;
}

export function getRemainingPool(session: DrawSessionState): WheelEntry[] {
  const remainingSet = new Set(session.remainingPoolIds);
  return session.turnOrder.filter((p) => remainingSet.has(p.id));
}

/**
 * Computes the mathematically valid, deadlock-free targets for the current drawer.
 *
 * Rules:
 * 1. A participant can never draw themselves (`target.id !== currentDrawer.id`).
 * 2. Already-drawn participants are removed from `remainingPoolIds`.
 * 3. Deadlock Guard: When exactly 2 drawers remain (`[d0, d1]`), if the final drawer
 *    `d1` is still in the remaining pool, `d0` MUST draw `d1` — otherwise `d1` would
 *    be left with only themselves on the final turn.
 */
export function getEligibleTargets(
  session: DrawSessionState
): EligibleTargetsResult {
  const currentDrawer = getCurrentDrawer(session);
  if (!currentDrawer) {
    return {
      eligible: [],
      deadlockGuarded: false,
      excludedSelf: null,
      reason: null,
    };
  }

  const remainingPool = getRemainingPool(session);
  const excludedSelf =
    remainingPool.find((p) => p.id === currentDrawer.id) ?? null;
  const candidates = remainingPool.filter((p) => p.id !== currentDrawer.id);

  const remainingDrawersCount =
    session.turnOrder.length - session.currentTurnIndex;

  if (remainingDrawersCount === 2 && candidates.length > 1) {
    const finalDrawer = session.turnOrder[session.turnOrder.length - 1];
    const forcedTarget = candidates.find((p) => p.id === finalDrawer.id);
    if (forcedTarget) {
      return {
        eligible: [forcedTarget],
        deadlockGuarded: true,
        excludedSelf,
        reason: `Locked to ${forcedTarget.label} so they cannot be stuck drawing themselves on the final turn.`,
      };
    }
  }

  return {
    eligible: candidates,
    deadlockGuarded: false,
    excludedSelf,
    reason: null,
  };
}

/**
 * Records the current drawer's spin result, pulls the drawn participant out of
 * the pool, and advances the turn pointer.
 */
export function recordDrawOutcome(
  session: DrawSessionState,
  drawn: WheelEntry,
  color: string,
  proof: SpinProof
): DrawSessionState {
  const currentDrawer = getCurrentDrawer(session);
  if (!currentDrawer) {
    throw new Error('Draw session is already complete.');
  }
  if (drawn.id === currentDrawer.id) {
    throw new Error('Invalid draw: a participant cannot draw themselves.');
  }
  if (!session.remainingPoolIds.includes(drawn.id)) {
    throw new Error('Invalid draw: participant is no longer in the pool.');
  }

  const pairing: DrawPairing = {
    turnNumber: session.currentTurnIndex + 1,
    drawer: currentDrawer,
    drawn,
    color,
    proof,
    timestamp: Date.now(),
  };

  return {
    ...session,
    remainingPoolIds: session.remainingPoolIds.filter((id) => id !== drawn.id),
    currentTurnIndex: session.currentTurnIndex + 1,
    pairings: [...session.pairings, pairing],
  };
}
