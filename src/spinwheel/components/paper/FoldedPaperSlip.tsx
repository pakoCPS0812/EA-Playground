import { useState, type CSSProperties } from 'react';
import { Eye, EyeOff, Sparkles } from 'lucide-react';
import type { PaperFoldStyle, PaperTone } from '../../../../shared/spinwheel/paperSession';
import { useI18n } from '../../../lib/i18n.tsx';

interface FoldedPaperSlipProps {
  mode: 'bowl' | 'sealed' | 'unfold';
  tone: PaperTone;
  foldStyle: PaperFoldStyle;
  ownerName?: string | null;
  targetName?: string | null;
  drawerName?: string | null;
  trembling?: boolean;
  unfolded?: boolean;
  compact?: boolean;
}

const CONFETTI_SEEDS = [
  { x: '-78px', y: '-68px', r: '-240deg', color: '#f43f5e', delay: '0ms' },
  { x: '76px', y: '-72px', r: '260deg', color: '#22d3ee', delay: '40ms' },
  { x: '-92px', y: '18px', r: '-300deg', color: '#fbbf24', delay: '80ms' },
  { x: '90px', y: '22px', r: '310deg', color: '#10b981', delay: '50ms' },
  { x: '-42px', y: '-94px', r: '-180deg', color: '#a855f7', delay: '100ms' },
  { x: '44px', y: '-90px', r: '210deg', color: '#fb7185', delay: '20ms' },
  { x: '-58px', y: '66px', r: '-210deg', color: '#38bdf8', delay: '90ms' },
  { x: '62px', y: '62px', r: '240deg', color: '#f59e0b', delay: '60ms' },
];

function foldShapeClass(foldStyle: PaperFoldStyle): string {
  switch (foldStyle) {
    case 'diamond':
      return 'rounded-2xl';
    case 'envelope':
      return 'rounded-xl';
    case 'origami':
      return 'rounded-tl-2xl rounded-br-2xl rounded-tr-md rounded-bl-md';
    default:
      return 'rounded-lg';
  }
}

