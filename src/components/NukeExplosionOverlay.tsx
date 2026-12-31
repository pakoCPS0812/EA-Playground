import { useEffect, type CSSProperties } from 'react';
import type { NukedVictim } from '../lib/nukeEffects.ts';
import { useI18n } from '../lib/i18n.tsx';

interface NukeExplosionOverlayProps {
  victims: NukedVictim[];
  onDone: () => void;
}

const EMBERS = [
  { dx: '-150px', dy: '-145px', size: 10, delay: '0.02s' },
  { dx: '148px', dy: '-152px', size: 9, delay: '0.04s' },
  { dx: '-185px', dy: '-58px', size: 8, delay: '0.06s' },
  { dx: '188px', dy: '-44px', size: 11, delay: '0.03s' },
  { dx: '-132px', dy: '112px', size: 9, delay: '0.07s' },
  { dx: '142px', dy: '118px', size: 10, delay: '0.05s' },
  { dx: '-64px', dy: '-186px', size: 8, delay: '0.01s' },
  { dx: '72px', dy: '-182px', size: 9, delay: '0.05s' },
  { dx: '-172px', dy: '48px', size: 7, delay: '0.08s' },
  { dx: '176px', dy: '52px', size: 8, delay: '0.09s' },
  { dx: '-46px', dy: '158px', size: 7, delay: '0.06s' },
  { dx: '52px', dy: '162px', size: 8, delay: '0.04s' },
] as const;

