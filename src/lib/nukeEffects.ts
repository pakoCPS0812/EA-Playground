import type { GameState } from '../../shared/types.ts';
import {
  getCardMultiplier,
  getCellEffective,
  isPlayerCountedInRound,
} from '../../shared/scoring.ts';

export interface NukedVictim {
  playerId: string;
  playerName: string;
  cards: number;
  multiplier: 2 | 3;
  effectivePoints: number;
}

export const SFX_MUTED_KEY = 'bigtwo:sfxMuted';

let sharedAudioCtx: AudioContext | null = null;
let sharedNoiseBuffer: AudioBuffer | null = null;

export function getSfxMuted(): boolean {
  try {
    return globalThis.localStorage?.getItem(SFX_MUTED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setSfxMuted(muted: boolean): void {
  try {
    globalThis.localStorage?.setItem(SFX_MUTED_KEY, String(muted));
  } catch {
    // Ignore storage access errors.
  }
}

export function extractNukedVictims(
  game: GameState,
  entries: Record<string, number>,
  lastManLoserId?: string | null,
): NukedVictim[] {
  const victims: NukedVictim[] = [];
  for (const [playerId, cards] of Object.entries(entries)) {
    if (!isPlayerCountedInRound(cards, entries, game.rules, { playerId, lastManLoserId })) {
      continue;
    }
    const mult = getCardMultiplier(cards, game.rules);
    if (mult === 2 || mult === 3) {
      const player = game.players.find((p) => p.id === playerId);
      victims.push({
        playerId,
        playerName: player?.name ?? playerId,
        cards,
        multiplier: mult,
        effectivePoints: getCellEffective(cards, game.rules),
      });
    }
  }
  victims.sort((a, b) => {
    if (b.multiplier !== a.multiplier) return b.multiplier - a.multiplier;
    return b.effectivePoints - a.effectivePoints;
  });
  return victims;
}

function getAudioContext(): AudioContext | null {
  try {
    if (typeof window === 'undefined') return null;
    if (sharedAudioCtx && sharedAudioCtx.state !== 'closed') {
      return sharedAudioCtx;
    }
    const Ctx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    sharedAudioCtx = new Ctx();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (sharedNoiseBuffer && sharedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return sharedNoiseBuffer;
  }
  const durationSec = 2.4;
  const length = Math.floor(ctx.sampleRate * durationSec);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  sharedNoiseBuffer = buffer;
  return buffer;
}

export function primeNukeAudio(): void {
  try {
    if (getSfxMuted()) return;
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
  } catch {
    // Ignore audio errors on restricted devices.
  }
}

export function playNukeSound(tier: 2 | 3): void {
  try {
    if (getSfxMuted()) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    const isMega = tier === 3;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-16, now);
    compressor.knee.setValueAtTime(18, now);
    compressor.ratio.setValueAtTime(8, now);
    compressor.attack.setValueAtTime(0.004, now);
    compressor.release.setValueAtTime(0.25, now);

    const master = ctx.createGain();
    master.gain.setValueAtTime(isMega ? 0.92 : 0.72, now);
    compressor.connect(master);
    master.connect(ctx.destination);

    // 1) Sub-bass detonation thump
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(isMega ? 165 : 140, now);
    subOsc.frequency.exponentialRampToValueAtTime(isMega ? 20 : 26, now + (isMega ? 1.65 : 1.1));
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(isMega ? 1.0 : 0.82, now + 0.012);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + (isMega ? 1.85 : 1.25));
    subOsc.connect(subGain);
    subGain.connect(compressor);
    subOsc.start(now);
    subOsc.stop(now + (isMega ? 1.9 : 1.3));

    // 2) Broadband explosion roar & shockwave tail
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = getNoiseBuffer(ctx);
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.Q.setValueAtTime(1.1, now);
    lowpass.frequency.setValueAtTime(isMega ? 5200 : 4200, now);
    lowpass.frequency.exponentialRampToValueAtTime(isMega ? 110 : 150, now + (isMega ? 2.15 : 1.45));

    const roarGain = ctx.createGain();
    roarGain.gain.setValueAtTime(0.001, now);
    roarGain.gain.linearRampToValueAtTime(isMega ? 0.95 : 0.75, now + 0.018);
    roarGain.gain.exponentialRampToValueAtTime(0.001, now + (isMega ? 2.25 : 1.55));
    noiseSrc.connect(lowpass);
    lowpass.connect(roarGain);
    roarGain.connect(compressor);
    noiseSrc.start(now);
    noiseSrc.stop(now + (isMega ? 2.3 : 1.6));

    // 3) High-impact transient crack
    const crackSrc = ctx.createBufferSource();
    crackSrc.buffer = getNoiseBuffer(ctx);
    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.setValueAtTime(isMega ? 1400 : 1100, now);
    bandpass.Q.setValueAtTime(0.8, now);
    const crackGain = ctx.createGain();
    crackGain.gain.setValueAtTime(isMega ? 0.85 : 0.6, now);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    crackSrc.connect(bandpass);
    bandpass.connect(crackGain);
    crackGain.connect(compressor);
    crackSrc.start(now);
    crackSrc.stop(now + 0.25);

    // 4) Extra secondary shockwave & descending siren accent for 3x Mega-Nuke
    if (isMega) {
      const sub2 = ctx.createOscillator();
      const sub2Gain = ctx.createGain();
      sub2.type = 'triangle';
      sub2.frequency.setValueAtTime(120, now + 0.18);
      sub2.frequency.exponentialRampToValueAtTime(22, now + 1.55);
      sub2Gain.gain.setValueAtTime(0.001, now + 0.18);
      sub2Gain.gain.linearRampToValueAtTime(0.65, now + 0.21);
      sub2Gain.gain.exponentialRampToValueAtTime(0.001, now + 1.7);
      sub2.connect(sub2Gain);
      sub2Gain.connect(compressor);
      sub2.start(now + 0.18);
      sub2.stop(now + 1.75);

      const siren = ctx.createOscillator();
      const sirenGain = ctx.createGain();
      siren.type = 'sawtooth';
      siren.frequency.setValueAtTime(680, now);
      siren.frequency.exponentialRampToValueAtTime(190, now + 0.55);
      const sirenFilter = ctx.createBiquadFilter();
      sirenFilter.type = 'lowpass';
      sirenFilter.frequency.setValueAtTime(1600, now);
      sirenGain.gain.setValueAtTime(0.001, now);
      sirenGain.gain.linearRampToValueAtTime(0.14, now + 0.02);
      sirenGain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
      siren.connect(sirenFilter);
      sirenFilter.connect(sirenGain);
      sirenGain.connect(compressor);
      siren.start(now);
      siren.stop(now + 0.62);
    }
  } catch {
    // Ignore audio errors on restricted devices.
  }
}