export function FoldedPaperSlip({
  mode,
  tone,
  foldStyle,
  ownerName,
  targetName,
  drawerName,
  trembling = false,
  unfolded = false,
}: FoldedPaperSlipProps) {
  const { t } = useI18n();
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const [privacyHidden, setPrivacyHidden] = useState(false);

  const toneClass = `paper-tone-${tone}`;
  const isIvory = tone === 'ivory';
  const sealTextColor = isIvory ? 'text-amber-950/75' : 'text-white/85';

  if (mode === 'bowl') {
    return (
      <div
        className={`paper-packet ${toneClass} ${foldShapeClass(foldStyle)} relative flex h-14 w-16 items-center justify-center overflow-hidden sm:h-16 sm:w-20`}
      >
        {/* Origami crease lines */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              foldStyle === 'envelope'
                ? 'linear-gradient(150deg, rgba(255,255,255,0.22) 0%, transparent 48%, rgba(0,0,0,0.16) 50%, transparent 52%)'
                : 'linear-gradient(135deg, transparent 48%, rgba(255,255,255,0.24) 50%, transparent 52%), linear-gradient(45deg, transparent 48%, rgba(0,0,0,0.14) 50%, transparent 52%)',
          }}
        />
        {/* Wax seal dot */}
        <span
          aria-hidden="true"
          className="relative z-10 h-4 w-4 rounded-full shadow-md ring-2 ring-white/30"
          style={{ backgroundColor: 'var(--paper-seal)' }}
        />
      </div>
    );
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    setTilt({
      rx: Math.max(-16, Math.min(16, -ny * 14)),
      ry: Math.max(-16, Math.min(16, nx * 14)),
    });
  }

  function handlePointerLeave() {
    setTilt({ rx: 0, ry: 0 });
  }

  if (mode === 'sealed') {
    return (
      <div className="paper-perspective mx-auto flex flex-col items-center">
        <div
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          className={`paper-card-3d ${trembling ? 'animate-paper-tremble' : ''} transition-transform duration-200 ease-out`}
          style={{
            transform: trembling
              ? undefined
              : `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
          }}
        >
          <div
            className={`paper-packet ${toneClass} ${foldShapeClass(foldStyle)} relative flex h-48 w-64 flex-col items-center justify-center overflow-hidden p-5 sm:h-52 sm:w-72`}
          >
            {/* Diagonal origami fold shadows */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(145deg, rgba(255,255,255,0.18) 0%, transparent 49.5%, rgba(0,0,0,0.16) 50%, transparent 51%), linear-gradient(35deg, rgba(0,0,0,0.12) 0%, transparent 49.5%, rgba(255,255,255,0.14) 50%, transparent 51%)',
              }}
            />

            {/* Wax Seal */}
            <div
              className="relative z-10 flex h-16 w-16 items-center justify-center rounded-full shadow-xl ring-4 ring-white/25"
              style={{ backgroundColor: 'var(--paper-seal)' }}
            >
              <span className="font-display text-center text-[10px] leading-tight font-extrabold tracking-wide text-white">
                {t.sw.sealLine1}
                <br />
                {t.sw.sealLine2}
              </span>
            </div>

            <div className={`relative z-10 mt-3 text-xs font-semibold ${sealTextColor}`}>
              {ownerName ? t.sw.ownerSealedPaper(ownerName) : t.sw.sealedPaperDefault}
            </div>
            <div className={`relative z-10 mt-0.5 text-[10px] opacity-80 ${sealTextColor}`}>
              {trembling
                ? t.sw.unfoldingSyncHint
                : t.sw.tiltWaitingHint}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // mode === 'unfold'
  const showOpen = unfolded && !privacyHidden;

  return (
    <div className="paper-perspective relative mx-auto flex w-full max-w-sm flex-col items-center">
      {/* Confetti burst when newly unfolded */}
      {showOpen && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-1/2 z-30"
        >
          {CONFETTI_SEEDS.map((c, idx) => (
            <span
              key={idx}
              className="paper-confetti absolute h-2.5 w-2.5 rounded-xs"
              style={
                {
                  backgroundColor: c.color,
                  animationDelay: c.delay,
                  '--cf-x': c.x,
                  '--cf-y': c.y,
                  '--cf-r': c.r,
                } as CSSProperties
              }
            />
          ))}
        </div>
      )}

      {/* 3D Origami Unfolding Container */}
      <div className="paper-card-3d relative h-60 w-full max-w-[320px] sm:h-64">
        {/* Inner Parchment Reveal Surface */}
        <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden rounded-3xl border border-amber-200/50 bg-gradient-to-br from-[#fffdf7] via-[#fef7e6] to-[#f8ebd2] p-6 text-center text-slate-900 shadow-[0_24px_50px_-18px_rgba(0,0,0,0.65)]">
          {/* Subtle fold crease cross inside parchment */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-amber-900/10"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-amber-900/10"
          />

          <div className="relative z-10 inline-flex items-center gap-1.5 rounded-full bg-rose-500/10 px-3 py-1 text-[11px] font-bold tracking-wider text-rose-700 uppercase">
            <Sparkles className="h-3.5 w-3.5" />
            <span>{drawerName ? t.sw.youDrewHeader(drawerName) : t.sw.yourSecretMatch}</span>
          </div>

          <div className="font-display relative z-10 mt-3 max-w-full break-words text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            {showOpen ? (targetName ?? '—') : '••••••'}
          </div>

          <p className="relative z-10 mt-2 text-xs text-slate-600">
            {t.sw.keepSecretHint}
          </p>
        </div>

        {/* Top Hinged Flap */}
        <div
          className={`paper-flap-top paper-packet ${toneClass} ${showOpen ? 'is-open pointer-events-none' : ''} absolute inset-x-0 top-0 z-20 flex h-1/2 items-end justify-center rounded-t-3xl pb-2`}
        >
          <div
            className="h-7 w-7 translate-y-3.5 rounded-full shadow-md ring-2 ring-white/30"
            style={{ backgroundColor: 'var(--paper-seal)' }}
          />
        </div>

        {/* Bottom Hinged Flap */}
        <div
          className={`paper-flap-bottom paper-packet ${toneClass} ${showOpen ? 'is-open pointer-events-none' : ''} absolute inset-x-0 bottom-0 z-10 flex h-1/2 items-center justify-center rounded-b-3xl`}
        >
          <span className={`text-xs font-semibold ${sealTextColor}`}>
            {privacyHidden ? t.sw.hiddenPrivacyLabel : t.sw.unfoldingLabel}
          </span>
        </div>
      </div>

      {/* Quick Hide / Peek Privacy Toggle */}
      {unfolded && (
        <button
          type="button"
          onClick={() => setPrivacyHidden((h) => !h)}
          className="glass-subtle mt-4 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-cyan-400/50"
        >
          {privacyHidden ? (
            <>
              <Eye className="h-3.5 w-3.5 text-cyan-400" />
              <span>{t.sw.peekAgainBtn}</span>
            </>
          ) : (
            <>
              <EyeOff className="h-3.5 w-3.5 text-amber-400" />
              <span>{t.sw.hidePaperBtn}</span>
            </>
          )}
        </button>
      )}
    </div>
  );
}
