import { Flame, HardDrive, Plus, Scale, Trash2, Users, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { CreateGameInput, MultiplierRules } from '../../shared/types.ts';
import { DEFAULT_RULES, getLastManTieRule, getScoringMode, validateRules } from '../../shared/scoring.ts';
import { getSeatSuit } from '../lib/suits.ts';
import { useI18n } from '../lib/i18n.tsx';

interface NewGameModalProps {
  mode: 'card' | 'modal';
  isLocalMode?: boolean;
  isSubmitting: boolean;
  onCreate: (input: CreateGameInput) => Promise<void>;
  onCancel?: () => void;
}

export function NewGameModal({
  mode,
  isLocalMode = false,
  isSubmitting,
  onCreate,
  onCancel,
}: NewGameModalProps) {
  const { t } = useI18n();
  const [title, setTitle] = useState(t.defaultGameTitle);
  const [playerNames, setPlayerNames] = useState<string[]>([
    t.defaultPlayerName(1),
    t.defaultPlayerName(2),
    t.defaultPlayerName(3),
    t.defaultPlayerName(4),
  ]);
  const [rules, setRules] = useState<MultiplierRules>({ ...DEFAULT_RULES });
  const [error, setError] = useState<string | null>(null);

  function updatePlayerName(index: number, value: string) {
    setPlayerNames((prev) => prev.map((name, i) => (i === index ? value : name)));
  }

  function addPlayerSlot() {
    if (playerNames.length >= 12) return;
    setPlayerNames((prev) => [...prev, t.defaultPlayerName(prev.length + 1)]);
  }

  function removePlayerSlot(index: number) {
    if (playerNames.length <= 4) return;
    setPlayerNames((prev) => prev.filter((_, i) => i !== index));
  }

  function setDoubleAt(value: number) {
    const clamped = Math.max(2, Math.min(13, Math.floor(value) || 2));
    setRules((prev) => ({
      ...prev,
      doubleAt: clamped,
      tripleAt:
        prev.tripleAt === null
          ? null
          : clamped >= 13
            ? null
            : Math.max(clamped + 1, prev.tripleAt),
    }));
  }

  function setTripleAt(value: number) {
    const minTriple = Math.min(13, rules.doubleAt + 1);
    const clamped = Math.max(minTriple, Math.min(13, Math.floor(value) || minTriple));
    setRules((prev) => ({ ...prev, tripleAt: clamped }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const validationErr = validateRules(rules);
    if (validationErr) {
      setError(validationErr);
      return;
    }
    setError(null);
    await onCreate({
      title: title.trim() || t.defaultGameTitle,
      playerNames: playerNames.map((n, i) => n.trim() || t.defaultPlayerName(i + 1)),
      rules,
    });
  }

  const isCard = mode === 'card';

  const content = (
    <form
      onSubmit={handleSubmit}
      className={
        isCard
          ? 'theme-panel w-full max-w-4xl'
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
            <span>{t.newGameTitle}</span>
            <span className="text-xs tracking-widest opacity-85">
              <span className="suit-dark">♠</span>
              <span className="suit-red">♥</span>
              <span className="suit-dark">♣</span>
              <span className="suit-red">♦</span>
            </span>
          </h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            {t.newGameSubtitle}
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
            : 'p-5 sm:p-6 space-y-6 flex-1 min-h-0 overflow-y-auto overscroll-contain'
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

        <div className="space-y-6">
        <div>
          <label
            htmlFor="game-title"
            className="block text-xs font-semibold uppercase tracking-wider mb-2"
            style={{ color: 'var(--text-secondary)' }}
          >
            {t.tableNameLabel}
          </label>
          <input
            id="game-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={60}
            placeholder={t.tableNamePlaceholder}
            className="theme-input w-full rounded-xl px-3.5 py-2.5 text-sm"
          />
        </div>

        {/* Scoring Mode */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Scale className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            <h3
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-primary)' }}
            >
              {t.scoringModeSection}
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(
              [
                {
                  id: 'place_winning' as const,
                  title: t.scoringModePlaceWinning,
                  desc: t.scoringModePlaceWinningDesc,
                },
                {
                  id: 'last_man_losing' as const,
                  title: t.scoringModeLastMan,
                  desc: t.scoringModeLastManDesc,
                },
              ]
            ).map((option) => {
              const isSelected = getScoringMode(rules) === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() =>
                    setRules((prev) => ({
                      ...prev,
                      scoringMode: option.id,
                      ...(option.id === 'last_man_losing' && !prev.lastManTieRule
                        ? { lastManTieRule: 'draw_card' }
                        : {}),
                    }))
                  }
                  className="rounded-xl px-3.5 py-2.5 text-left transition-colors cursor-pointer"
                  style={{
                    background: isSelected ? 'var(--accent-soft)' : 'var(--surface-subtle)',
                    border: isSelected
                      ? '1px solid var(--border-accent)'
                      : '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <div className="text-xs font-bold">{option.title}</div>
                  <div className="text-[11px] mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>
                    {option.desc}
                  </div>
                </button>
              );
            })}
          </div>

          {getScoringMode(rules) === 'last_man_losing' && (
            <div
              className="theme-subcard rounded-xl p-3 space-y-2 ml-2 sm:ml-4"
              style={{ borderLeft: '3px solid var(--border-accent)' }}
            >
              <div
                className="text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--accent)' }}
              >
                {t.lastManTieRuleSection}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(
                  [
                    {
                      id: 'draw_card' as const,
                      title: t.lastManTieDraw,
                      desc: t.lastManTieDrawDesc,
                    },
                    {
                      id: 'all_tied' as const,
                      title: t.lastManTieAll,
                      desc: t.lastManTieAllDesc,
                    },
                  ]
                ).map((branch) => {
                  const isBranchSelected = getLastManTieRule(rules) === branch.id;
                  return (
                    <button
                      key={branch.id}
                      type="button"
                      onClick={() =>
                        setRules((prev) => ({ ...prev, lastManTieRule: branch.id }))
                      }
                      className="rounded-lg px-3 py-2 text-left transition-colors cursor-pointer"
                      style={{
                        background: isBranchSelected
                          ? 'var(--accent-soft)'
                          : 'var(--surface-input)',
                        border: isBranchSelected
                          ? '1px solid var(--border-accent)'
                          : '1px solid var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <div className="text-xs font-bold">{branch.title}</div>
                      <div
                        className="text-[10px] mt-0.5 leading-snug"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {branch.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Multiplier Rules */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Flame className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              <h3
                className="text-xs font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-primary)' }}
              >
                {t.multiplierSection}
              </h3>
            </div>
            <label
              className="inline-flex items-center gap-2 text-xs cursor-pointer select-none"
              style={{ color: 'var(--text-secondary)' }}
            >
              <input
                type="checkbox"
                checked={rules.enabled}
                onChange={(e) => setRules((prev) => ({ ...prev, enabled: e.target.checked }))}
                className="rounded"
                style={{ accentColor: 'var(--accent)' }}
              />
              {t.enableMultipliers}
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {t.rulePresets.map((preset) => {
              const isSelected =
                preset.rules.enabled === rules.enabled &&
                (!rules.enabled ||
                  (preset.rules.doubleAt === rules.doubleAt &&
                    preset.rules.tripleAt === rules.tripleAt));
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() =>
                    setRules((prev) => ({
                      ...preset.rules,
                      scoringMode: getScoringMode(prev),
                      lastManTieRule: getLastManTieRule(prev),
                    }))
                  }
                  className="rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer"
                  style={{
                    background: isSelected ? 'var(--accent-soft)' : 'var(--surface-subtle)',
                    border: isSelected
                      ? '1px solid var(--border-accent)'
                      : '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <div className="text-xs font-semibold">{preset.label}</div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {preset.sublabel}
                  </div>
                </button>
              );
            })}
          </div>

          {rules.enabled && (
            <div className="theme-subcard grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl p-4">
              <div>
                <label
                  htmlFor="double-at"
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: 'var(--accent)' }}
                >
                  {t.doubleAtLabel}
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDoubleAt(rules.doubleAt - 1)}
                    className="theme-btn-secondary h-9 w-9 rounded-lg font-bold cursor-pointer"
                  >
                    −
                  </button>
                  <input
                    id="double-at"
                    type="number"
                    min={2}
                    max={13}
                    value={rules.doubleAt}
                    onChange={(e) => setDoubleAt(Number(e.target.value))}
                    className="theme-input h-9 w-20 text-center rounded-lg font-bold tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => setDoubleAt(rules.doubleAt + 1)}
                    className="theme-btn-secondary h-9 w-9 rounded-lg font-bold cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="triple-at"
                    className="text-xs font-medium"
                    style={{ color: 'var(--suit-red)' }}
                  >
                    {t.tripleAtLabel}
                  </label>
                  <label
                    className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer select-none"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <input
                      type="checkbox"
                      disabled={rules.doubleAt >= 13}
                      checked={rules.tripleAt !== null}
                      onChange={(e) =>
                        setRules((prev) => ({
                          ...prev,
                          tripleAt: e.target.checked
                            ? Math.min(13, Math.max(prev.doubleAt + 1, 13))
                            : null,
                        }))
                      }
                      style={{ accentColor: 'var(--suit-red)' }}
                    />
                    {t.tripleOn}
                  </label>
                </div>
                {rules.tripleAt !== null ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTripleAt(rules.tripleAt! - 1)}
                      className="theme-pill-triple h-9 w-9 rounded-lg font-bold cursor-pointer"
                    >
                      −
                    </button>
                    <input
                      id="triple-at"
                      type="number"
                      min={Math.min(13, rules.doubleAt + 1)}
                      max={13}
                      value={rules.tripleAt}
                      onChange={(e) => setTripleAt(Number(e.target.value))}
                      className="theme-input h-9 w-20 text-center rounded-lg font-bold tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => setTripleAt(rules.tripleAt! + 1)}
                      className="theme-pill-triple h-9 w-9 rounded-lg font-bold cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                ) : (
                  <div className="h-9 flex items-center text-xs" style={{ color: 'var(--text-muted)' }}>
                    {t.tripleDisabledHint}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        </div>

        {/* Players List */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              <h3
                className="text-xs font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-primary)' }}
              >
                {t.playersSection(playerNames.length)}
              </h3>
            </div>
            <button
              type="button"
              onClick={addPlayerSlot}
              disabled={playerNames.length >= 12}
              className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium disabled:opacity-40 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              {t.addPlayerBtn}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {playerNames.map((name, idx) => {
              const suit = idx < 4 ? getSeatSuit(idx) : null;
              return (
                <div
                  key={idx}
                  className="theme-subcard flex items-center gap-2 rounded-xl px-3 py-2"
                >
                  <span
                    className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase inline-flex items-center gap-1"
                    style={{
                      background: 'var(--accent-soft)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-panel)',
                    }}
                  >
                    {idx < 4 && suit ? (
                      <>
                        <span>{t.seatLabel(idx + 1)}</span>
                        <span className={suit.isRed ? 'suit-red' : 'suit-dark'}>
                          {suit.symbol}
                        </span>
                      </>
                    ) : (
                      t.benchTag
                    )}
                  </span>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => updatePlayerName(idx, e.target.value)}
                    maxLength={24}
                    placeholder={t.defaultPlayerName(idx + 1)}
                    className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none"
                    style={{ color: 'var(--text-primary)' }}
                  />
                  {playerNames.length > 4 && (
                    <button
                      type="button"
                      onClick={() => removePlayerSlot(idx)}
                      className="opacity-55 hover:opacity-100 p-1 cursor-pointer"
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
            {t.benchNote}
          </p>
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
          className="theme-btn-primary rounded-xl disabled:opacity-60 px-5 py-2 text-sm font-bold transition-colors cursor-pointer"
        >
          {isSubmitting ? t.starting : t.startGame}
        </button>
      </div>
    </form>
  );

  if (mode === 'modal') {
    return (
      <div className="theme-backdrop fixed inset-0 z-50 backdrop-blur-sm flex items-center justify-center p-4">
        {content}
      </div>
    );
  }

  return <div className="flex justify-center py-2 sm:py-4">{content}</div>;
}
