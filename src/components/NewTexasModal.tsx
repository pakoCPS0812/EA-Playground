import { Coins, HardDrive, Plus, Trash2, Users, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  DEFAULT_TEXAS_RULES,
  validateTexasRules,
  type CreateTexasInput,
  type TexasRules,
} from '../../shared/texas.ts';
import { useI18n } from '../lib/i18n.tsx';

const BLIND_PRESETS: ReadonlyArray<{ sb: number; bb: number }> = [
  { sb: 1, bb: 2 },
  { sb: 2, bb: 5 },
  { sb: 5, bb: 10 },
  { sb: 10, bb: 20 },
];

const BUY_IN_PRESETS: ReadonlyArray<{ chips: number; cash: number }> = [
  { chips: 500, cash: 50 },
  { chips: 1000, cash: 100 },
  { chips: 2000, cash: 200 },
  { chips: 100, cash: 100 },
];

const CURRENCY_OPTIONS = ['HK$', '$', '分'] as const;

interface NewTexasModalProps {
  mode: 'card' | 'modal';
  isLocalMode?: boolean;
  isSubmitting: boolean;
  onCreate: (input: CreateTexasInput) => Promise<void>;
  onCancel?: () => void;
}

export function NewTexasModal({
  mode,
  isLocalMode = false,
  isSubmitting,
  onCreate,
  onCancel,
}: NewTexasModalProps) {
  const { t } = useI18n();
  const [title, setTitle] = useState(t.tx.defaultTableName);
  const [rules, setRules] = useState<TexasRules>({ ...DEFAULT_TEXAS_RULES });
  const [initialBuyIn, setInitialBuyIn] = useState(true);
  const [names, setNames] = useState<string[]>([
    t.defaultPlayerName(1),
    t.defaultPlayerName(2),
    t.defaultPlayerName(3),
    t.defaultPlayerName(4),
  ]);
  const [error, setError] = useState<string | null>(null);

  const isCard = mode === 'card';
  const perChip =
    rules.buyInChips > 0 ? (rules.buyInCash / rules.buyInChips).toFixed(3).replace(/\.?0+$/, '') : '0';

  function addPlayer() {
    if (names.length >= 12) return;
    setNames((prev) => [...prev, t.defaultPlayerName(prev.length + 1)]);
  }

  function removePlayer(idx: number) {
    if (names.length <= 2) return;
    setNames((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const err = validateTexasRules(rules);
    if (err) {
      setError(err);
      return;
    }
    setError(null);
    await onCreate({
      title: title.trim() || t.tx.defaultTableName,
      playerNames: names.map((n, i) => n.trim() || t.defaultPlayerName(i + 1)),
      rules,
      initialBuyIn,
    });
  }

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
            <span className="text-rose-500">A♥</span>
            <span>{t.tx.setupTitle}</span>
          </h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            {t.tx.setupSubtitle}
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
              htmlFor="tx-title"
              className="block text-xs font-semibold uppercase tracking-wider mb-1.5"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t.tableNameLabel}
            </label>
            <input
              id="tx-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={60}
              className="theme-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>

          {/* Blinds */}
          <section className="space-y-2.5">
            <div
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t.tx.blindsLabel}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {BLIND_PRESETS.map((b) => {
                const active = rules.smallBlind === b.sb && rules.bigBlind === b.bb;
                return (
                  <button
                    key={`${b.sb}/${b.bb}`}
                    type="button"
                    onClick={() =>
                      setRules((prev) => ({ ...prev, smallBlind: b.sb, bigBlind: b.bb }))
                    }
                    className="rounded-lg py-1.5 text-xs font-bold tabular-nums cursor-pointer"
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
                    {b.sb}/{b.bb}
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label
                  htmlFor="tx-sb"
                  className="block text-[11px] font-medium"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {t.tx.smallBlindLabel}
                </label>
                <input
                  id="tx-sb"
                  type="number"
                  inputMode="decimal"
                  min="0.1"
                  step="any"
                  value={rules.smallBlind}
                  onChange={(e) => {
                    const sb = Number(e.target.value);
                    setRules((prev) => ({ ...prev, smallBlind: sb }));
                  }}
                  className="theme-input w-full rounded-lg px-3 py-1.5 text-sm font-bold tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="tx-bb"
                  className="block text-[11px] font-medium"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {t.tx.bigBlindLabel}
                </label>
                <input
                  id="tx-bb"
                  type="number"
                  inputMode="decimal"
                  min="0.1"
                  step="any"
                  value={rules.bigBlind}
                  onChange={(e) => {
                    const bb = Number(e.target.value);
                    setRules((prev) => ({ ...prev, bigBlind: bb }));
                  }}
                  className="theme-input w-full rounded-lg px-3 py-1.5 text-sm font-bold tabular-nums"
                />
              </div>
            </div>
          </section>

          {/* Buy-in Ratios */}
          <section className="theme-subcard rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Coins className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              <h3
                className="text-xs font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-primary)' }}
              >
                {t.tx.buyInLabel}
              </h3>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {BUY_IN_PRESETS.map((p) => {
                const active = rules.buyInChips === p.chips && rules.buyInCash === p.cash;
                return (
                  <button
                    key={`${p.chips}-${p.cash}`}
                    type="button"
                    onClick={() =>
                      setRules((prev) => ({ ...prev, buyInChips: p.chips, buyInCash: p.cash }))
                    }
                    className="rounded-lg px-2 py-1.5 text-xs font-bold tabular-nums cursor-pointer"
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
                    {p.chips} / {rules.currency}
                    {p.cash}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-[1fr_1fr_auto] gap-2 items-end">
              <div className="space-y-1">
                <label
                  htmlFor="tx-buyin-chips"
                  className="block text-[11px] font-medium"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {t.tx.buyInChipsLabel}
                </label>
                <input
                  id="tx-buyin-chips"
                  type="number"
                  inputMode="decimal"
                  min="1"
                  step="any"
                  value={rules.buyInChips}
                  onChange={(e) =>
                    setRules((prev) => ({ ...prev, buyInChips: Number(e.target.value) }))
                  }
                  className="theme-input w-full rounded-lg px-2.5 py-1.5 text-sm font-bold tabular-nums"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="tx-buyin-cash"
                  className="block text-[11px] font-medium"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {t.tx.buyInCashLabel}
                </label>
                <input
                  id="tx-buyin-cash"
                  type="number"
                  inputMode="decimal"
                  min="0.1"
                  step="any"
                  value={rules.buyInCash}
                  onChange={(e) =>
                    setRules((prev) => ({ ...prev, buyInCash: Number(e.target.value) }))
                  }
                  className="theme-input w-full rounded-lg px-2.5 py-1.5 text-sm font-bold tabular-nums"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="tx-currency"
                  className="block text-[11px] font-medium"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {t.tx.currencyLabel}
                </label>
                <select
                  id="tx-currency"
                  value={rules.currency}
                  onChange={(e) => setRules((prev) => ({ ...prev, currency: e.target.value }))}
                  className="theme-input rounded-lg px-2 py-1.5 text-sm font-bold"
                >
                  {CURRENCY_OPTIONS.map((cur) => (
                    <option key={cur} value={cur}>
                      {cur}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <p className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {t.tx.chipValueHint(rules.buyInChips, rules.buyInCash, rules.currency, perChip)}
            </p>

            <label
              className="inline-flex items-center gap-2 text-xs cursor-pointer select-none pt-0.5"
              style={{ color: 'var(--text-secondary)' }}
            >
              <input
                type="checkbox"
                checked={initialBuyIn}
                onChange={(e) => setInitialBuyIn(e.target.checked)}
                style={{ accentColor: 'var(--accent)' }}
              />
              {t.tx.initialBuyInToggle}
            </label>
          </section>
        </div>

        {/* Players (2–12) */}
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
            {names.map((name, idx) => (
              <div
                key={idx}
                className="theme-subcard flex items-center gap-2 rounded-xl px-3 py-2"
              >
                <span
                  className="shrink-0 h-7 w-7 rounded-lg text-xs font-black inline-flex items-center justify-center tabular-nums"
                  style={{
                    background: 'var(--accent-soft)',
                    color: 'var(--accent)',
                    border: '1px solid var(--border-accent)',
                  }}
                >
                  {idx + 1}
                </span>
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
                {names.length > 2 && (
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
            ))}
          </div>
        </section>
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
          {isSubmitting ? t.starting : t.tx.startTable}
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
