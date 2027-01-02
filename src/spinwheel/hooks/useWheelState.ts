import { useCallback, useEffect, useState } from 'react';
import type {
  PaletteId,
  PhysicsConfig,
  SavedWheel,
  WheelConfig,
  WheelEntry,
} from '../../../shared/spinwheel/wheel';
import { secureRandomUint32 } from '../lib/fairness';
import { sanitizePhysicsConfig } from '../lib/physics';
import {
  WHEEL_PRESETS,
  configFromPreset,
  createEntryId,
  entriesFromLabels,
  getDefaultWheelConfig,
} from '../lib/presets';
import { decodeWheelFromParam } from '../lib/shareCodec';
import { loadPersistedState, savePersistedState } from '../lib/storage';

interface HydrationResult {
  config: WheelConfig;
  savedWheels: SavedWheel[];
  loadedFromShare: boolean;
}

function hydrateInitialState(): HydrationResult {
  const persisted = loadPersistedState();

  if (typeof window !== 'undefined') {
    const param = new URLSearchParams(window.location.search).get('w');
    if (param) {
      const decoded = decodeWheelFromParam(param);
      if (decoded) {
        return {
          config: decoded,
          savedWheels: persisted.savedWheels,
          loadedFromShare: true,
        };
      }
    }
  }

  return {
    config: persisted.activeWheel ?? getDefaultWheelConfig(),
    savedWheels: persisted.savedWheels,
    loadedFromShare: false,
  };
}

