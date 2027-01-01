import { Check, Copy, KeyRound, Shield, ShieldOff, Sparkles, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AdminUserRecord } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { useAuth } from '../lib/auth.tsx';
import { useI18n } from '../lib/i18n.tsx';
import { formatDateTime } from '../lib/time.ts';

interface AdminModalProps {
  onGamesReset?: () => void;
  onClose: () => void;
}

function generateTempPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let result = '';
  for (let i = 0; i < 10; i++) {
    result += chars[Math.floor(Math.random() * chars.length)];
  }
  return result;
}

export function AdminModal({ onGamesReset, onClose }: AdminModalProps) {
  const { user: currentUser } = useAuth();
  const { lang, t } = useI18n();
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [copiedPw, setCopiedPw] = useState(false);
  const [confirmResetGames, setConfirmResetGames] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await api.adminListUsers();
        if (!active) return;
        setUsers(res.users);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load users.');
      } finally {
        if (active) setIsLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const filtered = users.filter((u) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      u.username.toLowerCase().includes(q) ||
      u.displayName.toLowerCase().includes(q)
    );
  });

  async function handleResetPassword(target: AdminUserRecord) {
    if (newPassword.length < 6) {
      setError(t.passwordPlaceholder);
      return;
    }
    setIsBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.adminResetPassword(target.id, newPassword);
      setUsers(res.users);
      setNotice(t.adminPwResetSuccess(target.username));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset password.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleToggleRole(target: AdminUserRecord) {
    setIsBusy(true);
    setError(null);
    try {
      const res = await api.adminSetRole(target.id, !target.isAdmin);
      setUsers(res.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update role.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleResetAllGames() {
    setIsBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.adminResetGames();
      setUsers(res.users);
      setConfirmResetGames(false);
      setNotice(t.adminResetGamesSuccess(res.deletedGames ?? 0));
      onGamesReset?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset games.');
    } finally {
      setIsBusy(false);
    }
  }

  async function copyPassword() {
    if (!newPassword) return;
    try {
      await navigator.clipboard.writeText(newPassword);
      setCopiedPw(true);
      window.setTimeout(() => setCopiedPw(false), 1500);
    } catch {
      // Ignore clipboard failures.
    }
  }

  return (
    <div
      className="theme-backdrop fixed inset-0 z-50 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="theme-panel w-full max-w-2xl overflow-hidden flex flex-col max-h-[88vh]"
      >
        <div
          className="flex items-center justify-between gap-2 px-5 py-4"
          style={{
            borderBottom: '1px solid var(--border-panel)',
            background: 'var(--surface-footer)',
          }}
        >
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            <h2
              className="font-display text-base font-bold"
              style={{ color: 'var(--text-primary)' }}
            >
              {t.adminTitle} ({users.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 opacity-70 hover:opacity-100 cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
            aria-label={t.close}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {error && (
            <div className="theme-danger-box rounded-xl px-3.5 py-2 text-xs">{error}</div>
          )}
          {notice && (
            <div
              className="rounded-xl px-3.5 py-2 text-xs font-medium"
              style={{
                background: 'var(--accent-soft)',
                color: 'var(--accent)',
                border: '1px solid var(--border-accent)',
              }}
            >
              {notice}
            </div>
          )}

          {/* Danger zone: Reset Upstash test games only */}
          <div className="theme-danger-box rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="text-xs font-bold flex items-center gap-1.5">
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                {t.adminResetGamesTitle}
              </div>
              <p className="text-[11px] opacity-85 leading-snug">
                {t.adminResetGamesDesc}
              </p>
            </div>
            {confirmResetGames ? (
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[11px] font-semibold">{t.adminResetGamesConfirm}</span>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleResetAllGames()}
                  className="rounded-lg bg-rose-600 hover:bg-rose-500 px-2.5 py-1 text-xs font-bold text-white cursor-pointer disabled:opacity-40"
                >
                  {t.yes}
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setConfirmResetGames(false)}
                  className="theme-btn-secondary rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer"
                >
                  {t.no}
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setConfirmResetGames(true)}
                className="shrink-0 rounded-lg bg-rose-600 hover:bg-rose-500 px-3 py-1.5 text-xs font-bold text-white cursor-pointer disabled:opacity-40"
              >
                {t.adminResetGamesBtn}
              </button>
            )}
          </div>

          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.adminSearchPlaceholder}
            className="theme-input w-full rounded-xl px-3.5 py-2 text-sm"
          />

          {isLoading ? (
            <p className="text-sm text-center py-6" style={{ color: 'var(--text-muted)' }}>
              {t.loading}
            </p>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-center py-6" style={{ color: 'var(--text-muted)' }}>
              {t.adminNoUsers}
            </p>
          ) : (
            <div className="space-y-2.5">
              {filtered.map((u) => {
                const isSelf = u.id === currentUser?.id;
                const isResetOpen = resetTargetId === u.id;

                return (
                  <div key={u.id} className="theme-subcard rounded-xl p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className="text-sm font-bold truncate"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {u.displayName}
                          </span>
                          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                            @{u.username}
                          </span>
                          {u.isAdmin && (
                            <span
                              className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                              style={{
                                background: 'var(--accent-soft)',
                                color: 'var(--accent)',
                                border: '1px solid var(--border-accent)',
                              }}
                            >
                              {t.adminBadge}
                            </span>
                          )}
                        </div>
                        <div
                          className="text-[11px] mt-0.5 tabular-nums"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {t.adminHostedCount(u.hostedGamesCount)} ·{' '}
                          {t.adminJoinedAt(formatDateTime(u.createdAt, lang))}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setResetTargetId(isResetOpen ? null : u.id);
                            setNewPassword('');
                            setCopiedPw(false);
                            setError(null);
                          }}
                          className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                          {t.adminResetPwBtn}
                        </button>

                        {!isSelf && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleRole(u)}
                            className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs cursor-pointer disabled:opacity-40"
                            title={u.isAdmin ? t.adminDemoteBtn : t.adminPromoteBtn}
                          >
                            {u.isAdmin ? (
                              <ShieldOff className="w-3.5 h-3.5" style={{ color: 'var(--danger-text)' }} />
                            ) : (
                              <Shield className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    {isResetOpen && (
                      <div
                        className="rounded-lg p-3 space-y-2"
                        style={{
                          background: 'var(--surface-input)',
                          border: '1px solid var(--border-subtle)',
                        }}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            placeholder={t.adminNewPwPlaceholder}
                            className="theme-input flex-1 min-w-[160px] rounded-lg px-3 py-1.5 text-xs font-mono"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              setNewPassword(generateTempPassword());
                              setCopiedPw(false);
                            }}
                            className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                          >
                            <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                            {t.adminGeneratePw}
                          </button>
                          <button
                            type="button"
                            disabled={!newPassword}
                            onClick={() => void copyPassword()}
                            className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs cursor-pointer disabled:opacity-40"
                            title={t.adminCopyPw}
                          >
                            {copiedPw ? (
                              <Check className="w-3.5 h-3.5" style={{ color: 'var(--winner-text)' }} />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy || newPassword.length < 6}
                            onClick={() => void handleResetPassword(u)}
                            className="theme-btn-primary rounded-lg px-3 py-1.5 text-xs font-bold disabled:opacity-40 cursor-pointer"
                          >
                            {t.save}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
