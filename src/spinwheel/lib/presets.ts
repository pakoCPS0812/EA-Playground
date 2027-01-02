import type { WheelConfig, WheelEntry, WheelPreset } from '../../../shared/spinwheel/wheel';
import { DEFAULT_PHYSICS } from './physics';

export const WHEEL_PRESETS: WheelPreset[] = [
  {
    id: 'christmas-draw',
    name: '聖誕交換禮物',
    tagline: 'Christmas Secret Santa & Lucky Draw',
    paletteId: 'sunset',
    entries: [
      'Alice',
      'Bob',
      'Charlie',
      'Diana',
      'Ethan',
      'Fiona',
    ],
  },
  {
    id: 'lunch-picker',
    name: 'Lunch Picker',
    tagline: 'End team lunch debates in 5 seconds',
    paletteId: 'jewel',
    entries: [
      'Ramen',
      'Sushi',
      'Tacos',
      'Poke Bowl',
      'Thai Curry',
      'Smash Burgers',
      'Mediterranean',
      'Wood-Fired Pizza',
    ],
  },
  {
    id: 'giveaway-raffle',
    name: 'Giveaway Raffle',
    tagline: 'Provably fair CSPRNG prize draw',
    paletteId: 'sunset',
    entries: [
      'Grand Prize',
      'Mechanical Keyboard',
      'Noise-Canceling Buds',
      '$50 Gift Card',
      'Hoodie Drop',
      'VIP Swag Box',
      'Coffee Bundle',
      'Bonus Spin',
    ],
  },
  {
    id: 'team-standup',
    name: 'Team Standup',
    tagline: 'Pick who leads or demos next',
    paletteId: 'aurora',
    entries: [
      'Alex',
      'Maya',
      'Jordan',
      'Priya',
      'Liam',
      'Sofia',
    ],
  },
  {
    id: 'decision-maker',
    name: 'Quick Decision',
    tagline: 'Break analysis paralysis fast',
    paletteId: 'neon',
    entries: [
      'Ship It Now',
      'Sleep On It',
      'Definitely Yes',
      'Hard Pass',
      'Ask the Team',
      'Run an Experiment',
    ],
  },
  {
    id: 'recharge-break',
    name: 'Recharge Break',
    tagline: 'Healthy 10-minute focus reset',
    paletteId: 'aurora',
    entries: [
      '10-Min Walk',
      'Stretch & Hydrate',
      'Pour-Over Coffee',
      'Box Breathing',
      'Step Outside',
      'Quick Playlist',
    ],
  },
];

export function createEntryId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 8);
  }
  return Math.random().toString(36).slice(2, 10);
}

export function entriesFromLabels(labels: string[]): WheelEntry[] {
  return labels.map((label) => ({
    id: createEntryId(),
    label,
  }));
}

export function configFromPreset(preset: WheelPreset): WheelConfig {
  return {
    title: preset.name,
    entries: entriesFromLabels(preset.entries),
    paletteId: preset.paletteId,
    physics: { ...DEFAULT_PHYSICS },
  };
}

export function getDefaultWheelConfig(): WheelConfig {
  return configFromPreset(WHEEL_PRESETS[0]);
}
