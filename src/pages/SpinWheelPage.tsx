import '../styles/spinwheel.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Database,
  ListChecks,
  Lock,
  Play,
  RotateCcw,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import type {
  AssetDocument,
  MediaAssetPayload,
  WorkspaceDocument,
} from '../../shared/spinwheel/assets';
import type { RevealedPairing } from '../../shared/spinwheel/paperSession';
import type {
  AppMode,
  DrawSessionState,
  SpinHistoryItem,
  SpinProof,
  TelemetrySnapshot,
  ThemeMode,
  WheelEntry,
} from '../../shared/spinwheel/wheel';
import { useI18n } from '../lib/i18n.tsx';
import type { ThemeId } from '../lib/themes.ts';
import { useWheelState } from '../spinwheel/hooks/useWheelState';
import { useCloudDb } from '../spinwheel/hooks/useCloudDb';
import { SpinWheelHeader } from '../spinwheel/components/SpinWheelHeader';
import {
  SpinWheelCanvas,
  type SpinWheelHandle,
} from '../spinwheel/components/SpinWheelCanvas';
import { EntriesPanel } from '../spinwheel/components/EntriesPanel';
import { TelemetryPanel } from '../spinwheel/components/TelemetryPanel';
import { DrawPoolPanel } from '../spinwheel/components/DrawPoolPanel';
import { DbAssetsPanel } from '../spinwheel/components/DbAssetsPanel';
import { PaperDrawMode } from '../spinwheel/components/paper/PaperDrawMode';
import { WinnerModal } from '../spinwheel/components/WinnerModal';
import { getPaperCodeFromUrl } from '../spinwheel/lib/paperSessionClient';
import {
  createDrawSession,
  getCurrentDrawer,
  getEligibleTargets,
  getNextDrawer,
  isDrawComplete,
  isDrawInProgress,
  recordDrawOutcome,
} from '../spinwheel/lib/drawSession';
import { getSliceColor } from '../spinwheel/lib/palettes';
import { createEntryId } from '../spinwheel/lib/presets';

export interface SpinWheelPageProps {
  theme: ThemeId;
  onChangeTheme: (theme: ThemeId) => void;
  onBackToHub: () => void;
  onOpenRecords?: () => void;
}

type DockTab = 'draw' | 'entries' | 'telemetry' | 'db';

interface LastTurnSummary {
  drawerName: string;
  turnNumber: number;
  totalTurns: number;
  nextDrawerName: string | null;
  remainingInPool: number;
}

const INITIAL_TELEMETRY: TelemetrySnapshot = {
  isSpinning: false,
  angularVelocityDegPerSec: 0,
  rpm: 0,
  currentAngleDeg: 0,
  elapsedSec: 0,
  remainingSec: 0,
  progress: 0,
  pegCrossings: 0,
  totalRevolutions: 0,
  activeSliceIndex: 0,
};

function toSpinWheelCanvasTheme(theme: ThemeId): ThemeMode {
  return theme === 'relax' || theme === 'classic' || theme === 'ocean' || theme === 'mahjong'
    ? 'light'
    : 'dark';
}

