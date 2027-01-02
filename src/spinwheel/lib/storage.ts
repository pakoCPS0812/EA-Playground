import type { SavedWheel, ThemeMode, WheelConfig } from '../../../shared/spinwheel/wheel';
import { PALETTES } from './palettes';
import { sanitizePhysicsConfig } from './physics';

export const STORAGE_KEY = 'spinwheel:v1';

export interface PersistedAppState {
  theme: ThemeMode;
  activeWheel: WheelConfig | null;
  savedWheels: SavedWheel[];
}

const DEFAULT_PERSISTED: PersistedAppState = {
  theme: 'dark',
  activeWheel: null,
  savedWheels: [],
};

function isValidWheelConfig(value: unknown): value is WheelConfig {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<WheelConfig>;
  return (
    typeof candidate.title === 'string' &&
    Array.isArray(candidate.entries) &&
    candidate.entries.length >= 2 &&
    typeof candidate.paletteId === 'string' &&
    candidate.paletteId in PALETTES
  );
}

export function loadPersistedState(): PersistedAppState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PERSISTED;

    const parsed = JSON.parse(raw) as Partial<PersistedAppState>;
    const theme: ThemeMode = parsed.theme === 'light' ? 'light' : 'dark';

    const activeWheel = isValidWheelConfig(parsed.activeWheel)
      ? {
          ...parsed.activeWheel,
          physics: sanitizePhysicsConfig(parsed.activeWheel.physics ?? {}),
        }
      : null;

    const savedWheels: SavedWheel[] = Array.isArray(parsed.savedWheels)
      ? parsed.savedWheels
          .filter(
            (item): item is SavedWheel =>
              Boolean(item) &&
              typeof item.id === 'string' &&
              typeof item.updatedAt === 'number' &&
              isValidWheelConfig(item.config)
          )
          .map((item) => ({
            ...item,
            config: {
              ...item.config,
              physics: sanitizePhysicsConfig(item.config.physics ?? {}),
            },
          }))
      : [];

    return { theme, activeWheel, savedWheels };
  } catch {
    return DEFAULT_PERSISTED;
  }
}

export function savePersistedState(partial: Partial<PersistedAppState>): void {
  try {
    const existing = loadPersistedState();
    const next: PersistedAppState = {
      theme: partial.theme ?? existing.theme,
      activeWheel:
        partial.activeWheel !== undefined ? partial.activeWheel : existing.activeWheel,
      savedWheels: partial.savedWheels ?? existing.savedWheels,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or private-browsing write errors gracefully
  }
}
