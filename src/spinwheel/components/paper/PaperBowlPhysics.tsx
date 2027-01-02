import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Hand, Shuffle, Smartphone } from 'lucide-react';
import type { PublicPaperSlip } from '../../../../shared/spinwheel/paperSession';
import {
  applyShakeImpulse,
  createPaperBodies,
  isPulledOut,
  stepPaperPhysics,
  triggerHaptic,
  type PaperBody,
} from '../../lib/paperPhysics';
import { playRustle } from '../../lib/paperSound';
import { FoldedPaperSlip } from './FoldedPaperSlip';

interface PaperBowlPhysicsProps {
  slips: PublicPaperSlip[];
  disabled: boolean;
  pickingIndex: number | null;
  onPickSlip: (slipIndex: number) => void;
}

interface DragState {
  pointerId: number;
  slipIndex: number | null; // null = stirring empty bowl
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  startTime: number;
  movedPx: number;
  targetX: number;
  targetY: number;
}

export function PaperBowlPhysics({
  slips,
  disabled,
  pickingIndex,
  onPickSlip,
}: PaperBowlPhysicsProps) {
  const unpickedSlips = useMemo(
    () => slips.filter((s) => s.pickedByPlayerId === null),
    [slips]
  );

  const bowlRef = useRef<HTMLDivElement>(null);
  const slipElsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const bodiesRef = useRef<PaperBody[]>([]);
  const dragRef = useRef<DragState | null>(null);
  const gravityRef = useRef<{ gx: number; gy: number }>({ gx: 0, gy: 0 });
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number>(0);

  const [pullHighlight, setPullHighlight] = useState(false);
  const [sensorsEnabled, setSensorsEnabled] = useState(false);
  const [sensorNote, setSensorNote] = useState<string | null>(null);

  const renderBodiesToDom = useCallback(() => {
    const bowl = bowlRef.current;
    if (!bowl) return;
    const half = bowl.clientWidth / 2;
    if (half <= 0) return;

    for (const b of bodiesRef.current) {
      const el = slipElsRef.current.get(b.index);
      if (!el) continue;
      const px = b.x * half;
      const py = b.y * half;
      el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) rotate(${b.angle.toFixed(1)}deg) rotateX(${b.tiltX.toFixed(1)}deg) rotateY(${b.tiltY.toFixed(1)}deg) scale(${b.scale.toFixed(3)})`;
      el.style.zIndex = String(Math.round(b.zIndex));
    }
  }, []);

  const wakeLoop = useCallback(() => {
    if (rafRef.current !== null) return;
    lastFrameRef.current = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - lastFrameRef.current) / 1000));
      lastFrameRef.current = now;

      const drag = dragRef.current;
      const { settled } = stepPaperPhysics(bodiesRef.current, dt, {
        gx: gravityRef.current.gx,
        gy: gravityRef.current.gy,
        dragIndex: drag?.slipIndex ?? null,
        dragTargetX: drag?.targetX ?? 0,
        dragTargetY: drag?.targetY ?? 0,
      });

      renderBodiesToDom();

      if (drag && drag.slipIndex !== null) {
        const dragged = bodiesRef.current.find((b) => b.index === drag.slipIndex);
        setPullHighlight(Boolean(dragged && isPulledOut(dragged)));
      }

      if (settled && !dragRef.current) {
        rafRef.current = null;
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [renderBodiesToDom]);

  // Synchronize physics bodies when unpicked slip set changes
  useEffect(() => {
    const existingByIndex = new Map(bodiesRef.current.map((b) => [b.index, b]));
    const fresh = createPaperBodies(unpickedSlips);
    bodiesRef.current = fresh.map((body) => {
      const prev = existingByIndex.get(body.index);
      return prev
        ? { ...prev, radius: body.radius }
        : body;
    });
    renderBodiesToDom();
    wakeLoop();
  }, [unpickedSlips, renderBodiesToDom, wakeLoop]);

  // Keep DOM transforms aligned on resize
  useEffect(() => {
    const el = bowlRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => renderBodiesToDom());
    ro.observe(el);
    return () => ro.disconnect();
  }, [renderBodiesToDom]);

  // Cleanup rAF on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handleShakeBowl = useCallback(() => {
    if (disabled || bodiesRef.current.length === 0) return;
    applyShakeImpulse(bodiesRef.current, 1.15);
    playRustle(1.1);
    triggerHaptic(18);
    wakeLoop();
  }, [disabled, wakeLoop]);

  // Optional mobile DeviceMotion (shake) & DeviceOrientation (tilt) sensors
  useEffect(() => {
    if (!sensorsEnabled) {
      gravityRef.current = { gx: 0, gy: 0 };
      return;
    }

    let lastShakeMs = 0;

    const onOrientation = (e: DeviceOrientationEvent) => {
      if (typeof e.gamma !== 'number' || typeof e.beta !== 'number') return;
      const gx = Math.max(-1, Math.min(1, e.gamma / 35)) * 2.4;
      const gy = Math.max(-1, Math.min(1, (e.beta - 30) / 35)) * 2.4;
      gravityRef.current = { gx, gy };
      if (Math.hypot(gx, gy) > 0.25) wakeLoop();
    };

    const onMotion = (e: DeviceMotionEvent) => {
      const acc = e.accelerationIncludingGravity;
      if (!acc) return;
      const mag = Math.hypot(acc.x ?? 0, acc.y ?? 0, acc.z ?? 0);
      const now = Date.now();
      if (mag > 21 && now - lastShakeMs > 550) {
        lastShakeMs = now;
        applyShakeImpulse(bodiesRef.current, 1.25);
        playRustle(1.0);
        triggerHaptic(22);
        wakeLoop();
      }
    };

    window.addEventListener('deviceorientation', onOrientation);
    window.addEventListener('devicemotion', onMotion);
    return () => {
      window.removeEventListener('deviceorientation', onOrientation);
      window.removeEventListener('devicemotion', onMotion);
      gravityRef.current = { gx: 0, gy: 0 };
    };
  }, [sensorsEnabled, wakeLoop]);

  async function togglePhoneSensors() {
    if (sensorsEnabled) {
      setSensorsEnabled(false);
      setSensorNote(null);
      return;
    }

    try {
      const motion = DeviceMotionEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (typeof motion?.requestPermission === 'function') {
        const res = await motion.requestPermission();
        if (res !== 'granted') {
          setSensorNote('Motion permission denied on this device.');
          return;
        }
      }
      const orient = DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (typeof orient?.requestPermission === 'function') {
        await orient.requestPermission().catch(() => undefined);
      }
      setSensorsEnabled(true);
      setSensorNote(null);
    } catch {
      setSensorNote('Tilt/shake sensors are unavailable on this browser.');
    }
  }

  function pointerToNormalized(clientX: number, clientY: number) {
    const bowl = bowlRef.current;
    if (!bowl) return { nx: 0, ny: 0 };
    const rect = bowl.getBoundingClientRect();
    const half = rect.width / 2 || 1;
    return {
      nx: (clientX - (rect.left + half)) / half,
      ny: (clientY - (rect.top + half)) / half,
    };
  }

  function handleBowlPointerDown(
    e: React.PointerEvent<HTMLDivElement>,
    slipIndex: number | null
  ) {
    if (disabled || pickingIndex !== null) return;
    e.stopPropagation();
    const bowl = bowlRef.current;
    if (bowl) {
      try {
        bowl.setPointerCapture(e.pointerId);
      } catch {
        // ignore if already captured
      }
    }
    const { nx, ny } = pointerToNormalized(e.clientX, e.clientY);
    dragRef.current = {
      pointerId: e.pointerId,
      slipIndex,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      startTime: performance.now(),
      movedPx: 0,
      targetX: nx,
      targetY: ny,
    };
    if (slipIndex !== null) {
      playRustle(0.45);
      triggerHaptic(8);
    }
    wakeLoop();
  }

  function handleBowlPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.lastX;
    const dy = e.clientY - drag.lastY;
    drag.movedPx += Math.hypot(dx, dy);
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;

    const { nx, ny } = pointerToNormalized(e.clientX, e.clientY);
    drag.targetX = nx;
    drag.targetY = ny;

    // Swiping empty bowl stirs nearby folded papers
    if (drag.slipIndex === null) {
      const bowl = bowlRef.current;
      const half = (bowl?.clientWidth ?? 300) / 2;
      const svx = (dx / half) * 14;
      const svy = (dy / half) * 14;
      for (const b of bodiesRef.current) {
        const dist = Math.hypot(b.x - nx, b.y - ny);
        if (dist < 0.55) {
          const factor = 1 - dist / 0.55;
          b.vx += svx * factor;
          b.vy += svy * factor;
          b.angularVel += (svx - svy) * 90 * factor;
        }
      }
      wakeLoop();
    }
  }

  function handleBowlPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setPullHighlight(false);

    if (drag.slipIndex !== null) {
      const elapsed = performance.now() - drag.startTime;
      const body = bodiesRef.current.find((b) => b.index === drag.slipIndex);
      const tapped = drag.movedPx < 16 && elapsed < 360;
      const pulledOut = Boolean(body && isPulledOut(body));

      if (tapped || pulledOut) {
        playRustle(1.0);
        triggerHaptic([14, 24, 18]);
        onPickSlip(drag.slipIndex);
      } else {
        wakeLoop();
      }
    }
  }

  return (
    <div className="flex flex-col items-center">
      {/* Interactive Frosted Physics Bowl */}
      <div
        ref={bowlRef}
        onPointerDown={(e) => handleBowlPointerDown(e, null)}
        onPointerMove={handleBowlPointerMove}
        onPointerUp={handleBowlPointerUp}
        onPointerCancel={handleBowlPointerUp}
        className={`paper-bowl-touch paper-perspective relative mx-auto aspect-square w-full max-w-[330px] rounded-full transition-shadow duration-200 sm:max-w-[380px] ${
          pullHighlight
            ? 'ring-4 ring-cyan-400/80 shadow-[0_0_50px_rgba(34,211,238,0.45)]'
            : 'ring-2 ring-white/15 shadow-[inset_0_18px_50px_rgba(0,0,0,0.5),0_20px_50px_-20px_rgba(0,0,0,0.7)]'
        }`}
        style={{
          background:
            'radial-gradient(circle at 38% 32%, rgba(99, 102, 241, 0.22), rgba(15, 23, 42, 0.72) 66%, rgba(2, 6, 23, 0.92) 100%)',
        }}
        aria-label="Interactive folded paper draw bowl"
      >
        {/* Subtle Glass Rim Sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-2 rounded-full border border-white/10"
        />

        {pullHighlight && (
          <div className="pointer-events-none absolute -top-9 left-1/2 z-30 -translate-x-1/2 rounded-full bg-cyan-500 px-3 py-1 text-[11px] font-bold text-slate-950 shadow-lg">
            Release to Pull Slip!
          </div>
        )}

        {/* Folded Paper Slips positioned around center */}
        {unpickedSlips.map((slip) => (
          <div
            key={slip.index}
            ref={(el) => {
              if (el) slipElsRef.current.set(slip.index, el);
              else slipElsRef.current.delete(slip.index);
            }}
            role="button"
            tabIndex={disabled ? -1 : 0}
            aria-label={`Folded paper slip ${slip.index + 1}`}
            onPointerDown={(e) => handleBowlPointerDown(e, slip.index)}
            onKeyDown={(e) => {
              if (disabled || pickingIndex !== null) return;
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                playRustle(1.0);
                onPickSlip(slip.index);
              }
            }}
            className={`paper-card-3d absolute top-1/2 left-1/2 -mt-7 -ml-8 cursor-grab active:cursor-grabbing sm:-mt-8 sm:-ml-10 ${
              pickingIndex === slip.index ? 'opacity-60' : ''
            }`}
          >
            <FoldedPaperSlip
              mode="bowl"
              tone={slip.tone}
              foldStyle={slip.foldStyle}
            />
          </div>
        ))}

        {unpickedSlips.length === 0 && (
          <div className="flex h-full items-center justify-center text-xs font-medium text-[var(--text-muted)]">
            All folded slips have been pulled!
          </div>
        )}
      </div>

      {/* Tactile Hint + Mobile Physics Controls */}
      <p className="mt-4 flex items-center gap-1.5 text-center text-xs text-[var(--text-secondary)]">
        <Hand className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
        <span>Tap a slip, drag it out of the bowl, or swipe to stir</span>
      </p>

      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          disabled={disabled || unpickedSlips.length === 0}
          onClick={handleShakeBowl}
          className="glass-subtle inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-cyan-400/50 active:scale-95 disabled:opacity-45"
        >
          <Shuffle className="h-3.5 w-3.5 text-cyan-400" />
          <span>Shake Bowl</span>
        </button>

        <button
          type="button"
          onClick={() => void togglePhoneSensors()}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
            sensorsEnabled
              ? 'bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-400/45'
              : 'glass-subtle text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Smartphone className="h-3.5 w-3.5" />
          <span>{sensorsEnabled ? 'Tilt & Shake: ON' : 'Phone Tilt & Shake'}</span>
        </button>
      </div>

      {sensorNote && (
        <p className="mt-1.5 text-[11px] text-amber-300">{sensorNote}</p>
      )}
    </div>
  );
}
