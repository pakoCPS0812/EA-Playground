import { getMahjongPayoutTable, type MahjongRules } from '../../shared/mahjong.ts';
import { useI18n } from '../lib/i18n.tsx';

interface MahjongPayoutPreviewProps {
  rules: MahjongRules;
  compact?: boolean;
}

export function MahjongPayoutPreview({ rules, compact = false }: MahjongPayoutPreviewProps) {
  const { t } = useI18n();
  const rows = getMahjongPayoutTable(rules);

  return (
    <div
      className="rounded-xl overflow-hidden"
      style={{
        border: '1px solid var(--border-subtle)',
        background: 'var(--surface-input)',
      }}
    >
      <div
        className="px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-bold"
        style={{
          background: 'var(--surface-footer)',
          borderBottom: '1px solid var(--border-subtle)',
          color: 'var(--accent)',
        }}
      >
        <span>{t.mj.payoutPreviewTitle}</span>
        <span className="tabular-nums opacity-85">
          {rules.minFan}–{rules.maxFan}
        </span>
      </div>

      <div>
        <table className="w-full table-fixed border-collapse text-xs tabular-nums">
          <thead
            style={{
              background: 'var(--surface-control)',
              borderBottom: '1px solid var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            <tr>
              <th className="w-[30%] px-2.5 py-1.5 text-left font-semibold">{t.mj.colFan}</th>
              <th className="w-[32%] px-2 py-1.5 text-right font-semibold">{t.mj.colDiscard}</th>
              <th className="w-[38%] px-2.5 py-1.5 text-right font-semibold">{t.mj.colSelfDraw}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.fan}
                style={{
                  borderTop: '1px solid var(--border-subtle)',
                  background: row.isStart ? 'var(--accent-soft)' : undefined,
                }}
              >
                <td className={compact ? 'px-2.5 py-1.5 text-left' : 'px-2.5 py-2 text-left'}>
                  <div className="flex items-center gap-1 flex-wrap">
                    <span className="font-bold" style={{ color: 'var(--text-primary)' }}>
                      {t.mj.fanUnit(row.fan)}
                    </span>
                    {row.isStart && (
                      <span
                        className="rounded-full px-1.5 text-[9px] font-bold leading-tight"
                        style={{
                          background: 'var(--surface-control)',
                          color: 'var(--accent)',
                          border: '1px solid var(--border-accent)',
                        }}
                      >
                        {t.mj.startBadge}
                      </span>
                    )}
                    {row.isLimit && (
                      <span className="theme-pill-triple rounded-full px-1.5 text-[9px] font-bold leading-tight">
                        {t.mj.limitBadge}
                      </span>
                    )}
                  </div>
                </td>

                <td
                  className={
                    compact ? 'px-2 py-1.5 text-right align-middle' : 'px-2 py-2 text-right align-middle'
                  }
                >
                  <div className="font-extrabold" style={{ color: 'var(--text-primary)' }}>
                    {row.discardWin}
                  </div>
                  {rules.shooterRule === 'half_shooter' && (
                    <div className="text-[10px] leading-tight" style={{ color: 'var(--text-muted)' }}>
                      {t.mj.halfShooterBreakdown(row.discardShooterPays, row.discardOtherPays)}
                    </div>
                  )}
                </td>

                <td
                  className={
                    compact
                      ? 'px-2.5 py-1.5 text-right align-middle'
                      : 'px-2.5 py-2 text-right align-middle'
                  }
                >
                  <span style={{ color: 'var(--text-secondary)' }}>{row.selfDrawEachPays}</span>
                  <span className="mx-1 opacity-55">→</span>
                  <span className="font-extrabold" style={{ color: 'var(--winner-text)' }}>
                    {row.selfDrawWin}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
