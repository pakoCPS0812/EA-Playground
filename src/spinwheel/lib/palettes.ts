import type { PaletteId, WheelEntry } from '../../../shared/spinwheel/wheel';

export interface WheelPalette {
  id: PaletteId;
  name: string;
  description: string;
  colors: string[];
}

export const PALETTES: Record<PaletteId, WheelPalette> = {
  jewel: {
    id: 'jewel',
    name: 'Jewel Prism',
    description: 'Deep sapphire, emerald, amethyst & ruby',
    colors: [
      '#2563EB', // Sapphire
      '#059669', // Emerald
      '#7C3AED', // Amethyst
      '#E11D48', // Ruby
      '#D97706', // Amber
      '#0D9488', // Teal
      '#4F46E5', // Indigo
      '#DB2777', // Rose
    ],
  },
  aurora: {
    id: 'aurora',
    name: 'Aurora Borealis',
    description: 'Northern lights cyan, mint & violet',
    colors: [
      '#06B6D4', // Cyan
      '#10B981', // Mint
      '#8B5CF6', // Violet
      '#0284C7', // Sky
      '#D946EF', // Fuchsia
      '#14B8A6', // Teal
      '#6366F1', // Periwinkle
      '#0EA5E9', // Glacier
    ],
  },
  sunset: {
    id: 'sunset',
    name: 'Sunset Luxe',
    description: 'Warm coral, tangerine, gold & plum',
    colors: [
      '#F43F5E', // Coral
      '#F97316', // Tangerine
      '#EAB308', // Gold
      '#9333EA', // Plum
      '#DC2626', // Crimson
      '#F59E0B', // Amber
      '#EC4899', // Berry
      '#EA580C', // Burnt Orange
    ],
  },
  neon: {
    id: 'neon',
    name: 'Slate & Neon',
    description: 'Dark obsidian slices with electric neon',
    colors: [
      '#0F172A', // Slate 900
      '#06B6D4', // Electric Cyan
      '#1E293B', // Slate 800
      '#84CC16', // Neon Lime
      '#312E81', // Deep Indigo
      '#EC4899', // Hot Magenta
      '#1E1B4B', // Midnight
      '#A855F7', // Neon Violet
    ],
  },
};

export const PALETTE_LIST: WheelPalette[] = Object.values(PALETTES);

/**
 * Resolves the fill color for a given entry and slice index.
 */
export function getSliceColor(
  entry: WheelEntry,
  index: number,
  paletteId: PaletteId,
  customPaletteColors?: string[] | null
): string {
  if (entry.color && /^#[0-9a-fA-F]{6}$/.test(entry.color)) {
    return entry.color;
  }
  if (customPaletteColors && customPaletteColors.length > 0) {
    return customPaletteColors[index % customPaletteColors.length];
  }
  const palette = PALETTES[paletteId] ?? PALETTES.jewel;
  return palette.colors[index % palette.colors.length];
}

/**
 * Computes WCAG 2.1 relative luminance and returns a crisp readable
 * text color (#FFFFFF or #0F172A) for any 6-digit hex background color.
 */
export function getReadableTextColor(hex: string): '#FFFFFF' | '#0F172A' {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#FFFFFF';

  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;

  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);

  const luminance =
    0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);

  // Threshold tuned so mid-bright golds/limes use dark slate while jewel tones use pure white
  return luminance > 0.38 ? '#0F172A' : '#FFFFFF';
}
