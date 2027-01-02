export type ThemeMode = 'dark' | 'light';

export type AppMode = 'free' | 'turn-draw' | 'paper-draw';

export type PaletteId = 'jewel' | 'aurora' | 'sunset' | 'neon';

export type FrictionCurve = 'cubic' | 'quartic' | 'quintic';

export interface WheelEntry {
  id: string;
  label: string;
  /** Optional per-slice custom hex override (otherwise derived from active palette). */
  color?: string;
}

export interface PhysicsConfig {
  /** Total spin duration in seconds (2.0 – 10.0). */
  durationSec: number;
  /** Deceleration curve shape. */
  friction: FrictionCurve;
  /** Whole revolutions before landing (3 – 12). */
  launchSpins: number;
}

export interface WheelConfig {
  title: string;
  entries: WheelEntry[];
  paletteId: PaletteId;
  physics: PhysicsConfig;
}

export interface SavedWheel {
  id: string;
  updatedAt: number;
  config: WheelConfig;
}

export interface SpinProof {
  rawUint32: number;
  rawHex: string;
  normalizedU: number;
  targetIndex: number;
  entryCount: number;
  targetDeltaDeg: number;
  finalAngleDeg: number;
  intraSliceOffset: number;
  timestamp: number;
  method: 'crypto.getRandomValues';
}

export interface TelemetrySnapshot {
  isSpinning: boolean;
  angularVelocityDegPerSec: number;
  rpm: number;
  currentAngleDeg: number;
  elapsedSec: number;
  remainingSec: number;
  progress: number;
  pegCrossings: number;
  totalRevolutions: number;
  activeSliceIndex: number;
}

export interface SpinHistoryItem {
  id: string;
  label: string;
  color: string;
  index: number;
  timestamp: number;
  proof: SpinProof;
}

export interface WheelPreset {
  id: string;
  name: string;
  tagline: string;
  paletteId: PaletteId;
  entries: string[];
}

export interface DrawPairing {
  turnNumber: number;
  drawer: WheelEntry;
  drawn: WheelEntry;
  color: string;
  proof: SpinProof;
  timestamp: number;
}

export interface DrawSessionState {
  turnOrder: WheelEntry[];
  remainingPoolIds: string[];
  currentTurnIndex: number;
  pairings: DrawPairing[];
}

export interface EligibleTargetsResult {
  eligible: WheelEntry[];
  deadlockGuarded: boolean;
  excludedSelf: WheelEntry | null;
  reason: string | null;
}
