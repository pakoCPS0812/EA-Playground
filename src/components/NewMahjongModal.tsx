import { Flame, HardDrive, Plus, Trash2, Users, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import {
  DEFAULT_MAHJONG_RULES,
  WIND_LABEL_EN,
  WIND_LABEL_ZH,
  WIND_ORDER,
  computeStakeMultiplierFromStartingScore,
  getHalfShare,
  validateMahjongRules,
  type CreateMahjongInput,
  type MahjongRules,
} from '../../shared/mahjong.ts';
import { useI18n } from '../lib/i18n.tsx';
import { MahjongPayoutPreview } from './MahjongPayoutPreview.tsx';

const STARTING_SCORE_PRESETS = [4, 8, 16, 32, 64, 100] as const;
const FAN_VALUES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] as const;

interface NewMahjongModalProps {
  mode: 'card' | 'modal';
  isLocalMode?: boolean;
  isSubmitting: boolean;
  onCreate: (input: CreateMahjongInput) => Promise<void>;
  onCancel?: () => void;
}

export function NewMahjongModal({
  mode,
  isLocalMode = false,
  isSubmitting,
  onCreate,
  onCancel,
}: NewMahjongModalProps) {
  const { lang, t } = useI18n();
  const [title, setTitle] = useState(t.mj.defaultTableName);
  const [names, setNames] = useState<string[]>([
    t.defaultPlayerName(1),
    t.defaultPlayerName(2),
    t.defaultPlayerName(3),
    t.defaultPlayerName(4),
  ]);
  const [rules, setRules] = useState<MahjongRules>({ ...DEFAULT_MAHJONG_RULES });
  const [startingScoreDraft, setStartingScoreDraft] = useState('16');
  const [error, setError] = useState<string | null>(null);

  const parsedStartingScore = Number(startingScoreDraft);
  const validStartingScore =
    Number.isFinite(parsedStartingScore) && parsedStartingScore > 0 ? parsedStartingScore : 16;

  const effectiveRules = useMemo<MahjongRules>(
    () => ({
      ...rules,
      stakeMultiplier: computeStakeMultiplierFromStartingScore(
        validStartingScore,
        rules.minFan,
        rules.preset,
      ),
    }),
    [rules, validStartingScore],
  );

  const startHalfShare = getHalfShare(effectiveRules.minFan, effectiveRules);
  const startDiscard = Math.round(startHalfShare * 2 * 100) / 100;
  const startSelfDrawWin = Math.round(startHalfShare * 3 * 100) / 100;

  function addPlayer() {
    if (names.length >= 12) return;
    setNames((prev) => [...prev, t.defaultPlayerName(prev.length + 1)]);
  }

  function removePlayer(idx: number) {
    if (names.length <= 4) return;
    setNames((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!Number.isFinite(parsedStartingScore) || parsedStartingScore <= 0) {
      setError(
        lang === 'zh'
          ? '請輸入大於 0 嘅起糊分數。'
          : 'Starting score must be a positive number.',
      );
      return;
    }
    const err = validateMahjongRules(effectiveRules);
    if (err) {
      setError(err);
      return;
    }
    setError(null);
    await onCreate({
      title: title.trim() || t.mj.defaultTableName,
      playerNames: names.map((n, i) => n.trim() || t.defaultPlayerName(i + 1)),
      rules: effectiveRules,
    });
  }

  const isCard = mode === 'card';

  const content = (
    <form
      onSubmit={handleSubmit}
      className={
        isCard
          ? 'theme-panel w-full max-w-5xl'
          : 'theme-panel w-full max-w-2xl overflow-hidden flex flex-col max-h-[88dvh]'
      }
    >
      <div
        className={`flex items-center justify-between px-5 sm:px-6 py-4 ${
          isCard ? 'rounded-t-[var(--panel-radius)]' : ''
        }`}
        style={{
          borderBottom: '1px solid var(--border-panel)',
          background: 'var(--surface-footer)',
        }}
      >
        <div>
          <h2
            className="font-display text-lg font-bold flex items-center gap-2"
            style={{ color: 'var(--text-primary)' }}
          >
            <span className="text-emerald-500">發</span>
            <span>{t.mj.setupTitle}</span>
          </h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            {t.mj.setupSubtitle}
          </p>
        </div>
        {mode === 'modal' && onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1.5 opacity-70 hover:opacity-100 cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
            aria-label={t.close}
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <div
        className={
          isCard
            ? 'p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-2 gap-6 items-start'
            : 'p-5 sm:p-6 space-y-5 flex-1 min-h-0 overflow-y-auto overscroll-contain'
        }
      >
        {isLocalMode && (
          <div
            className={`rounded-xl px-4 py-2.5 text-xs flex items-start gap-2 ${
              isCard ? 'lg:col-span-2' : ''
            }`}
            style={{
              background: 'var(--accent-soft)',
              border: '1px solid var(--border-accent)',
              color: 'var(--text-primary)',
            }}
          >
            <HardDrive className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
            <span>{t.localModeBanner}</span>
          </div>
        )}

        {error && (
          <div
            className={`theme-danger-box rounded-xl px-4 py-2.5 text-sm ${
              isCard ? 'lg:col-span-2' : ''
            }`}
          >
            {error}
          </div>
        )}

        <div className="space-y-5">
        <div>
          <label
            htmlFor="mj-title"
            className="block text-xs font-semibold uppercase tracking-wider mb-1.5"
            style={{ color: 'var(--text-secondary)' }}
          >
            {t.tableNameLabel}
          </label>
          <input
            id="mj-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={60}
            className="theme-input w-full rounded-xl px-3.5 py-2.5 text-sm"
          />
        </div>

        {/* Scoring Preset */}
        <section className="space-y-2.5">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            <h3
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-primary)' }}
            >
              {t.mj.presetLabel}
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(
              [
                { id: 'half_spicy' as const, label: t.mj.halfSpicy, desc: t.mj.halfSpicyDesc },
                { id: 'full_spicy' as const, label: t.mj.fullSpicy, desc: t.mj.fullSpicyDesc },
              ]
            ).map((opt) => {
              const active = rules.preset === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRules((prev) => ({ ...prev, preset: opt.id }))}
                  className="rounded-xl px-3.5 py-2.5 text-left cursor-pointer"
                  style={{
                    background: active ? 'var(--accent-soft)' : 'var(--surface-subtle)',
                    border: active
                      ? '1px solid var(--border-accent)'
                      : '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <div className="text-xs font-bold">{opt.label}</div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {opt.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Shooter Rule */}
        <section className="space-y-2">
          <div
            className="text-xs font-semibold uppercase tracking-wider"
            style={{ color: 'var(--text-secondary)' }}
          >
            {t.mj.shooterLabel}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(
              [
                { id: 'full_shooter' as const, label: t.mj.fullShooter, desc: t.mj.fullShooterDesc },
                { id: 'half_shooter' as const, label: t.mj.halfShooter, desc: t.mj.halfShooterDesc },
              ]
            ).map((opt) => {
              const active = rules.shooterRule === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRules((prev) => ({ ...prev, shooterRule: opt.id }))}
                  className="rounded-xl px-3.5 py-2 text-left cursor-pointer"
                  style={{
                    background: active ? 'var(--accent-soft)' : 'var(--surface-subtle)',
                    border: active
                      ? '1px solid var(--border-accent)'
                      : '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <div className="text-xs font-bold">{opt.label}</div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {opt.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Fan Range, Starting Score & Live Payout Preview */}
        <section className="theme-subcard rounded-xl p-4 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="mj-min-fan"
                className="block text-xs font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                {t.mj.minFanLabel}
              </label>
              <select
                id="mj-min-fan"
                value={rules.minFan}
                onChange={(e) => {
                  const nextMin = Number(e.target.value);
                  setRules((prev) => ({
                    ...prev,
                    minFan: nextMin,
                    maxFan: Math.max(nextMin, prev.maxFan),
                  }));
                }}
                className="theme-input w-full rounded-lg px-2.5 py-2 text-sm font-bold tabular-nums"
              >
                {FAN_VALUES.map((val) => (
                  <option key={val} value={val}>
                    {t.mj.fanUnit(val)}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="mj-max-fan"
                className="block text-xs font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                {t.mj.maxFanLabel}
              </label>
              <select
                id="mj-max-fan"
                value={rules.maxFan}
                onChange={(e) => {
                  const nextMax = Number(e.target.value);
                  setRules((prev) => ({
                    ...prev,
                    maxFan: Math.max(prev.minFan, nextMax),
                  }));
                }}
                className="theme-input w-full rounded-lg px-2.5 py-2 text-sm font-bold tabular-nums"
              >
                {FAN_VALUES.filter((val) => val >= rules.minFan).map((val) => (
                  <option key={val} value={val}>
                    {t.mj.fanUnit(val)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="mj-starting-score"
              className="block text-xs font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t.mj.startingScoreLabel}
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {STARTING_SCORE_PRESETS.map((val) => {
                const active = Number(startingScoreDraft) === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setStartingScoreDraft(String(val))}
                    className="rounded-lg px-2.5 py-1.5 text-xs font-bold tabular-nums cursor-pointer"
                    style={
                      active
                        ? { background: 'var(--cta-bg)', color: 'var(--cta-text)' }
                        : {
                            background: 'var(--surface-input)',
                            color: 'var(--text-primary)',
                            border: '1px solid var(--border-subtle)',
                          }
                    }
                  >
                    {val}
                  </button>
                );
              })}
              <input
                id="mj-starting-score"
                type="number"
                inputMode="decimal"
                min="0.1"
                step="any"
                value={startingScoreDraft}
                onChange={(e) => setStartingScoreDraft(e.target.value)}
                placeholder={t.mj.customScorePlaceholder}
                className="theme-input w-24 rounded-lg px-2.5 py-1.5 text-xs font-bold tabular-nums"
              />
            </div>
            <p className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {t.mj.startingScoreHint(
                effectiveRules.minFan,
                startDiscard,
                startHalfShare,
                startSelfDrawWin,
              )}
            </p>
          </div>

          <label
            className="inline-flex items-center gap-2 text-xs cursor-pointer select-none pt-0.5"
            style={{ color: 'var(--text-secondary)' }}
          >
            <input
              type="checkbox"
              checked={rules.drawKeepsDealer}
              onChange={(e) => setRules((prev) => ({ ...prev, drawKeepsDealer: e.target.checked }))}
              style={{ accentColor: 'var(--accent)' }}
            />
            {t.mj.drawKeepsDealer}
          </label>
        </section>
        </div>

        <div className="space-y-5">
          <MahjongPayoutPreview rules={effectiveRules} compact={!isCard} />

          {/* Players (4–12: first 4 E/S/W/N, extras on bench) */}
          <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              <h3
                className="text-xs font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-primary)' }}
              >
                {t.playersSection(names.length)}
              </h3>
            </div>
            <button
              type="button"
              onClick={addPlayer}
              disabled={names.length >= 12}
              className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              {t.addPlayerBtn}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {names.map((name, idx) => {
              const isSeated = idx < 4;
              const wind = isSeated ? WIND_ORDER[idx] : null;
              return (
                <div
                  key={idx}
                  className="theme-subcard flex items-center gap-2 rounded-xl px-3 py-2"
                >
                  {wind ? (
                    <span
                      className="shrink-0 h-7 w-7 rounded-lg font-display text-sm font-black inline-flex items-center justify-center"
                      style={{
                        background: 'var(--accent-soft)',
                        color: 'var(--accent)',
                        border: '1px solid var(--border-accent)',
                      }}
                    >
                      {lang === 'zh' ? WIND_LABEL_ZH[wind] : WIND_LABEL_EN[wind]}
                    </span>
                  ) : (
                    <span
                      className="shrink-0 h-7 px-2 rounded-lg text-[10px] font-bold inline-flex items-center justify-center"
                      style={{
                        background: 'var(--surface-control)',
                        color: 'var(--text-muted)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      {t.benchTag}
                    </span>
                  )}
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => {
                      const next = [...names];
                      next[idx] = e.target.value;
                      setNames(next);
                    }}
                    maxLength={24}
                    placeholder={t.defaultPlayerName(idx + 1)}
                    className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none"
                    style={{ color: 'var(--text-primary)' }}
                  />
                  {!isSeated && (
                    <button
                      type="button"
                      onClick={() => removePlayer(idx)}
                      className="rounded-md p-1 opacity-60 hover:opacity-100 cursor-pointer"
                      style={{ color: 'var(--danger-text)' }}
                      aria-label={t.removePlayerAria(idx + 1)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {t.mj.benchNote}
          </p>
        </section>
        </div>
      </div>

      <div
        className={`flex items-center justify-end gap-2.5 px-5 sm:px-6 py-3.5 ${
          isCard
            ? 'sticky bottom-0 z-10 rounded-b-[var(--panel-radius)] pb-[max(0.875rem,env(safe-area-inset-bottom))] shadow-[0_-8px_20px_rgba(0,0,0,0.18)]'
            : ''
        }`}
        style={{
          borderTop: '1px solid var(--border-panel)',
          background: 'var(--surface-footer)',
        }}
      >
        {mode === 'modal' && onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="theme-btn-secondary rounded-xl px-4 py-2 text-sm font-medium cursor-pointer"
          >
            {t.cancel}
          </button>
        )}
        <button
          type="submit"
          disabled={isSubmitting}
          className="theme-btn-primary rounded-xl px-5 py-2 text-sm font-bold cursor-pointer disabled:opacity-40"
        >
          {isSubmitting ? t.starting : t.mj.startTable}
        </button>
      </div>
    </form>
  );

  if (mode === 'card') {
    return <div className="flex justify-center py-2 sm:py-4">{content}</div>;
  }

  return (
    <div
      className="theme-backdrop fixed inset-0 z-50 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && onCancel) onCancel();
      }}
    >
      {content}
    </div>
  );
}
