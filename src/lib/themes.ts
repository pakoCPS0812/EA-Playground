export type ThemeId =
  | 'poker'
  | 'relax'
  | 'punk'
  | 'classic'
  | 'neon'
  | 'sunset'
  | 'ocean'
  | 'mahjong';

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  tagline: string;
  swatches: [string, string, string];
}

export const THEMES: readonly ThemeDefinition[] = [
  {
    id: 'poker',
    name: 'Poker',
    tagline: 'Emerald felt & gold',
    swatches: ['#0c3224', '#f59e0b', '#e11d48'],
  },
  {
    id: 'relax',
    name: 'Relax',
    tagline: 'Warm cream & matcha',
    swatches: ['#f4f1e8', '#3d6b56', '#c2414b'],
  },
  {
    id: 'punk',
    name: 'Punk',
    tagline: 'Midnight cyan & pink',
    swatches: ['#090514', '#00f0ff', '#ff2a85'],
  },
  {
    id: 'classic',
    name: 'Classic',
    tagline: 'HK pad & navy ink',
    swatches: ['#faf6eb', '#1e3a5f', '#dc2626'],
  },
  {
    id: 'neon',
    name: 'Neon',
    tagline: 'Laser lime & violet',
    swatches: ['#05050a', '#39ff14', '#a855f7'],
  },
  {
    id: 'sunset',
    name: 'Sunset',
    tagline: 'Twilight plum & coral',
    swatches: ['#1a0d16', '#fb923c', '#f43f5e'],
  },
  {
    id: 'ocean',
    name: 'Ocean',
    tagline: 'Coastal sky & teal',
    swatches: ['#eef6fb', '#0369a1', '#e11d48'],
  },
  {
    id: 'mahjong',
    name: 'Mahjong',
    tagline: 'Jade tile & cinnabar',
    swatches: ['#f3f7f2', '#047857', '#b91c1c'],
  },
] as const;

const VALID_THEME_SET = new Set<string>(THEMES.map((t) => t.id));
const THEME_STORAGE_KEY = 'bigtwo:theme';

function isValidTheme(value: string | null): value is ThemeId {
  return value !== null && VALID_THEME_SET.has(value);
}

export function getInitialTheme(): ThemeId {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (isValidTheme(stored)) return stored;
  } catch {
    // Ignore storage access errors.
  }
  return 'poker';
}

const THEME_COLORS: Record<ThemeId, string> = {
  poker: '#072017',
  relax: '#fcfaf4',
  punk: '#090514',
  classic: '#faf6eb',
  neon: '#05050a',
  sunset: '#1a0d16',
  ocean: '#eef6fb',
  mahjong: '#f3f7f2',
};

export function applyTheme(id: ThemeId): void {
  try {
    document.documentElement.dataset.theme = id;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', THEME_COLORS[id]);
    }
    window.localStorage.setItem(THEME_STORAGE_KEY, id);
  } catch {
    document.documentElement.dataset.theme = id;
  }
}