export function useWheelState() {
  const [initial] = useState<HydrationResult>(hydrateInitialState);
  const [config, setConfig] = useState<WheelConfig>(initial.config);
  const [savedWheels, setSavedWheels] = useState<SavedWheel[]>(initial.savedWheels);
  const [loadedFromShare, setLoadedFromShare] = useState<boolean>(
    initial.loadedFromShare
  );

  useEffect(() => {
    savePersistedState({ activeWheel: config, savedWheels });
  }, [config, savedWheels]);

  const setTitle = useCallback((title: string) => {
    setConfig((prev) => ({ ...prev, title }));
  }, []);

  const setPaletteId = useCallback((paletteId: PaletteId) => {
    setConfig((prev) => ({ ...prev, paletteId }));
  }, []);

  const updatePhysics = useCallback((patch: Partial<PhysicsConfig>) => {
    setConfig((prev) => ({
      ...prev,
      physics: sanitizePhysicsConfig({ ...prev.physics, ...patch }),
    }));
  }, []);

  const addEntry = useCallback((label: string) => {
    const trimmed = label.trim();
    if (!trimmed) return;
    setConfig((prev) => {
      if (prev.entries.length >= 60) return prev;
      return {
        ...prev,
        entries: [...prev.entries, { id: createEntryId(), label: trimmed.slice(0, 60) }],
      };
    });
  }, []);

  const updateEntry = useCallback(
    (id: string, patch: Partial<Pick<WheelEntry, 'label' | 'color'>>) => {
      setConfig((prev) => ({
        ...prev,
        entries: prev.entries.map((entry) =>
          entry.id === id ? { ...entry, ...patch } : entry
        ),
      }));
    },
    []
  );

  const removeEntry = useCallback((id: string) => {
    setConfig((prev) => {
      if (prev.entries.length <= 2) return prev;
      return {
        ...prev,
        entries: prev.entries.filter((entry) => entry.id !== id),
      };
    });
  }, []);

  const replaceEntriesFromBulkText = useCallback((rawText: string) => {
    const lines = rawText
      .split(/\r?\n/)
      .map((line) => line.trim().slice(0, 60))
      .filter(Boolean)
      .slice(0, 60);

    if (lines.length < 2) return false;
    setConfig((prev) => ({
      ...prev,
      entries: entriesFromLabels(lines),
    }));
    return true;
  }, []);

  const shuffleEntries = useCallback(() => {
    setConfig((prev) => {
      const next = [...prev.entries];
      // Fisher-Yates shuffle backed by Web Crypto CSPRNG
      for (let i = next.length - 1; i > 0; i -= 1) {
        const j = secureRandomUint32() % (i + 1);
        [next[i], next[j]] = [next[j], next[i]];
      }
      return { ...prev, entries: next };
    });
  }, []);

  const sortEntries = useCallback(() => {
    setConfig((prev) => ({
      ...prev,
      entries: [...prev.entries].sort((a, b) =>
        a.label.localeCompare(b.label, undefined, { sensitivity: 'base' })
      ),
    }));
  }, []);

  const clearCustomColors = useCallback(() => {
    setConfig((prev) => ({
      ...prev,
      entries: prev.entries.map(({ id, label }) => ({ id, label })),
    }));
  }, []);

  const applyPreset = useCallback((presetId: string) => {
    const preset = WHEEL_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setConfig((prev) => ({
      ...configFromPreset(preset),
      physics: prev.physics,
    }));
    setLoadedFromShare(false);
    // Clean ?w= param when switching away from a shared wheel
    if (typeof window !== 'undefined' && window.location.search.includes('w=')) {
      const url = new URL(window.location.href);
      url.searchParams.delete('w');
      window.history.replaceState({}, '', url.toString());
    }
  }, []);

  const saveCurrentWheel = useCallback(() => {
    const now = Date.now();
    const cleanTitle = config.title.trim() || 'Untitled Wheel';
    const snapshot: WheelConfig = {
      ...config,
      title: cleanTitle,
      entries: config.entries.map((e) => ({ ...e })),
      physics: { ...config.physics },
    };

    setSavedWheels((prev) => {
      const existingIdx = prev.findIndex(
        (w) => w.config.title.toLowerCase() === cleanTitle.toLowerCase()
      );
      if (existingIdx >= 0) {
        const updated = [...prev];
        updated[existingIdx] = {
          ...updated[existingIdx],
          updatedAt: now,
          config: snapshot,
        };
        return updated;
      }
      return [
        {
          id: createEntryId(),
          updatedAt: now,
          config: snapshot,
        },
        ...prev,
      ].slice(0, 12);
    });
  }, [config]);

  const loadSavedWheel = useCallback(
    (id: string) => {
      const found = savedWheels.find((w) => w.id === id);
      if (!found) return;
      setConfig({
        ...found.config,
        entries: found.config.entries.map((e) => ({ ...e })),
        physics: { ...found.config.physics },
      });
      setLoadedFromShare(false);
    },
    [savedWheels]
  );

  const deleteSavedWheel = useCallback((id: string) => {
    setSavedWheels((prev) => prev.filter((w) => w.id !== id));
  }, []);

  const resetToDefault = useCallback(() => {
    setConfig(getDefaultWheelConfig());
    setLoadedFromShare(false);
    if (typeof window !== 'undefined' && window.location.search.includes('w=')) {
      const url = new URL(window.location.href);
      url.searchParams.delete('w');
      window.history.replaceState({}, '', url.toString());
    }
  }, []);

  const replaceConfig = useCallback((nextConfig: WheelConfig) => {
    setConfig({
      ...nextConfig,
      entries: nextConfig.entries.map((e) => ({ ...e })),
      physics: sanitizePhysicsConfig(nextConfig.physics ?? {}),
    });
    setLoadedFromShare(false);
  }, []);

  return {
    config,
    savedWheels,
    loadedFromShare,
    replaceConfig,
    setTitle,
    setPaletteId,
    updatePhysics,
    addEntry,
    updateEntry,
    removeEntry,
    replaceEntriesFromBulkText,
    shuffleEntries,
    sortEntries,
    clearCustomColors,
    applyPreset,
    saveCurrentWheel,
    loadSavedWheel,
    deleteSavedWheel,
    resetToDefault,
  };
}