export function NukeExplosionOverlay({ victims, onDone }: NukeExplosionOverlayProps) {
  const { t } = useI18n();
  const isMega = victims.some((v) => v.multiplier === 3);

  useEffect(() => {
    const timer = window.setTimeout(onDone, isMega ? 3000 : 2400);
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onDone();
    }
    window.addEventListener('keydown', handleKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKey);
    };
  }, [isMega, onDone]);

  const backdropColor = isMega ? 'rgba(24, 3, 10, 0.80)' : 'rgba(15, 6, 4, 0.72)';
  const flashGradient = isMega
    ? 'radial-gradient(circle, #ffffff 0%, #ffe4e6 28%, #fb7185 58%, rgba(225,29,72,0) 100%)'
    : 'radial-gradient(circle, #ffffff 0%, #fef3c7 30%, #fb923c 60%, rgba(234,88,12,0) 100%)';
  const ringColor = isMega ? '#fb7185' : '#fbbf24';
  const emberColor = isMega ? '#fda4af' : '#fde047';

  return (
    <div
      role="alert"
      aria-live="assertive"
      onClick={onDone}
      className="fixed inset-0 z-[70] flex flex-col items-center justify-center p-4 overflow-hidden cursor-pointer select-none"
      style={{ backgroundColor: backdropColor }}
    >
      {/* Blinding thermal flash */}
      <div
        className="nuke-flash pointer-events-none absolute inset-0"
        style={{ background: flashGradient }}
      />

      {/* Shaking center blast stage */}
      <div
        className={`relative flex flex-col items-center justify-center w-full max-w-md ${
          isMega ? 'nuke-shake-3x' : 'nuke-shake-2x'
        }`}
      >
        {/* Expanding shockwave rings */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div
            className="nuke-shockwave absolute h-40 w-40 rounded-full border-4"
            style={{ borderColor: ringColor, animationDelay: '0s' }}
          />
          <div
            className="nuke-shockwave absolute h-40 w-40 rounded-full border-2"
            style={{ borderColor: '#ffffff', animationDelay: '0.14s' }}
          />
          {isMega && (
            <div
              className="nuke-shockwave absolute h-44 w-44 rounded-full border-4"
              style={{ borderColor: '#f43f5e', animationDelay: '0.28s' }}
            />
          )}
        </div>

        {/* Radial fiery embers */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          {EMBERS.map((ember, idx) => (
            <span
              key={idx}
              className="nuke-ember absolute rounded-full"
              style={
                {
                  width: ember.size,
                  height: ember.size,
                  backgroundColor: idx % 2 === 0 ? emberColor : ringColor,
                  boxShadow: `0 0 12px ${ringColor}`,
                  '--dx': ember.dx,
                  '--dy': ember.dy,
                  animationDelay: ember.delay,
                } as CSSProperties
              }
            />
          ))}
        </div>

        {/* Stylized SVG Mushroom Cloud */}
        <div className="nuke-cloud-rise pointer-events-none absolute -top-24 sm:-top-28 flex items-center justify-center opacity-95">
          <svg
            viewBox="0 0 280 280"
            className="w-64 h-64 sm:w-72 sm:h-72 drop-shadow-[0_0_28px_rgba(251,146,60,0.65)]"
            aria-hidden="true"
          >
            <defs>
              <radialGradient id={isMega ? 'nukeCapMega' : 'nukeCap2x'} cx="50%" cy="42%" r="58%">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="28%" stopColor={isMega ? '#FECDD3' : '#FEF08A'} />
                <stop offset="62%" stopColor={isMega ? '#F43F5E' : '#F97316'} />
                <stop offset="100%" stopColor={isMega ? '#881337' : '#7C2D12'} />
              </radialGradient>
              <linearGradient id={isMega ? 'nukeStemMega' : 'nukeStem2x'} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={isMega ? '#FB7185' : '#FBBF24'} />
                <stop offset="55%" stopColor={isMega ? '#E11D48' : '#EA580C'} />
                <stop offset="100%" stopColor={isMega ? '#4C0519' : '#431407'} />
              </linearGradient>
            </defs>

            {/* Outer fiery halo */}
            <ellipse
              cx="140"
              cy="108"
              rx="108"
              ry="70"
              fill={isMega ? '#FB7185' : '#FB923C'}
              opacity="0.24"
            />
            {/* Rising stem */}
            <path
              d="M114 238 C116 205 122 178 124 146 L156 146 C158 178 164 205 166 238 Z"
              fill={`url(#${isMega ? 'nukeStemMega' : 'nukeStem2x'})`}
            />
            {/* Ground dust collar */}
            <ellipse
              cx="140"
              cy="238"
              rx="86"
              ry="18"
              fill={isMega ? '#9F1239' : '#9A3412'}
              opacity="0.82"
            />
            <ellipse
              cx="140"
              cy="235"
              rx="62"
              ry="11"
              fill={isMega ? '#FDA4AF' : '#FDE68A'}
              opacity="0.6"
            />
            {/* Mid cloud collar ring */}
            <ellipse
              cx="140"
              cy="170"
              rx="48"
              ry="11"
              fill="#FFFFFF"
              opacity="0.45"
            />
            {/* Mushroom cap lobes */}
            <ellipse
              cx="84"
              cy="118"
              rx="50"
              ry="34"
              fill={`url(#${isMega ? 'nukeCapMega' : 'nukeCap2x'})`}
            />
            <ellipse
              cx="196"
              cy="118"
              rx="50"
              ry="34"
              fill={`url(#${isMega ? 'nukeCapMega' : 'nukeCap2x'})`}
            />
            <ellipse
              cx="140"
              cy="96"
              rx="78"
              ry="56"
              fill={`url(#${isMega ? 'nukeCapMega' : 'nukeCap2x'})`}
            />
            {/* Molten bright core */}
            <ellipse
              cx="140"
              cy="92"
              rx="44"
              ry="26"
              fill="#FFFFFF"
              opacity="0.7"
            />
          </svg>
        </div>

        {/* Foreground Victim Callout Card */}
        <div
          className="nuke-card-pop relative z-10 mt-20 w-full rounded-2xl p-5 text-center space-y-3 shadow-2xl"
          style={{
            background: isMega
              ? 'linear-gradient(180deg, rgba(66, 8, 28, 0.96) 0%, rgba(30, 5, 16, 0.98) 100%)'
              : 'linear-gradient(180deg, rgba(56, 22, 6, 0.96) 0%, rgba(28, 12, 4, 0.98) 100%)',
            border: isMega ? '2px solid #fb7185' : '2px solid #fbbf24',
            boxShadow: isMega
              ? '0 0 42px rgba(244, 63, 94, 0.55)'
              : '0 0 38px rgba(251, 191, 36, 0.45)',
          }}
        >
          <h2
            className="font-display text-2xl sm:text-3xl font-extrabold tracking-wide"
            style={{ color: isMega ? '#ffe4e6' : '#fef3c7' }}
          >
            {isMega ? t.nukeTitle3x : t.nukeTitle2x}
          </h2>

          <div className="space-y-2">
            {victims.map((victim) => {
              const vMega = victim.multiplier === 3;
              return (
                <div
                  key={victim.playerId}
                  className="flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5"
                  style={{
                    background: vMega
                      ? 'rgba(244, 63, 94, 0.24)'
                      : 'rgba(251, 191, 36, 0.18)',
                    border: vMega
                      ? '1px solid rgba(251, 113, 133, 0.65)'
                      : '1px solid rgba(251, 191, 36, 0.55)',
                  }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="rounded-full px-2 py-0.5 text-[11px] font-black shrink-0"
                      style={{
                        background: vMega ? '#f43f5e' : '#f59e0b',
                        color: vMega ? '#fff1f2' : '#0f172a',
                      }}
                    >
                      {vMega ? t.nukeBadge3x : t.nukeBadge2x}
                    </span>
                    <span className="text-base font-bold text-white truncate">
                      {victim.playerName}
                    </span>
                  </div>
                  <span
                    className="text-sm sm:text-base font-extrabold tabular-nums shrink-0"
                    style={{ color: vMega ? '#fecdd3' : '#fde68a' }}
                  >
                    {t.nukeDamage(victim.cards, victim.multiplier, victim.effectivePoints)}
                  </span>
                </div>
              );
            })}
          </div>

          <p className="text-[11px] pt-1 opacity-75" style={{ color: '#f5f5f4' }}>
            {t.nukeDismissHint}
          </p>
        </div>
      </div>
    </div>
  );
}