export function SpinWheelPage({
  theme,
  onChangeTheme,
  onBackToHub,
  onOpenRecords,
}: SpinWheelPageProps) {
  const { t } = useI18n();
  const spinTheme: ThemeMode = toSpinWheelCanvasTheme(theme);
  const wheel = useWheelState();
  const wheelRef = useRef<SpinWheelHandle>(null);

  const [hasInitialPaperParam] = useState<boolean>(() =>
    Boolean(getPaperCodeFromUrl()),
  );
  const [mode, setMode] = useState<AppMode>(() =>
    hasInitialPaperParam ? 'paper-draw' : 'free',
  );
  const [activeTab, setActiveTab] = useState<DockTab>('entries');
  const [isSpinning, setIsSpinning] = useState(false);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(INITIAL_TELEMETRY);
  const [lastProof, setLastProof] = useState<SpinProof | null>(null);
  const [history, setHistory] = useState<SpinHistoryItem[]>([]);
  const [latestWinner, setLatestWinner] = useState<SpinHistoryItem | null>(null);
  const [winnerModalOpen, setWinnerModalOpen] = useState(false);

  const [activeHeaderLogoAssetId, setActiveHeaderLogoAssetId] = useState<
    string | null
  >(null);
  const [activeWheelBadgeAssetId, setActiveWheelBadgeAssetId] = useState<
    string | null
  >(null);
  const [activeCustomPaletteColors, setActiveCustomPaletteColors] = useState<
    string[] | null
  >(null);

  const [drawSession, setDrawSession] = useState<DrawSessionState>(() =>
    createDrawSession(wheel.config.entries),
  );
  const [lastTurnSummary, setLastTurnSummary] = useState<LastTurnSummary | null>(
    null,
  );

  // Hydrate workspace from DB without overriding EA Playground's global theme
  const handleHydrateWorkspace = useCallback(
    (doc: WorkspaceDocument) => {
      if (doc.mode === 'free' || doc.mode === 'turn-draw') {
        setMode(doc.mode);
      }
      if (doc.config && Array.isArray(doc.config.entries) && doc.config.entries.length >= 2) {
        wheel.replaceConfig(doc.config);
      }
      if (doc.drawSession && Array.isArray(doc.drawSession.turnOrder)) {
        setDrawSession(doc.drawSession);
      }
      if (Array.isArray(doc.history)) {
        setHistory(doc.history.slice(0, 20));
      }
      setActiveHeaderLogoAssetId(doc.activeHeaderLogoAssetId ?? null);
      setActiveWheelBadgeAssetId(doc.activeWheelBadgeAssetId ?? null);
      setActiveCustomPaletteColors(
        Array.isArray(doc.activeCustomPaletteColors) &&
          doc.activeCustomPaletteColors.length > 0
          ? doc.activeCustomPaletteColors
          : null,
      );
    },
    [wheel],
  );

  const cloudDb = useCloudDb({
    skipInitialWorkspaceHydration: wheel.loadedFromShare || hasInitialPaperParam,
    onHydrateWorkspace: handleHydrateWorkspace,
  });

  const headerLogoUrl = useMemo(() => {
    if (!activeHeaderLogoAssetId) return null;
    const found = cloudDb.assets.find(
      (a): a is AssetDocument<'media'> =>
        a.kind === 'media' && a.id === activeHeaderLogoAssetId,
    );
    return found?.payload.dataUrl ?? null;
  }, [activeHeaderLogoAssetId, cloudDb.assets]);

  const wheelBadgeUrl = useMemo(() => {
    if (!activeWheelBadgeAssetId) return null;
    const found = cloudDb.assets.find(
      (a): a is AssetDocument<'media'> =>
        a.kind === 'media' && a.id === activeWheelBadgeAssetId,
    );
    return found?.payload.dataUrl ?? null;
  }, [activeWheelBadgeAssetId, cloudDb.assets]);

  const colorById = useMemo(() => {
    const map: Record<string, string> = {};
    wheel.config.entries.forEach((entry, idx) => {
      map[entry.id] = getSliceColor(
        entry,
        idx,
        wheel.config.paletteId,
        activeCustomPaletteColors,
      );
    });
    return map;
  }, [wheel.config.entries, wheel.config.paletteId, activeCustomPaletteColors]);

  useEffect(() => {
    setDrawSession((prev) => {
      if (prev.pairings.length > 0) return prev;
      return createDrawSession(wheel.config.entries);
    });
  }, [wheel.config.entries]);

  const buildWorkspacePayload = useCallback(
    () => ({
      theme: spinTheme,
      mode,
      config: wheel.config,
      drawSession,
      history,
      activeHeaderLogoAssetId,
      activeWheelBadgeAssetId,
      activeCustomPaletteColors,
    }),
    [
      spinTheme,
      mode,
      wheel.config,
      drawSession,
      history,
      activeHeaderLogoAssetId,
      activeWheelBadgeAssetId,
      activeCustomPaletteColors,
    ],
  );

  useEffect(() => {
    if (!cloudDb.hydrated || isSpinning || mode === 'paper-draw') return;
    cloudDb.scheduleWorkspaceSync(buildWorkspacePayload());
  }, [
    cloudDb.hydrated,
    cloudDb.scheduleWorkspaceSync,
    isSpinning,
    mode,
    buildWorkspacePayload,
  ]);

  const drawInProgress = mode === 'turn-draw' && isDrawInProgress(drawSession);
  const drawComplete = mode === 'turn-draw' && isDrawComplete(drawSession);
  const currentDrawer =
    mode === 'turn-draw' ? getCurrentDrawer(drawSession) : null;

  const eligibleResult = useMemo(
    () => getEligibleTargets(drawSession),
    [drawSession],
  );

  const activeWheelEntries = useMemo<WheelEntry[]>(() => {
    if (mode === 'free') return wheel.config.entries;
    return eligibleResult.eligible.map((entry) => ({
      ...entry,
      color: colorById[entry.id] ?? entry.color,
    }));
  }, [mode, wheel.config.entries, eligibleResult.eligible, colorById]);

  const clearOutcomeState = useCallback(() => {
    setLatestWinner(null);
    setLastProof(null);
    setWinnerModalOpen(false);
    setLastTurnSummary(null);
  }, []);

  const resetDrawSession = useCallback(
    (shuffleOrder = false) => {
      setDrawSession(createDrawSession(wheel.config.entries, shuffleOrder));
      clearOutcomeState();
    },
    [wheel.config.entries, clearOutcomeState],
  );

  const handleModeChange = useCallback(
    (nextMode: AppMode) => {
      if (isSpinning || nextMode === mode) return;
      setMode(nextMode);
      clearOutcomeState();
      if (nextMode === 'turn-draw') {
        setDrawSession(createDrawSession(wheel.config.entries));
        setActiveTab('draw');
      } else if (activeTab === 'draw') {
        setActiveTab('entries');
      }
    },
    [isSpinning, mode, clearOutcomeState, wheel.config.entries, activeTab],
  );

  const handleSpinStart = useCallback((proof: SpinProof) => {
    setIsSpinning(true);
    setWinnerModalOpen(false);
    setLastProof(proof);
  }, []);

  const handleSpinComplete = useCallback(
    (winner: WheelEntry, index: number, color: string, proof: SpinProof) => {
      setIsSpinning(false);
      const record: SpinHistoryItem = {
        id: createEntryId(),
        label: winner.label,
        color,
        index,
        timestamp: Date.now(),
        proof,
      };

      if (mode === 'turn-draw') {
        const drawer = getCurrentDrawer(drawSession);
        if (drawer) {
          const nextSession = recordDrawOutcome(drawSession, winner, color, proof);
          const nextDrawer = getNextDrawer(drawSession);
          setDrawSession(nextSession);
          setLastTurnSummary({
            drawerName: drawer.label,
            turnNumber: drawSession.currentTurnIndex + 1,
            totalTurns: drawSession.turnOrder.length,
            nextDrawerName: nextDrawer?.label ?? null,
            remainingInPool: nextSession.remainingPoolIds.length,
          });
        }
      } else {
        setLastTurnSummary(null);
      }

      setLatestWinner(record);
      setHistory((prev) => [record, ...prev].slice(0, 20));
      setWinnerModalOpen(true);
    },
    [mode, drawSession],
  );

  const triggerSpin = useCallback(() => {
    wheelRef.current?.spin();
  }, []);

  const handleSelectPreset = useCallback(
    (presetId: string) => {
      wheel.applyPreset(presetId);
      setActiveCustomPaletteColors(null);
      setDrawSession((prev) => ({ ...prev, pairings: [] }));
      clearOutcomeState();
    },
    [wheel, clearOutcomeState],
  );

  const handleLoadSavedWheel = useCallback(
    (id: string) => {
      wheel.loadSavedWheel(id);
      setActiveCustomPaletteColors(null);
      setDrawSession((prev) => ({ ...prev, pairings: [] }));
      clearOutcomeState();
    },
    [wheel, clearOutcomeState],
  );

  const handleResetDefault = useCallback(() => {
    wheel.resetToDefault();
    setActiveCustomPaletteColors(null);
    setDrawSession((prev) => ({ ...prev, pairings: [] }));
    clearOutcomeState();
  }, [wheel, clearOutcomeState]);

  const handlePaletteChange = useCallback(
    (paletteId: typeof wheel.config.paletteId) => {
      setActiveCustomPaletteColors(null);
      wheel.setPaletteId(paletteId);
    },
    [wheel],
  );

  const handleSaveWheelAsset = useCallback(
    async (name: string) => {
      await cloudDb.saveAssetToDb({
        kind: 'wheel',
        name,
        payload: {
          ...wheel.config,
          entries: wheel.config.entries.map((e) => ({ ...e })),
          physics: { ...wheel.config.physics },
        },
      });
    },
    [cloudDb, wheel.config],
  );

  const handleSaveDrawSessionAsset = useCallback(
    async (name: string) => {
      await cloudDb.saveAssetToDb({
        kind: 'draw-session',
        name,
        payload: drawSession,
      });
    },
    [cloudDb, drawSession],
  );

  const handleSavePaletteAsset = useCallback(
    async (name: string, colors: string[]) => {
      await cloudDb.saveAssetToDb({
        kind: 'palette',
        name,
        payload: { colors },
      });
    },
    [cloudDb],
  );

  const handleSaveHistoryAsset = useCallback(
    async (name: string) => {
      await cloudDb.saveAssetToDb({
        kind: 'history',
        name,
        payload: { items: history },
      });
    },
    [cloudDb, history],
  );

  const handleSaveMediaAsset = useCallback(
    async (name: string, payload: MediaAssetPayload) => {
      const saved = await cloudDb.saveAssetToDb({
        kind: 'media',
        name,
        payload,
      });
      if (saved) {
        if (payload.role === 'header-logo') {
          setActiveHeaderLogoAssetId(saved.id);
        } else {
          setActiveWheelBadgeAssetId(saved.id);
        }
      }
    },
    [cloudDb],
  );

  const handleLoadAsset = useCallback(
    (asset: AssetDocument) => {
      switch (asset.kind) {
        case 'wheel': {
          const payload = (asset as AssetDocument<'wheel'>).payload;
          wheel.replaceConfig(payload);
          setActiveCustomPaletteColors(null);
          setDrawSession(createDrawSession(payload.entries));
          clearOutcomeState();
          break;
        }
        case 'draw-session': {
          const payload = (asset as AssetDocument<'draw-session'>).payload;
          setMode('turn-draw');
          if (payload.turnOrder.length >= 2) {
            wheel.replaceConfig({
              ...wheel.config,
              entries: payload.turnOrder,
            });
          }
          setDrawSession(payload);
          clearOutcomeState();
          setActiveTab('draw');
          break;
        }
        case 'palette': {
          const payload = (asset as AssetDocument<'palette'>).payload;
          setActiveCustomPaletteColors(payload.colors);
          break;
        }
        case 'history': {
          const payload = (asset as AssetDocument<'history'>).payload;
          setHistory(payload.items);
          setActiveTab('telemetry');
          break;
        }
        case 'media': {
          const payload = (asset as AssetDocument<'media'>).payload;
          if (payload.role === 'header-logo') {
            setActiveHeaderLogoAssetId(asset.id);
          } else {
            setActiveWheelBadgeAssetId(asset.id);
          }
          break;
        }
      }
    },
    [wheel, clearOutcomeState],
  );

  const handleDeleteAsset = useCallback(
    async (assetId: string) => {
      const ok = await cloudDb.deleteAssetFromDb(assetId);
      if (ok) {
        if (activeHeaderLogoAssetId === assetId) setActiveHeaderLogoAssetId(null);
        if (activeWheelBadgeAssetId === assetId) setActiveWheelBadgeAssetId(null);
      }
      return ok;
    },
    [cloudDb, activeHeaderLogoAssetId, activeWheelBadgeAssetId],
  );

  const handleArchivePaperPairingsToDb = useCallback(
    async (title: string, pairings: RevealedPairing[]) => {
      const turnOrder: WheelEntry[] = pairings.map((p) => ({
        id: p.drawerId,
        label: p.drawerName,
      }));
      const now = Date.now();
      const archived: DrawSessionState = {
        turnOrder,
        remainingPoolIds: [],
        currentTurnIndex: pairings.length,
        pairings: pairings.map((p, idx) => ({
          turnNumber: idx + 1,
          drawer: { id: p.drawerId, label: p.drawerName },
          drawn: { id: p.targetId, label: p.targetName },
          color: getSliceColor(
            { id: p.targetId, label: p.targetName },
            idx,
            wheel.config.paletteId,
            activeCustomPaletteColors,
          ),
          proof: {
            rawUint32: 0,
            rawHex: '0xCSPRNG00',
            normalizedU: 0,
            targetIndex: idx,
            entryCount: pairings.length,
            targetDeltaDeg: 0,
            finalAngleDeg: 0,
            intraSliceOffset: 0.5,
            timestamp: now,
            method: 'crypto.getRandomValues',
          },
          timestamp: now,
        })),
      };
      await cloudDb.saveAssetToDb({
        kind: 'draw-session',
        name: t.sw.foldedPaperArchiveName(title),
        payload: archived,
      });
    },
    [cloudDb, wheel.config.paletteId, activeCustomPaletteColors, t.sw],
  );

  useEffect(() => {
    if (mode === 'paper-draw') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (winnerModalOpen) return;
      e.preventDefault();
      triggerSpin();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mode, triggerSpin, winnerModalOpen]);

  const canSpin =
    !isSpinning &&
    (mode === 'free'
      ? activeWheelEntries.length >= 2
      : activeWheelEntries.length >= 1 && !drawComplete);

  return (
    <div className="spinwheel-scope flex min-h-screen flex-col">
      <div className="sr-only" aria-live="polite">
        {latestWinner && !isSpinning
          ? lastTurnSummary
            ? t.sw.srDrawerDrew(lastTurnSummary.drawerName, latestWinner.label)
            : t.sw.srWinnerSelected(latestWinner.label)
          : ''}
      </div>

      <SpinWheelHeader
        config={wheel.config}
        theme={theme}
        isSpinning={isSpinning}
        loadedFromShare={wheel.loadedFromShare}
        dbProvider={cloudDb.provider}
        dbSyncStatus={cloudDb.syncStatus}
        headerLogoUrl={headerLogoUrl}
        onBackToHub={onBackToHub}
        onChangeTheme={onChangeTheme}
        onOpenRecords={onOpenRecords}
        onTitleChange={wheel.setTitle}
        onSelectPreset={handleSelectPreset}
        onInspectFairness={() => {
          if (mode === 'paper-draw') handleModeChange('free');
          setActiveTab('telemetry');
        }}
        onOpenDbAssets={() => {
          if (mode === 'paper-draw') handleModeChange('free');
          setActiveTab('db');
        }}
      />

      {mode === 'paper-draw' ? (
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="glass-panel rounded-3xl p-4 sm:p-6 lg:p-8">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--glass-border)] pb-4">
              <div
                role="group"
                aria-label={t.sw.spinModeAria}
                className="glass-subtle inline-flex flex-wrap rounded-xl p-1"
              >
                <button
                  type="button"
                  onClick={() => handleModeChange('free')}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{t.sw.modeFree}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleModeChange('turn-draw')}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <Users className="h-3.5 w-3.5" />
                  <span>{t.sw.modeTurnDraw}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleModeChange('paper-draw')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-rose-500 via-indigo-500 to-cyan-500 px-3 py-1.5 text-xs font-semibold text-white shadow-sm cursor-pointer"
                >
                  <ScrollText className="h-3.5 w-3.5" />
                  <span>{t.sw.modePaperDraw}</span>
                </button>
              </div>
            </div>

            <PaperDrawMode
              wheelEntries={wheel.config.entries}
              wheelTitle={wheel.config.title}
              onArchivePairingsToDb={handleArchivePaperPairingsToDb}
            />
          </div>
        </main>
      ) : (
        <main className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 items-start gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12 lg:gap-8 lg:px-8 lg:py-8">
          <section className="flex flex-col items-center lg:col-span-7">
            <div className="glass-panel relative flex w-full flex-col items-center rounded-3xl px-4 py-6 sm:px-8 sm:py-7">
              <div className="mb-4 flex w-full flex-wrap items-center justify-between gap-2.5">
                <div
                  role="group"
                  aria-label={t.sw.spinModeAria}
                  className="glass-subtle inline-flex flex-wrap rounded-xl p-1"
                >
                  <button
                    type="button"
                    disabled={isSpinning}
                    onClick={() => handleModeChange('free')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      mode === 'free'
                        ? 'bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-sm'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{t.sw.modeFree}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSpinning}
                    onClick={() => handleModeChange('turn-draw')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      mode === 'turn-draw'
                        ? 'bg-gradient-to-r from-indigo-500 to-cyan-500 text-white shadow-sm'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Users className="h-3.5 w-3.5" />
                    <span>{t.sw.modeTurnDraw}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSpinning}
                    onClick={() => handleModeChange('paper-draw')}
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <ScrollText className="h-3.5 w-3.5" />
                    <span>{t.sw.modePaperDraw}</span>
                  </button>
                </div>

                <span className="hidden text-[11px] text-[var(--text-muted)] sm:inline">
                  {t.sw.pressSpacePrefix}{' '}
                  <kbd className="glass-subtle rounded px-1.5 py-0.5 font-mono text-[10px]">
                    Space
                  </kbd>{' '}
                  {t.sw.pressSpaceSuffix}
                </span>
              </div>

              {mode === 'turn-draw' ? (
                <div className="mb-4 w-full">
                  {drawComplete ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/40 bg-emerald-500/12 px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                        <div>
                          <div className="font-display text-sm font-bold text-[var(--text-primary)]">
                            {t.sw.allDrawnTitle(drawSession.turnOrder.length)}
                          </div>
                          <div className="text-xs text-[var(--text-secondary)]">
                            {t.sw.allDrawnSubtitle}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => resetDrawSession(false)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-400 cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>{t.sw.newDrawBtn}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="glass-subtle flex flex-col gap-2 rounded-2xl border-cyan-400/30 px-4 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="tabular-metrics rounded-lg bg-cyan-500/20 px-2 py-0.5 text-[11px] font-bold text-cyan-400">
                            {t.sw.turnBadge(
                              drawSession.currentTurnIndex + 1,
                              drawSession.turnOrder.length,
                            )}
                          </span>
                          <span className="font-display text-sm font-bold text-[var(--text-primary)] sm:text-base">
                            {t.sw.whoseTurn(currentDrawer?.label ?? '')}
                          </span>
                        </div>

                        <span className="tabular-metrics text-xs text-[var(--text-secondary)]">
                          {t.sw.eligiblePoolStatus(
                            activeWheelEntries.length,
                            drawSession.remainingPoolIds.length,
                          )}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        {eligibleResult.excludedSelf && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2.5 py-0.5 text-amber-500 ring-1 ring-amber-400/30">
                            {t.sw.selfExcluded(eligibleResult.excludedSelf.label)}
                          </span>
                        )}
                        {eligibleResult.deadlockGuarded && eligibleResult.eligible[0] && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-cyan-400 ring-1 ring-cyan-400/35">
                            <Lock className="h-3 w-3 shrink-0" />
                            <span>
                              {t.sw.deadlockReason(eligibleResult.eligible[0].label)}
                            </span>
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="mb-4 flex w-full flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="glass-subtle inline-flex items-center gap-2 rounded-full px-3 py-1">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        isSpinning ? 'animate-pulse bg-cyan-400' : 'bg-emerald-400'
                      }`}
                    />
                    <span className="tabular-metrics text-[var(--text-secondary)]">
                      {isSpinning
                        ? t.sw.spinningStatus(
                            telemetry.rpm.toFixed(0),
                            telemetry.remainingSec.toFixed(1),
                          )
                        : t.sw.idleOddsStatus(
                            activeWheelEntries.length,
                            (100 / Math.max(1, activeWheelEntries.length)).toFixed(1),
                          )}
                    </span>
                  </div>
                </div>
              )}

              <SpinWheelCanvas
                ref={wheelRef}
                entries={activeWheelEntries}
                paletteId={wheel.config.paletteId}
                customPaletteColors={activeCustomPaletteColors}
                centerBadgeUrl={wheelBadgeUrl}
                physics={wheel.config.physics}
                theme={spinTheme}
                isSpinning={isSpinning}
                allowSingleSlice={mode === 'turn-draw'}
                winnerAccentColor={latestWinner?.color ?? null}
                onSpinStart={handleSpinStart}
                onSpinComplete={handleSpinComplete}
                onTelemetryUpdate={setTelemetry}
              />

              <div className="mt-6 flex w-full flex-col items-center gap-3 sm:flex-row sm:justify-between">
                {mode === 'turn-draw' && drawComplete ? (
                  <button
                    type="button"
                    onClick={() => resetDrawSession(false)}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-emerald-500/25 transition hover:brightness-110 sm:w-auto cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>{t.sw.startNewDrawBtn}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={triggerSpin}
                    disabled={!canSpin}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-500 via-violet-500 to-cyan-500 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto cursor-pointer"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>
                      {isSpinning
                        ? t.sw.spinningBtn
                        : mode === 'turn-draw' && currentDrawer
                          ? t.sw.spinForBtn(currentDrawer.label)
                          : t.sw.spinWheelBtn}
                    </span>
                  </button>
                )}

                {latestWinner ? (
                  <button
                    type="button"
                    onClick={() => setWinnerModalOpen(true)}
                    className="glass-subtle inline-flex max-w-full items-center gap-2 rounded-2xl px-4 py-2.5 text-xs transition hover:border-[var(--glass-border-strong)] cursor-pointer"
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: latestWinner.color }}
                    />
                    <span className="text-[var(--text-muted)]">
                      {lastTurnSummary
                        ? t.sw.drawerDrewLabel(lastTurnSummary.drawerName)
                        : t.sw.lastWinnerLabel}
                    </span>
                    <span className="max-w-[180px] truncate font-semibold text-[var(--text-primary)]">
                      {latestWinner.label}
                    </span>
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                    <ShieldCheck className="h-4 w-4 text-emerald-400" />
                    <span>{t.sw.poweredByCsprng}</span>
                  </div>
                )}
              </div>
            </div>
          </section>

          <aside className="glass-panel rounded-3xl p-4 sm:p-5 lg:col-span-5">
            <div
              role="tablist"
              aria-label={t.sw.dockAria}
              className={`glass-subtle mb-5 grid gap-1 rounded-2xl p-1 ${
                mode === 'turn-draw' ? 'grid-cols-4' : 'grid-cols-3'
              }`}
            >
              {mode === 'turn-draw' && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'draw'}
                  onClick={() => setActiveTab('draw')}
                  className={`inline-flex items-center justify-center gap-1 rounded-xl px-2 py-2 text-[11px] font-semibold transition cursor-pointer ${
                    activeTab === 'draw'
                      ? 'bg-gradient-to-r from-indigo-500 to-cyan-500 text-white shadow-md shadow-indigo-500/25'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Users className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{t.sw.tabDraw}</span>
                </button>
              )}

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'entries'}
                onClick={() => setActiveTab('entries')}
                className={`inline-flex items-center justify-center gap-1 rounded-xl px-2 py-2 text-[11px] font-semibold transition cursor-pointer ${
                  activeTab === 'entries'
                    ? 'bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-md shadow-indigo-500/25'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <ListChecks className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  {mode === 'turn-draw' ? t.sw.tabPool : t.sw.tabEntries}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'db'}
                onClick={() => setActiveTab('db')}
                className={`inline-flex items-center justify-center gap-1 rounded-xl px-2 py-2 text-[11px] font-semibold transition cursor-pointer ${
                  activeTab === 'db'
                    ? 'bg-gradient-to-r from-emerald-500 to-cyan-500 text-white shadow-md shadow-emerald-500/25'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Database className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{t.sw.tabDbAssets}</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'telemetry'}
                onClick={() => setActiveTab('telemetry')}
                className={`inline-flex items-center justify-center gap-1 rounded-xl px-2 py-2 text-[11px] font-semibold transition cursor-pointer ${
                  activeTab === 'telemetry'
                    ? 'bg-gradient-to-r from-indigo-500 to-cyan-500 text-white shadow-md shadow-indigo-500/25'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Activity className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{t.sw.tabTelemetry}</span>
              </button>
            </div>

            {activeTab === 'draw' && mode === 'turn-draw' ? (
              <DrawPoolPanel
                session={drawSession}
                eligibleResult={eligibleResult}
                paletteId={wheel.config.paletteId}
                colorById={colorById}
                isSpinning={isSpinning}
                onShuffleTurnOrder={() => resetDrawSession(true)}
                onResetSession={() => resetDrawSession(false)}
                onGoToEntries={() => setActiveTab('entries')}
              />
            ) : activeTab === 'db' ? (
              <DbAssetsPanel
                workspaceId={cloudDb.workspaceId}
                provider={cloudDb.provider}
                syncStatus={cloudDb.syncStatus}
                lastSyncedAt={cloudDb.lastSyncedAt}
                dbError={cloudDb.dbError}
                assets={cloudDb.assets}
                config={wheel.config}
                drawSession={drawSession}
                history={history}
                activeHeaderLogoAssetId={activeHeaderLogoAssetId}
                activeWheelBadgeAssetId={activeWheelBadgeAssetId}
                activeCustomPaletteColors={activeCustomPaletteColors}
                isSpinning={isSpinning}
                onSwitchWorkspace={cloudDb.switchWorkspace}
                onSyncNow={() => cloudDb.syncWorkspaceNow(buildWorkspacePayload())}
                onSaveWheelAsset={handleSaveWheelAsset}
                onSaveDrawSessionAsset={handleSaveDrawSessionAsset}
                onSavePaletteAsset={handleSavePaletteAsset}
                onSaveHistoryAsset={handleSaveHistoryAsset}
                onSaveMediaAsset={handleSaveMediaAsset}
                onLoadAsset={handleLoadAsset}
                onDeleteAsset={handleDeleteAsset}
                onClearMediaRole={(role) => {
                  if (role === 'header-logo') setActiveHeaderLogoAssetId(null);
                  else setActiveWheelBadgeAssetId(null);
                }}
                onClearCustomPalette={() => setActiveCustomPaletteColors(null)}
              />
            ) : activeTab === 'entries' ? (
              <EntriesPanel
                config={wheel.config}
                savedWheels={wheel.savedWheels}
                isSpinning={isSpinning}
                editingLocked={drawInProgress}
                onUnlockByResettingDraw={() => resetDrawSession(false)}
                onAddEntry={wheel.addEntry}
                onUpdateEntry={wheel.updateEntry}
                onRemoveEntry={wheel.removeEntry}
                onBulkReplace={wheel.replaceEntriesFromBulkText}
                onShuffle={wheel.shuffleEntries}
                onSort={wheel.sortEntries}
                onPaletteChange={handlePaletteChange}
                onClearCustomColors={wheel.clearCustomColors}
                onSaveWheel={wheel.saveCurrentWheel}
                onLoadSavedWheel={handleLoadSavedWheel}
                onDeleteSavedWheel={wheel.deleteSavedWheel}
                onResetDefault={handleResetDefault}
              />
            ) : (
              <TelemetryPanel
                entries={activeWheelEntries}
                physics={wheel.config.physics}
                telemetry={telemetry}
                lastProof={lastProof}
                history={history}
                isSpinning={isSpinning}
                onUpdatePhysics={wheel.updatePhysics}
                onClearHistory={() => setHistory([])}
              />
            )}
          </aside>
        </main>
      )}

      <WinnerModal
        winner={latestWinner}
        isOpen={winnerModalOpen}
        turnContext={mode === 'turn-draw' ? lastTurnSummary : null}
        onClose={() => setWinnerModalOpen(false)}
        onSpinAgain={triggerSpin}
        onInspectProof={() => setActiveTab('telemetry')}
      />
    </div>
  );
}

export default SpinWheelPage;
