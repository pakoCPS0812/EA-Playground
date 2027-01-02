import { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { Ref } from 'react';
import type {
  PaletteId,
  PhysicsConfig,
  SpinProof,
  TelemetrySnapshot,
  ThemeMode,
  WheelEntry,
} from '../../../shared/spinwheel/wheel';
import {
  getSliceIndexAtAngle,
  normalizeAngleDeg,
  pickFairSpin,
} from '../lib/fairness';
import { getReadableTextColor, getSliceColor } from '../lib/palettes';
import {
  computeAngularVelocityDegPerSec,
  degPerSecToRpm,
  easeOut,
} from '../lib/physics';
import { useI18n } from '../../lib/i18n.tsx';

export interface SpinWheelHandle {
  spin: () => void;
}

interface SpinWheelCanvasProps {
  ref?: Ref<SpinWheelHandle>;
  entries: WheelEntry[];
  paletteId: PaletteId;
  customPaletteColors?: string[] | null;
  centerBadgeUrl?: string | null;
  physics: PhysicsConfig;
  theme: ThemeMode;
  isSpinning: boolean;
  allowSingleSlice?: boolean;
  winnerAccentColor: string | null;
  onSpinStart: (proof: SpinProof) => void;
  onSpinComplete: (winner: WheelEntry, index: number, color: string, proof: SpinProof) => void;
  onTelemetryUpdate: (snapshot: TelemetrySnapshot) => void;
}

interface ActiveSpin {
  startAngleDeg: number;
  targetDeltaDeg: number;
  finalAngleDeg: number;
  targetIndex: number;
  durationMs: number;
  startTimeMs: number;
  proof: SpinProof;
  lastPegBucket: number;
  pegCrossings: number;
}

function truncateLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 2 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

export function SpinWheelCanvas({
  ref,
  entries,
  paletteId,
  customPaletteColors = null,
  centerBadgeUrl = null,
  physics,
  theme,
  isSpinning,
  allowSingleSlice = false,
  winnerAccentColor,
  onSpinStart,
  onSpinComplete,
  onTelemetryUpdate,
}: SpinWheelCanvasProps) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [canvasSize, setCanvasSize] = useState<number>(460);
  const [liveProgress, setLiveProgress] = useState<number>(0);

  // Refs drive 60–120fps rAF rendering with zero React tree re-renders per frame
  const angleRef = useRef<number>(0);
  const pointerDeflectionRef = useRef<number>(0);
  const activeSpinRef = useRef<ActiveSpin | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const lastTelemetryEmitRef = useRef<number>(0);

  // Keep latest props available inside rAF loop
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  const paletteRef = useRef(paletteId);
  paletteRef.current = paletteId;
  const customPaletteRef = useRef(customPaletteColors);
  customPaletteRef.current = customPaletteColors;
  const physicsRef = useRef(physics);
  physicsRef.current = physics;
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const allowSingleSliceRef = useRef(allowSingleSlice);
  allowSingleSliceRef.current = allowSingleSlice;

  const drawWheel = useCallback((size: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const targetPx = Math.round(size * dpr);
    if (canvas.width !== targetPx || canvas.height !== targetPx) {
      canvas.width = targetPx;
      canvas.height = targetPx;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2;
    const outerPadding = Math.max(22, size * 0.055);
    const rimRadius = size / 2 - outerPadding;
    const wheelRadius = rimRadius - Math.max(9, size * 0.022);
    const currentEntries = entriesRef.current;
    const count = currentEntries.length;
    const isDark = themeRef.current === 'dark';

    // Outer ambient shadow under bezel
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, rimRadius, 0, Math.PI * 2);
    ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.6)' : 'rgba(15, 23, 42, 0.22)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 10;
    const bezelGrad = ctx.createLinearGradient(0, cy - rimRadius, 0, cy + rimRadius);
    if (isDark) {
      bezelGrad.addColorStop(0, '#334155');
      bezelGrad.addColorStop(0.5, '#0f172a');
      bezelGrad.addColorStop(1, '#1e293b');
    } else {
      bezelGrad.addColorStop(0, '#ffffff');
      bezelGrad.addColorStop(0.5, '#e2e8f0');
      bezelGrad.addColorStop(1, '#cbd5e1');
    }
    ctx.fillStyle = bezelGrad;
    ctx.fill();
    ctx.restore();

    // Crisp specular bezel border
    ctx.beginPath();
    ctx.arc(cx, cy, rimRadius, 0, Math.PI * 2);
    ctx.strokeStyle = isDark
      ? 'rgba(255, 255, 255, 0.16)'
      : 'rgba(15, 23, 42, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (count > 0) {
      const sliceDeg = 360 / count;
      const sliceRad = (sliceDeg * Math.PI) / 180;
      const baseAngleRad = ((angleRef.current - 90) * Math.PI) / 180;

      // Draw slices
      for (let i = 0; i < count; i += 1) {
        const entry = currentEntries[i];
        const startRad = baseAngleRad + i * sliceRad;
        const endRad = startRad + sliceRad;
        const color = getSliceColor(
          entry,
          i,
          paletteRef.current,
          customPaletteRef.current
        );

        ctx.beginPath();
        if (count === 1) {
          ctx.arc(cx, cy, wheelRadius, 0, Math.PI * 2);
        } else {
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, wheelRadius, startRad, endRad);
          ctx.closePath();
        }
        ctx.fillStyle = color;
        ctx.fill();

        // Subtle radial jewel sheen
        const sheen = ctx.createRadialGradient(
          cx,
          cy,
          wheelRadius * 0.12,
          cx,
          cy,
          wheelRadius
        );
        sheen.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
        sheen.addColorStop(0.65, 'rgba(255, 255, 255, 0.02)');
        sheen.addColorStop(1, 'rgba(0, 0, 0, 0.22)');
        ctx.fillStyle = sheen;
        ctx.fill();

        // Slice divider line (skip radial seam when only 1 slice remains)
        if (count > 1) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
          ctx.lineWidth = count > 24 ? 0.8 : 1.4;
          ctx.stroke();
        }

        // Slice label
        const midRad = count === 1 ? baseAngleRad : startRad + sliceRad / 2;
        const textColor = getReadableTextColor(color);
        const baseFont = Math.max(
          10,
          Math.min(15, Math.round((size / 31) * (count > 14 ? 0.78 : count > 10 ? 0.88 : 1)))
        );
        const fontSize = entry.label.length > 14 ? Math.max(10, baseFont - 2) : baseFont;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(midRad);
        ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", Inter, sans-serif`;
        ctx.fillStyle = textColor;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';

        if (textColor === '#FFFFFF') {
          ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
          ctx.shadowBlur = 4;
        }

        const innerMargin = wheelRadius * 0.25;
        const outerMargin = wheelRadius * 0.9;
        const maxLabelWidth = Math.max(44, outerMargin - innerMargin);
        const displayLabel = truncateLabel(ctx, entry.label, maxLabelWidth);
        ctx.fillText(displayLabel, outerMargin, 0);
        ctx.restore();
      }

      // Inner dark ring around hub for contrast
      ctx.beginPath();
      ctx.arc(cx, cy, wheelRadius * 0.22, 0, Math.PI * 2);
      ctx.fillStyle = isDark ? 'rgba(7, 11, 20, 0.55)' : 'rgba(255, 255, 255, 0.55)';
      ctx.fill();

      // Precision Rim Pegs at every slice boundary
      const pegOrbit = (rimRadius + wheelRadius) / 2;
      const pegRadius = count > 24 ? 2.2 : 3.2;
      for (let i = 0; i < count; i += 1) {
        const pegRad = baseAngleRad + i * sliceRad;
        const px = cx + Math.cos(pegRad) * pegOrbit;
        const py = cy + Math.sin(pegRad) * pegOrbit;

        ctx.beginPath();
        ctx.arc(px, py, pegRadius, 0, Math.PI * 2);
        ctx.fillStyle = isDark ? '#f1f5f9' : '#1e293b';
        ctx.shadowColor = isDark ? 'rgba(0,0,0,0.6)' : 'rgba(15,23,42,0.25)';
        ctx.shadowBlur = 4;
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    } else {
      // Completed / empty pool state inside rim
      ctx.beginPath();
      ctx.arc(cx, cy, wheelRadius, 0, Math.PI * 2);
      ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.85)' : 'rgba(241, 245, 249, 0.95)';
      ctx.fill();
    }

    // 12 o'clock Precision Pointer with Spring Deflection
    const pointerTipY = cy - wheelRadius + 8;
    const pointerPivotY = cy - rimRadius - 8;
    const deflectionRad = (pointerDeflectionRef.current * Math.PI) / 180;

    ctx.save();
    ctx.translate(cx, pointerPivotY);
    ctx.rotate(deflectionRad);

    const bladeLength = pointerTipY - pointerPivotY + 6;
    const halfWidth = Math.max(10, size * 0.025);

    ctx.beginPath();
    ctx.moveTo(0, bladeLength);
    ctx.lineTo(-halfWidth, 2);
    ctx.quadraticCurveTo(0, -10, halfWidth, 2);
    ctx.closePath();

    const pointerGrad = ctx.createLinearGradient(0, -8, 0, bladeLength);
    pointerGrad.addColorStop(0, '#22d3ee');
    pointerGrad.addColorStop(0.55, '#6366f1');
    pointerGrad.addColorStop(1, '#f8fafc');

    ctx.shadowColor = 'rgba(99, 102, 241, 0.55)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = pointerGrad;
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.7)' : 'rgba(15, 23, 42, 0.35)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Pointer pivot stud
    ctx.beginPath();
    ctx.arc(0, 1, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    ctx.restore();
    ctx.restore();
  }, []);

  // Measure responsive container via ResizeObserver
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const next = Math.max(280, Math.min(500, Math.floor(el.clientWidth)));
      setCanvasSize(next);
    };

    updateSize();
    if (typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Redraw whenever static appearance or canvas size changes
  useEffect(() => {
    drawWheel(canvasSize);
  }, [canvasSize, entries, paletteId, customPaletteColors, theme, drawWheel]);

  // Cancel any active rAF on unmount
  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
    };
  }, []);

  const triggerSpin = useCallback(() => {
    const minEntries = allowSingleSliceRef.current ? 1 : 2;
    if (activeSpinRef.current || entriesRef.current.length < minEntries) return;

    const currentEntries = entriesRef.current;
    const currentPhysics = physicsRef.current;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const effectivePhysics: PhysicsConfig = prefersReducedMotion
      ? { ...currentPhysics, durationSec: 0.75, launchSpins: 2 }
      : currentPhysics;

    const fairSpin = pickFairSpin(
      currentEntries.length,
      angleRef.current,
      effectivePhysics
    );

    const sliceDeg = 360 / currentEntries.length;
    const startAngleDeg = angleRef.current;
    const durationMs = effectivePhysics.durationSec * 1000;
    const startTimeMs = performance.now();

    activeSpinRef.current = {
      startAngleDeg,
      targetDeltaDeg: fairSpin.targetDeltaDeg,
      finalAngleDeg: fairSpin.finalAngleDeg,
      targetIndex: fairSpin.targetIndex,
      durationMs,
      startTimeMs,
      proof: fairSpin.proof,
      lastPegBucket: Math.floor(startAngleDeg / sliceDeg),
      pegCrossings: 0,
    };

    lastTelemetryEmitRef.current = 0;
    setLiveProgress(0);
    onSpinStart(fairSpin.proof);

    const tick = (nowMs: number) => {
      const spin = activeSpinRef.current;
      if (!spin) return;

      const elapsedMs = Math.max(0, nowMs - spin.startTimeMs);
      const progress = Math.min(1, elapsedMs / spin.durationMs);
      const eased = easeOut(progress, effectivePhysics.friction);

      const nextAngle = spin.startAngleDeg + spin.targetDeltaDeg * eased;
      angleRef.current = nextAngle;

      const angularVelocity = computeAngularVelocityDegPerSec(
        spin.targetDeltaDeg,
        effectivePhysics.durationSec,
        progress,
        effectivePhysics.friction
      );

      // Detect peg crossings for spring-deflecting pointer
      const currentBucket = Math.floor(nextAngle / sliceDeg);
      if (currentBucket > spin.lastPegBucket) {
        const crossed = currentBucket - spin.lastPegBucket;
        spin.pegCrossings += crossed;
        spin.lastPegBucket = currentBucket;
        // Kick pointer proportional to speed (capped for realism)
        const kick = Math.min(28, 7 + angularVelocity / 48);
        pointerDeflectionRef.current = -kick;
      } else {
        // Exponential spring return toward 0°
        pointerDeflectionRef.current *= 0.82;
        if (Math.abs(pointerDeflectionRef.current) < 0.15) {
          pointerDeflectionRef.current = 0;
        }
      }

      drawWheel(canvasSize);

      // Emit throttled telemetry (~20Hz) or immediately on final frame
      if (nowMs - lastTelemetryEmitRef.current >= 50 || progress >= 1) {
        lastTelemetryEmitRef.current = nowMs;
        setLiveProgress(progress);

        const activeSliceIndex = getSliceIndexAtAngle(
          nextAngle,
          entriesRef.current.length
        );

        onTelemetryUpdate({
          isSpinning: progress < 1,
          angularVelocityDegPerSec: progress < 1 ? angularVelocity : 0,
          rpm: progress < 1 ? degPerSecToRpm(angularVelocity) : 0,
          currentAngleDeg: normalizeAngleDeg(nextAngle),
          elapsedSec: elapsedMs / 1000,
          remainingSec: Math.max(0, (spin.durationMs - elapsedMs) / 1000),
          progress,
          pegCrossings: spin.pegCrossings,
          totalRevolutions: (nextAngle - spin.startAngleDeg) / 360,
          activeSliceIndex,
        });
      }

      if (progress < 1) {
        rafIdRef.current = requestAnimationFrame(tick);
      } else {
        // Snap cleanly to final CSPRNG target angle and settle pointer
        angleRef.current = spin.finalAngleDeg;
        pointerDeflectionRef.current = 0;
        drawWheel(canvasSize);

        const winningIndex = getSliceIndexAtAngle(
          spin.finalAngleDeg,
          entriesRef.current.length
        );
        const winnerEntry =
          entriesRef.current[winningIndex] ?? entriesRef.current[spin.targetIndex];
        const winnerColor = getSliceColor(
          winnerEntry,
          winningIndex,
          paletteRef.current,
          customPaletteRef.current
        );

        activeSpinRef.current = null;
        rafIdRef.current = null;
        onSpinComplete(winnerEntry, winningIndex, winnerColor, spin.proof);
      }
    };

    rafIdRef.current = requestAnimationFrame(tick);
  }, [canvasSize, drawWheel, onSpinComplete, onSpinStart, onTelemetryUpdate]);

  useImperativeHandle(
    ref,
    () => ({
      spin: triggerSpin,
    }),
    [triggerSpin]
  );

  const hubRadius = 38;
  const hubCircumference = 2 * Math.PI * hubRadius;
  const strokeOffset = hubCircumference * (1 - liveProgress);

  return (
    <div
      ref={containerRef}
      className="relative mx-auto flex w-full max-w-[490px] items-center justify-center select-none"
    >
      {/* Dynamic Ambient Halo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-6 rounded-full opacity-40 blur-3xl transition-colors duration-700"
        style={{
          background: winnerAccentColor
            ? `radial-gradient(circle, ${winnerAccentColor} 0%, transparent 72%)`
            : 'radial-gradient(circle, rgba(99, 102, 241, 0.55) 0%, rgba(34, 211, 238, 0.25) 45%, transparent 75%)',
        }}
      />

      <canvas
        ref={canvasRef}
        style={{ width: `${canvasSize}px`, height: `${canvasSize}px` }}
        className="relative z-10 block cursor-pointer"
        onClick={triggerSpin}
        aria-label={t.sw.canvasAria(entries.length)}
      />

      {/* Interactive Center Glass Hub Button */}
      <button
        type="button"
        onClick={triggerSpin}
        disabled={isSpinning || entries.length < (allowSingleSlice ? 1 : 2)}
        aria-label={isSpinning ? t.sw.hubSpinningAria : t.sw.hubSpinAria}
        className="group absolute z-20 flex h-20 w-20 items-center justify-center rounded-full border border-white/25 bg-slate-950/85 text-white shadow-[0_12px_35px_rgba(0,0,0,0.55)] backdrop-blur-md transition duration-200 hover:scale-105 hover:border-cyan-300/60 active:scale-95 disabled:cursor-not-allowed disabled:hover:scale-100 sm:h-22 sm:w-22"
      >
        {/* Spin Progress Ring */}
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
          viewBox="0 0 88 88"
          aria-hidden="true"
        >
          <circle
            cx="44"
            cy="44"
            r={hubRadius}
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="3"
          />
          {isSpinning && (
            <circle
              cx="44"
              cy="44"
              r={hubRadius}
              fill="none"
              stroke="url(#hubProgressGrad)"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeDasharray={hubCircumference}
              strokeDashoffset={strokeOffset}
            />
          )}
          <defs>
            <linearGradient id="hubProgressGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#6366f1" />
              <stop offset="100%" stopColor="#22d3ee" />
            </linearGradient>
          </defs>
        </svg>

        {centerBadgeUrl && !isSpinning && entries.length > 0 ? (
          <img
            src={centerBadgeUrl}
            alt={t.sw.wheelBadgeAlt}
            className="relative z-10 h-14 w-14 rounded-full object-cover ring-1 ring-white/30"
          />
        ) : (
          <span className="font-display relative z-10 text-xs font-extrabold tracking-[0.18em] uppercase transition-colors group-hover:text-cyan-300 sm:text-sm">
            {isSpinning ? t.sw.hubLive : entries.length === 0 ? t.sw.hubDone : t.sw.hubSpin}
          </span>
        )}
      </button>
    </div>
  );
}
