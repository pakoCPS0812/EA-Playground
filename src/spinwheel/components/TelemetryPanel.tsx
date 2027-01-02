import {
  Activity,
  Gauge,
  History,
  ShieldCheck,
  Sliders,
  Trash2,
} from 'lucide-react';
import type {
  PhysicsConfig,
  SpinHistoryItem,
  SpinProof,
  TelemetrySnapshot,
  WheelEntry,
} from '../../../shared/spinwheel/wheel';
import { FRICTION_CURVE_LIST } from '../lib/physics';
import { useI18n } from '../../lib/i18n.tsx';

interface TelemetryPanelProps {
  entries: WheelEntry[];
  physics: PhysicsConfig;
  telemetry: TelemetrySnapshot;
  lastProof: SpinProof | null;
  history: SpinHistoryItem[];
  isSpinning: boolean;
  onUpdatePhysics: (patch: Partial<PhysicsConfig>) => void;
  onClearHistory: () => void;
}

export function TelemetryPanel({
  entries,
  physics,
  telemetry,
  lastProof,
  history,
  isSpinning,
  onUpdatePhysics,
  onClearHistory,
}: TelemetryPanelProps) {
  const { t } = useI18n();
  const entryCount = Math.max(1, entries.length);
  const probabilityPct = (100 / entryCount).toFixed(2);
  const sliceArcDeg = (360 / entryCount).toFixed(1);
  const activeEntry =
    telemetry.activeSliceIndex >= 0 ? entries[telemetry.activeSliceIndex] : null;

  // Normalize speed bar to ~300 RPM peak display scale
  const velocityBarPct = Math.min(100, (telemetry.rpm / 260) * 100);

  return (
    <div className="flex flex-col gap-5">
      {/* Live Kinematics Telemetry */}
      <div>
        <div className="mb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
            <Activity className="h-3.5 w-3.5 text-cyan-400" />
            <span>{t.sw.liveTelemetryTitle}</span>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
              telemetry.isSpinning
                ? 'bg-cyan-500/15 text-cyan-400 ring-1 ring-cyan-500/35'
                : 'bg-slate-500/15 text-[var(--text-muted)]'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                telemetry.isSpinning ? 'animate-pulse bg-cyan-400' : 'bg-slate-400'
              }`}
            />
            {telemetry.isSpinning ? t.sw.statusSampling : t.sw.statusIdle}
          </span>
        </div>

        {/* Primary Velocity Card */}
        <div className="glass-subtle rounded-2xl p-3.5">
          <div className="flex items-end justify-between gap-3">
            <div>
              <div className="text-[11px] font-medium text-[var(--text-secondary)]">
                {t.sw.angularVelocityLabel}
              </div>
              <div className="tabular-metrics mt-0.5 flex items-baseline gap-1.5">
                <span className="text-2xl font-bold text-[var(--text-primary)]">
                  {telemetry.angularVelocityDegPerSec.toFixed(1)}
                </span>
                <span className="text-xs text-[var(--text-muted)]">{t.sw.degPerSec}</span>
              </div>
            </div>

            <div className="text-right">
              <div className="text-[11px] font-medium text-[var(--text-secondary)]">
                {t.sw.rotationalSpeedLabel}
              </div>
              <div className="tabular-metrics mt-0.5 text-lg font-semibold text-cyan-400">
                {telemetry.rpm.toFixed(1)} <span className="text-xs">RPM</span>
              </div>
            </div>
          </div>

          {/* Velocity Gauge Bar */}
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-900/40">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-cyan-400 to-emerald-400 transition-[width] duration-75"
              style={{ width: `${velocityBarPct}%` }}
            />
          </div>

          {/* Active Pointer Slice */}
          <div className="mt-2.5 flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
            <span className="truncate">
              {t.sw.underPointerLabel}{' '}
              <strong className="text-[var(--text-primary)]">
                {activeEntry?.label ?? '—'}
              </strong>
            </span>
            <span className="tabular-metrics shrink-0 text-[var(--text-muted)]">
              {telemetry.currentAngleDeg.toFixed(1)}°
            </span>
          </div>
        </div>

        {/* Secondary Telemetry Grid */}
        <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="glass-subtle rounded-xl p-2.5">
            <div className="text-[10px] font-medium text-[var(--text-muted)] uppercase">
              {t.sw.metricRemaining}
            </div>
            <div className="tabular-metrics mt-0.5 text-sm font-semibold text-[var(--text-primary)]">
              {telemetry.remainingSec.toFixed(2)}s
            </div>
          </div>

          <div className="glass-subtle rounded-xl p-2.5">
            <div className="text-[10px] font-medium text-[var(--text-muted)] uppercase">
              {t.sw.metricPegHits}
            </div>
            <div className="tabular-metrics mt-0.5 text-sm font-semibold text-[var(--text-primary)]">
              {telemetry.pegCrossings}
            </div>
          </div>

          <div className="glass-subtle rounded-xl p-2.5">
            <div className="text-[10px] font-medium text-[var(--text-muted)] uppercase">
              {t.sw.metricSliceOdds}
            </div>
            <div className="tabular-metrics mt-0.5 text-sm font-semibold text-emerald-400">
              {probabilityPct}%
            </div>
          </div>

          <div className="glass-subtle rounded-xl p-2.5">
            <div className="text-[10px] font-medium text-[var(--text-muted)] uppercase">
              {t.sw.metricArcWidth}
            </div>
            <div className="tabular-metrics mt-0.5 text-sm font-semibold text-[var(--text-primary)]">
              {sliceArcDeg}°
            </div>
          </div>
        </div>
      </div>

      {/* Physics Tuning Controls */}
      <div className="border-t border-[var(--glass-border)] pt-4">
        <div className="mb-3 flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
          <Sliders className="h-3.5 w-3.5 text-indigo-400" />
          <span>{t.sw.physicsControlsTitle}</span>
        </div>

        <div className="space-y-3.5">
          {/* Duration Slider */}
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <label htmlFor="duration-slider" className="text-[var(--text-secondary)]">
                {t.sw.spinDurationLabel}
              </label>
              <span className="tabular-metrics font-semibold text-[var(--text-primary)]">
                {physics.durationSec.toFixed(1)}s
              </span>
            </div>
            <input
              id="duration-slider"
              type="range"
              min={2}
              max={10}
              step={0.5}
              disabled={isSpinning}
              value={physics.durationSec}
              onChange={(e) =>
                onUpdatePhysics({ durationSec: parseFloat(e.target.value) })
              }
              className="telemetry-slider disabled:opacity-50"
            />
          </div>

          {/* Launch Revolutions Slider */}
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <label htmlFor="revolutions-slider" className="text-[var(--text-secondary)]">
                {t.sw.launchRevolutionsLabel}
              </label>
              <span className="tabular-metrics font-semibold text-[var(--text-primary)]">
                {t.sw.turnsCount(physics.launchSpins)}
              </span>
            </div>
            <input
              id="revolutions-slider"
              type="range"
              min={3}
              max={12}
              step={1}
              disabled={isSpinning}
              value={physics.launchSpins}
              onChange={(e) =>
                onUpdatePhysics({ launchSpins: parseInt(e.target.value, 10) })
              }
              className="telemetry-slider disabled:opacity-50"
            />
          </div>

          {/* Friction Curve Selector */}
          <div>
            <div className="mb-1.5 flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
              <Gauge className="h-3.5 w-3.5" />
              <span>{t.sw.frictionCurveLabel}</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {FRICTION_CURVE_LIST.map((curve) => {
                const selected = physics.friction === curve.id;
                return (
                  <button
                    key={curve.id}
                    type="button"
                    disabled={isSpinning}
                    onClick={() => onUpdatePhysics({ friction: curve.id })}
                    className={`rounded-xl px-2 py-2 text-center transition disabled:opacity-50 ${
                      selected
                        ? 'border border-indigo-400/60 bg-indigo-500/18 text-[var(--text-primary)]'
                        : 'glass-subtle text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <div className="text-[11px] font-semibold">
                      {t.sw.frictionNames[curve.id] ?? curve.label}
                    </div>
                    <div className="tabular-metrics text-[10px] text-[var(--text-muted)]">
                      k = {curve.exponent}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Cryptographic Fairness Proof Card */}
      <div className="border-t border-[var(--glass-border)] pt-4">
        <div className="mb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-emerald-400 uppercase">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{t.sw.fairnessProofTitle}</span>
          </div>
          <span className="tabular-metrics text-[10px] text-[var(--text-muted)]">
            {t.sw.zeroModuloBias}
          </span>
        </div>

        <div className="glass-subtle rounded-2xl p-3">
          {!lastProof ? (
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              {t.sw.fairnessEmptyPrefix}{' '}
              <code className="tabular-metrics rounded bg-indigo-500/15 px-1.5 py-0.5 text-[11px] text-indigo-300">
                crypto.getRandomValues
              </code>{' '}
              {t.sw.fairnessEmptySuffix}
            </p>
          ) : (
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
              <div>
                <dt className="text-[10px] text-[var(--text-muted)] uppercase">
                  {t.sw.proofEntropy}
                </dt>
                <dd className="tabular-metrics font-semibold text-cyan-400">
                  {lastProof.rawHex}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] text-[var(--text-muted)] uppercase">
                  {t.sw.proofNormalizedU}
                </dt>
                <dd className="tabular-metrics font-semibold text-[var(--text-primary)]">
                  {lastProof.normalizedU.toFixed(8)}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] text-[var(--text-muted)] uppercase">
                  {t.sw.proofSliceMapping}
                </dt>
                <dd className="tabular-metrics text-[var(--text-primary)]">
                  {t.sw.proofSliceMappingVal(lastProof.targetIndex + 1, lastProof.entryCount)}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] text-[var(--text-muted)] uppercase">
                  {t.sw.proofDeltaRotation}
                </dt>
                <dd className="tabular-metrics text-[var(--text-primary)]">
                  +{lastProof.targetDeltaDeg.toFixed(1)}°
                </dd>
              </div>
            </dl>
          )}
        </div>
      </div>

      {/* Compact Recent Spins Strip */}
      <div className="border-t border-[var(--glass-border)] pt-4">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
            <History className="h-3.5 w-3.5 text-indigo-400" />
            <span>{t.sw.recentSpinsTitle(history.length)}</span>
          </div>
          {history.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] transition hover:text-rose-400"
            >
              <Trash2 className="h-3 w-3" />
              <span>{t.sw.clearBtn}</span>
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">
            {t.sw.noSpinsYet}
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {history.map((item) => (
              <span
                key={item.id}
                className="glass-subtle inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs text-[var(--text-primary)]"
                title={t.sw.spinHistoryTitle(
                  item.proof.rawHex,
                  new Date(item.timestamp).toLocaleTimeString(),
                )}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                <span className="max-w-[130px] truncate">{item.label}</span>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
