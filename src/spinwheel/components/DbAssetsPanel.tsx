import { useRef, useState } from 'react';
import {
  Check,
  Cloud,
  Database,
  Download,
  History,
  Image as ImageIcon,
  Layers,
  Palette,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type {
  AssetDocument,
  AssetKind,
  DbProvider,
  MediaAssetPayload,
} from '../../../shared/spinwheel/assets';
import type {
  DrawSessionState,
  SpinHistoryItem,
  WheelConfig,
} from '../../../shared/spinwheel/wheel';
import { compressImageToMediaPayload } from '../lib/dbClient';
import { getSliceColor } from '../lib/palettes';
import { useI18n } from '../../lib/i18n.tsx';

interface DbAssetsPanelProps {
  workspaceId: string;
  provider: DbProvider;
  syncStatus: 'idle' | 'syncing' | 'saved' | 'offline';
  lastSyncedAt: number | null;
  dbError: string | null;
  assets: AssetDocument[];
  config: WheelConfig;
  drawSession: DrawSessionState;
  history: SpinHistoryItem[];
  activeHeaderLogoAssetId: string | null;
  activeWheelBadgeAssetId: string | null;
  activeCustomPaletteColors: string[] | null;
  isSpinning: boolean;
  onSwitchWorkspace: (nextId: string) => void;
  onSyncNow: () => Promise<boolean>;
  onSaveWheelAsset: (name: string) => Promise<void>;
  onSaveDrawSessionAsset: (name: string) => Promise<void>;
  onSavePaletteAsset: (name: string, colors: string[]) => Promise<void>;
  onSaveHistoryAsset: (name: string) => Promise<void>;
  onSaveMediaAsset: (name: string, payload: MediaAssetPayload) => Promise<void>;
  onLoadAsset: (asset: AssetDocument) => void;
  onDeleteAsset: (assetId: string) => Promise<boolean>;
  onClearMediaRole: (role: MediaAssetPayload['role']) => void;
  onClearCustomPalette: () => void;
}

type FilterKind = 'all' | AssetKind;

const KIND_META: Record<
  AssetKind,
  { label: string; badgeClass: string }
> = {
  wheel: {
    label: 'Wheel',
    badgeClass: 'bg-indigo-500/15 text-indigo-300 ring-indigo-400/30',
  },
  'draw-session': {
    label: 'Draw Session',
    badgeClass: 'bg-cyan-500/15 text-cyan-300 ring-cyan-400/30',
  },
  palette: {
    label: 'Palette',
    badgeClass: 'bg-violet-500/15 text-violet-300 ring-violet-400/30',
  },
  media: {
    label: 'Media',
    badgeClass: 'bg-rose-500/15 text-rose-300 ring-rose-400/30',
  },
  history: {
    label: 'History',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 ring-emerald-400/30',
  },
};

export function DbAssetsPanel({
  workspaceId,
  provider,
  syncStatus,
  lastSyncedAt,
  dbError,
  assets,
  config,
  drawSession,
  history,
  activeHeaderLogoAssetId,
  activeWheelBadgeAssetId,
  activeCustomPaletteColors,
  isSpinning,
  onSwitchWorkspace,
  onSyncNow,
  onSaveWheelAsset,
  onSaveDrawSessionAsset,
  onSavePaletteAsset,
  onSaveHistoryAsset,
  onSaveMediaAsset,
  onLoadAsset,
  onDeleteAsset,
  onClearMediaRole,
  onClearCustomPalette,
}: DbAssetsPanelProps) {
  const { t } = useI18n();
  const [roomInput, setRoomInput] = useState(workspaceId);
  const [filter, setFilter] = useState<FilterKind>('all');
  const [assetName, setAssetName] = useState('');
  const [mediaRole, setMediaRole] =
    useState<MediaAssetPayload['role']>('header-logo');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function showToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2200);
  }

  async function handleSaveWheel() {
    const label = assetName.trim() || `${config.title || t.sw.defaultWheelAssetName} (${config.entries.length})`;
    await onSaveWheelAsset(label);
    setAssetName('');
    showToast(t.sw.toastSavedWheel(label));
  }

  async function handleSaveDraw() {
    const label =
      assetName.trim() ||
      `Draw ${drawSession.pairings.length}/${drawSession.turnOrder.length} (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`;
    await onSaveDrawSessionAsset(label);
    setAssetName('');
    showToast(t.sw.toastSavedDraw(label));
  }

  async function handleSavePalette() {
    const colors = config.entries.map((entry, idx) =>
      getSliceColor(entry, idx, config.paletteId, activeCustomPaletteColors)
    );
    const unique = Array.from(new Set(colors)).slice(0, 12);
    const label = assetName.trim() || `${config.title || t.sw.defaultPaletteAssetName}`;
    await onSavePaletteAsset(label, unique);
    setAssetName('');
    showToast(t.sw.toastSavedPalette(label));
  }

  async function handleSaveHistory() {
    if (history.length === 0) return;
    const label =
      assetName.trim() || t.sw.defaultHistoryAssetName(history.length);
    await onSaveHistoryAsset(label);
    setAssetName('');
    showToast(t.sw.toastSavedHistory(label));
  }

  async function handleMediaUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadError(null);
    try {
      const payload = await compressImageToMediaPayload(file, mediaRole);
      const baseName = file.name.replace(/\.[^.]+$/, '').slice(0, 40);
      const label =
        assetName.trim() ||
        `${t.sw.mediaRoleLabels[mediaRole]}: ${baseName}`;
      await onSaveMediaAsset(label, payload);
      setAssetName('');
      showToast(t.sw.toastSavedMedia(label));
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : t.sw.uploadImageError
      );
    }
  }

  function handleRoomSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSwitchWorkspace(roomInput);
  }

  const filteredAssets =
    filter === 'all' ? assets : assets.filter((a) => a.kind === filter);

  return (
    <div className="flex flex-col gap-5">
      {/* DB Connection Status & Workspace Room */}
      <div className="glass-subtle rounded-2xl p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database
              className={`h-4 w-4 ${
                provider === 'upstash-redis'
                  ? 'text-emerald-400'
                  : provider === 'local-nosql-dev'
                    ? 'text-cyan-400'
                    : 'text-amber-400'
              }`}
            />
            <div>
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                {provider === 'upstash-redis'
                  ? t.sw.dbConnectedUpstash
                  : provider === 'local-nosql-dev'
                    ? t.sw.dbConnectedLocalNoSql
                    : t.sw.dbOfflineCache}
              </div>
              <div className="tabular-metrics text-[10px] text-[var(--text-muted)]">
                {lastSyncedAt
                  ? t.sw.lastSynced(new Date(lastSyncedAt).toLocaleTimeString())
                  : t.sw.readyToSync}
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={syncStatus === 'syncing'}
            onClick={async () => {
              const ok = await onSyncNow();
              if (ok) showToast(t.sw.toastSynced);
            }}
            className="glass-subtle inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:border-cyan-400/45 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${
                syncStatus === 'syncing' ? 'animate-spin text-cyan-400' : ''
              }`}
            />
            <span>{t.sw.syncBtn}</span>
          </button>
        </div>

        {/* Workspace Room Selector */}
        <form onSubmit={handleRoomSubmit} className="mt-3 flex items-center gap-2">
          <div className="flex flex-1 items-center gap-1.5 rounded-xl bg-[var(--input-bg)] px-2.5 py-1.5 ring-1 ring-[var(--glass-border)]">
            <Cloud className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
            <span className="text-[11px] text-[var(--text-muted)]">{t.sw.roomLabel}</span>
            <input
              type="text"
              value={roomInput}
              onChange={(e) => setRoomInput(e.target.value)}
              maxLength={40}
              aria-label={t.sw.roomAria}
              className="tabular-metrics min-w-0 flex-1 bg-transparent text-xs text-[var(--text-primary)] focus:outline-none"
              placeholder="default"
            />
          </div>
          <button
            type="submit"
            disabled={isSpinning}
            className="glass-subtle rounded-xl px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-indigo-400/45 disabled:opacity-45"
          >
            {t.sw.switchBtn}
          </button>
        </form>

        {dbError && (
          <p className="mt-2 rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-300">
            {dbError}
          </p>
        )}
      </div>

      {/* Save All Assets Action Deck */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
            {t.sw.saveAssetsTitle}
          </span>
          {toast && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400">
              <Check className="h-3 w-3" />
              <span>{toast}</span>
            </span>
          )}
        </div>

        <input
          type="text"
          value={assetName}
          onChange={(e) => setAssetName(e.target.value)}
          maxLength={80}
          placeholder={t.sw.assetNamePlaceholder}
          className="glass-input mb-2.5 w-full rounded-xl px-3 py-2 text-xs placeholder:text-[var(--text-muted)]"
        />

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={isSpinning}
            onClick={handleSaveWheel}
            className="glass-subtle flex items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] transition hover:border-indigo-400/50 disabled:opacity-45"
          >
            <Layers className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
            <span>{t.sw.saveWheelBtn}</span>
          </button>

          <button
            type="button"
            disabled={isSpinning}
            onClick={handleSaveDraw}
            className="glass-subtle flex items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] transition hover:border-cyan-400/50 disabled:opacity-45"
          >
            <Users className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
            <span>{t.sw.saveDrawPoolBtn}</span>
          </button>

          <button
            type="button"
            disabled={isSpinning}
            onClick={handleSavePalette}
            className="glass-subtle flex items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] transition hover:border-violet-400/50 disabled:opacity-45"
          >
            <Palette className="h-3.5 w-3.5 shrink-0 text-violet-400" />
            <span>{t.sw.savePaletteBtn}</span>
          </button>

          <button
            type="button"
            disabled={isSpinning || history.length === 0}
            onClick={handleSaveHistory}
            className="glass-subtle flex items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] transition hover:border-emerald-400/50 disabled:opacity-45"
          >
            <History className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>{t.sw.saveHistoryBtn(history.length)}</span>
          </button>
        </div>

        {/* Media Asset Upload (Header Logo / Center Wheel Badge) */}
        <div className="glass-subtle mt-2.5 rounded-xl p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
              <ImageIcon className="h-3.5 w-3.5 text-rose-400" />
              <span>{t.sw.brandImageTitle}</span>
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-[var(--input-bg)] p-0.5 text-[10px]">
              <button
                type="button"
                onClick={() => setMediaRole('header-logo')}
                className={`rounded-md px-2 py-1 font-medium transition ${
                  mediaRole === 'header-logo'
                    ? 'bg-indigo-500 text-white'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {t.sw.headerLogoBtn}
              </button>
              <button
                type="button"
                onClick={() => setMediaRole('wheel-badge')}
                className={`rounded-md px-2 py-1 font-medium transition ${
                  mediaRole === 'wheel-badge'
                    ? 'bg-indigo-500 text-white'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {t.sw.hubBadgeBtn}
              </button>
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleMediaUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={isSpinning}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-rose-500 to-indigo-500 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:brightness-110 disabled:opacity-45"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{t.sw.uploadSaveBtn}</span>
            </button>

            {activeHeaderLogoAssetId && (
              <button
                type="button"
                onClick={() => onClearMediaRole('header-logo')}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[var(--text-muted)] hover:text-rose-400"
              >
                <X className="h-3 w-3" />
                <span>{t.sw.resetLogoBtn}</span>
              </button>
            )}

            {activeWheelBadgeAssetId && (
              <button
                type="button"
                onClick={() => onClearMediaRole('wheel-badge')}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[var(--text-muted)] hover:text-rose-400"
              >
                <X className="h-3 w-3" />
                <span>{t.sw.resetBadgeBtn}</span>
              </button>
            )}

            {activeCustomPaletteColors && (
              <button
                type="button"
                onClick={onClearCustomPalette}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[var(--text-muted)] hover:text-violet-400"
              >
                <X className="h-3 w-3" />
                <span>{t.sw.resetPaletteBtn}</span>
              </button>
            )}
          </div>

          {uploadError && (
            <p className="mt-1.5 text-[11px] text-rose-400">{uploadError}</p>
          )}
        </div>
      </div>

      {/* Saved DB Assets Vault */}
      <div className="border-t border-[var(--glass-border)] pt-4">
        <div className="mb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
            <Save className="h-3.5 w-3.5 text-cyan-400" />
            <span>{t.sw.savedInDbTitle(assets.length)}</span>
          </div>
        </div>

        {/* Filter Chips */}
        <div className="mb-3 flex flex-wrap gap-1">
          {(
            [
              ['all', t.sw.filterAll],
              ['wheel', t.sw.filterWheels],
              ['draw-session', t.sw.filterDraws],
              ['media', t.sw.filterMedia],
              ['palette', t.sw.filterPalettes],
              ['history', t.sw.filterHistory],
            ] as Array<[FilterKind, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                filter === key
                  ? 'bg-indigo-500 text-white'
                  : 'glass-subtle text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {filteredAssets.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--glass-border)] px-3 py-4 text-center text-xs text-[var(--text-muted)]">
            {t.sw.emptyAssetsCategory}
          </p>
        ) : (
          <div className="custom-scrollbar max-h-60 space-y-2 overflow-y-auto pr-1">
            {filteredAssets.map((asset) => {
              const meta = KIND_META[asset.kind];
              const isAppliedMedia =
                asset.kind === 'media' &&
                (asset.id === activeHeaderLogoAssetId ||
                  asset.id === activeWheelBadgeAssetId);

              return (
                <div
                  key={asset.id}
                  className="glass-subtle flex items-center justify-between gap-2.5 rounded-xl px-3 py-2"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    {asset.kind === 'media' ? (
                      <img
                        src={(asset as AssetDocument<'media'>).payload.dataUrl}
                        alt={asset.name}
                        className="h-9 w-9 shrink-0 rounded-lg object-cover ring-1 ring-white/20"
                      />
                    ) : asset.kind === 'palette' ? (
                      <div className="grid h-9 w-9 shrink-0 grid-cols-2 gap-0.5 overflow-hidden rounded-lg p-0.5 ring-1 ring-white/15">
                        {(asset as AssetDocument<'palette'>).payload.colors
                          .slice(0, 4)
                          .map((hex, i) => (
                            <span
                              key={`${hex}-${i}`}
                              className="rounded-xs"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                      </div>
                    ) : null}

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                          {asset.name}
                        </span>
                        <span
                          className={`shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-semibold uppercase ring-1 ${meta.badgeClass}`}
                        >
                          {t.sw.kindLabels[asset.kind] ?? meta.label}
                        </span>
                      </div>
                      <div className="tabular-metrics mt-0.5 text-[10px] text-[var(--text-muted)]">
                        {asset.kind === 'wheel' &&
                          t.sw.assetMetaSlices(
                            (asset as AssetDocument<'wheel'>).payload.entries.length,
                          )}
                        {asset.kind === 'draw-session' &&
                          t.sw.assetMetaDraws(
                            (asset as AssetDocument<'draw-session'>).payload.pairings.length,
                            (asset as AssetDocument<'draw-session'>).payload.turnOrder.length,
                          )}
                        {asset.kind === 'palette' &&
                          t.sw.assetMetaColors(
                            (asset as AssetDocument<'palette'>).payload.colors.length,
                          )}
                        {asset.kind === 'media' &&
                          `${t.sw.mediaRoleLabels[(asset as AssetDocument<'media'>).payload.role]} · ${Math.round(
                            (asset as AssetDocument<'media'>).payload.sizeBytes / 1024
                          )} KB`}
                        {asset.kind === 'history' &&
                          t.sw.assetMetaSpins(
                            (asset as AssetDocument<'history'>).payload.items.length,
                          )}
                        {' · '}
                        {new Date(asset.updatedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={isSpinning}
                      onClick={() => {
                        onLoadAsset(asset);
                        showToast(t.sw.toastLoadedAsset(asset.name));
                      }}
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition disabled:opacity-45 ${
                        isAppliedMedia
                          ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/35'
                          : 'bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25'
                      }`}
                    >
                      <Download className="h-3 w-3" />
                      <span>{isAppliedMedia ? t.sw.activeBtn : t.sw.loadBtn}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isSpinning}
                      onClick={() => void onDeleteAsset(asset.id)}
                      aria-label={t.sw.deleteAssetAria(asset.name)}
                      className="rounded-lg p-1 text-[var(--text-muted)] transition hover:bg-rose-500/15 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
