/** Tiny muteable Web Audio synthesizer for the folded-paper mode. No assets needed. */

let ctx: AudioContext | null = null;
let muted = false;

try {
  muted = window.localStorage.getItem('spinwheel:paper:muted') === '1';
} catch {
  muted = false;
}

function getCtx(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) ctx = new Ctor();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

export function isPaperSoundMuted(): boolean {
  return muted;
}

export function setPaperSoundMuted(next: boolean): void {
  muted = next;
  try {
    window.localStorage.setItem('spinwheel:paper:muted', next ? '1' : '0');
  } catch {
    // ignore
  }
}

/** Filtered white-noise burst = paper rustle. */
export function playRustle(strength = 1): void {
  const audio = getCtx();
  if (!audio) return;
  const duration = 0.18 + 0.12 * strength;
  const buffer = audio.createBuffer(1, Math.floor(audio.sampleRate * duration), audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) {
    const env = 1 - i / data.length;
    data[i] = (Math.random() * 2 - 1) * env * env;
  }
  const src = audio.createBufferSource();
  src.buffer = buffer;
  const filter = audio.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 2400 + Math.random() * 1500;
  filter.Q.value = 0.8;
  const gain = audio.createGain();
  gain.gain.value = 0.16 * strength;
  src.connect(filter).connect(gain).connect(audio.destination);
  src.start();
}

export function playTick(final = false): void {
  const audio = getCtx();
  if (!audio) return;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = 'triangle';
  osc.frequency.value = final ? 880 : 520;
  gain.gain.setValueAtTime(0.0001, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.18, audio.currentTime + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.18);
  osc.connect(gain).connect(audio.destination);
  osc.start();
  osc.stop(audio.currentTime + 0.2);
}

/** Warm festive major chord. */
export function playChime(): void {
  const audio = getCtx();
  if (!audio) return;
  [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const start = audio.currentTime + i * 0.07;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.14, start + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.1);
    osc.connect(gain).connect(audio.destination);
    osc.start(start);
    osc.stop(start + 1.2);
  });
}
