import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { AuthUser, FriendProfile, GameSummary } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.tsx';
import { formatDateTime, formatDuration } from '../lib/time.ts';

interface FriendsModalProps {
  onOpenGame: (gameId: string) => void;
  onPendingCountChange?: (count: number) => void;
  onClose: () => void;
}

export function FriendsModal({
  onOpenGame,
  onPendingCountChange,
  onClose,
}: FriendsModalProps) {
  const { lang, t } = useI18n();
  const [friends, setFriends] = useState<FriendProfile[]>([]);
  const [incoming, setIncoming] = useState<AuthUser[]>([]);
  const [outgoing, setOutgoing] = useState<AuthUser[]>([]);
  const [targetUsername, setTargetUsername] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [selectedFriend, setSelectedFriend] = useState<{
    id: string;
    username: string;
    displayName: string;
  } | null>(null);
  const [friendGames, setFriendGames] = useState<GameSummary[]>([]);
  const [loadingGames, setLoadingGames] = useState(false);

  const loadFriends = useCallback(async () => {
    try {
      const res = await api.listFriends();
      setFriends(res.friends);
      setIncoming(res.incoming);
      setOutgoing(res.outgoing);
      onPendingCountChange?.(res.incoming.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load friends.');
    } finally {
      setIsLoading(false);
    }
  }, [onPendingCountChange]);

  useEffect(() => {
    void loadFriends();
  }, [loadFriends]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  async function handleAddFriend(e: FormEvent) {
    e.preventDefault();
    const trimmed = targetUsername.trim();
    if (!trimmed || isBusy) return;
    setIsBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.sendFriendRequest(trimmed);
      setFriends(res.friends);
      setIncoming(res.incoming);
      setOutgoing(res.outgoing);
      onPendingCountChange?.(res.incoming.length);
      setTargetUsername('');
      setNotice(res.autoAccepted ? t.friendAutoAcceptedNotice : t.friendReqSentNotice);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send request.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleRespond(requesterId: string, action: 'accept' | 'decline') {
    setIsBusy(true);
    setError(null);
    try {
      const res = await api.respondFriendRequest(requesterId, action);
      setFriends(res.friends);
      setIncoming(res.incoming);
      setOutgoing(res.outgoing);
      onPendingCountChange?.(res.incoming.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update request.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleRemove(userId: string) {
    setIsBusy(true);
    setError(null);
    try {
      const res = await api.removeFriend(userId);
      setFriends(res.friends);
      setIncoming(res.incoming);
      setOutgoing(res.outgoing);
      onPendingCountChange?.(res.incoming.length);
      if (selectedFriend?.id === userId) {
        setSelectedFriend(null);
        setFriendGames([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove friend.');
    } finally {
      setIsBusy(false);
    }
  }

  async function openFriendGames(friend: FriendProfile) {
    setSelectedFriend({
      id: friend.id,
      username: friend.username,
      displayName: friend.displayName,
    });
    setLoadingGames(true);
    setError(null);
    try {
      const res = await api.getFriendGames(friend.id);
      setFriendGames(res.games);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load friend games.');
    } finally {
      setLoadingGames(false);
    }
  }

  const activeGames = friendGames.filter((g) => g.status === 'active');
  const endedGames = friendGames.filter((g) => g.status === 'ended');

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
        className="theme-panel w-full max-w-xl overflow-hidden flex flex-col max-h-[88vh]"
      >
        {/* Header */}
        <div
          className="flex items-center justify-between gap-2 px-5 py-4"
          style={{
            borderBottom: '1px solid var(--border-panel)',
            background: 'var(--surface-footer)',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            {selectedFriend ? (
              <button
                type="button"
                onClick={() => {
                  setSelectedFriend(null);
                  setFriendGames([]);
                }}
                className="theme-btn-secondary inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                {t.backToFriends}
              </button>
            ) : (
              <Users className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
            )}
            <h2
              className="font-display text-base font-bold truncate"
              style={{ color: 'var(--text-primary)' }}
            >
              {selectedFriend ? selectedFriend.displayName : t.friendsTitle}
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

        {/* Body */}
        <div className="p-5 space-y-5 overflow-y-auto overscroll-contain">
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

          {selectedFriend ? (
            loadingGames ? (
              <p className="text-sm text-center py-6" style={{ color: 'var(--text-muted)' }}>
                {t.loading}
              </p>
            ) : friendGames.length === 0 ? (
              <p className="text-sm text-center py-6" style={{ color: 'var(--text-muted)' }}>
                {t.noFriendGames}
              </p>
            ) : (
              <div className="space-y-4">
                {activeGames.length > 0 && (
                  <section className="space-y-2">
                    <h3
                      className="text-xs font-bold uppercase tracking-wider"
                      style={{ color: 'var(--accent)' }}
                    >
                      {t.friendCurrentGames} ({activeGames.length})
                    </h3>
                    <div className="space-y-2">
                      {activeGames.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => {
                            onOpenGame(g.id);
                            onClose();
                          }}
                          className="theme-subcard w-full rounded-xl p-3 flex items-center justify-between gap-3 text-left cursor-pointer hover:opacity-95"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span
                                className="text-sm font-bold truncate"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                {g.title}
                              </span>
                              <span
                                className="rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0"
                                style={{
                                  background: 'var(--accent-soft)',
                                  color: 'var(--accent)',
                                  border: '1px solid var(--border-accent)',
                                }}
                              >
                                {t.statusLive}
                              </span>
                            </div>
                            <div
                              className="text-xs mt-1 flex items-center gap-1.5 flex-wrap tabular-nums"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <span>{t.roundsPlayed(g.roundCount)}</span>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {t.startedAtLabel} {formatDateTime(g.startedAt, lang)}
                              </span>
                            </div>
                          </div>
                          <ArrowRight className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {endedGames.length > 0 && (
                  <section className="space-y-2">
                    <h3
                      className="text-xs font-bold uppercase tracking-wider"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {t.friendPastRecords} ({endedGames.length})
                    </h3>
                    <div className="space-y-2">
                      {endedGames.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => {
                            onOpenGame(g.id);
                            onClose();
                          }}
                          className="theme-subcard w-full rounded-xl p-3 flex items-center justify-between gap-3 text-left cursor-pointer hover:opacity-95"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span
                                className="text-sm font-bold truncate"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                {g.title}
                              </span>
                              <span
                                className="rounded-full px-2 py-0.5 text-[10px] font-medium shrink-0"
                                style={{
                                  background: 'var(--surface-control)',
                                  color: 'var(--text-muted)',
                                  border: '1px solid var(--border-subtle)',
                                }}
                              >
                                {t.statusEnded}
                              </span>
                            </div>
                            <div
                              className="text-xs mt-1 flex items-center gap-1.5 flex-wrap tabular-nums"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <span>{t.roundsPlayed(g.roundCount)}</span>
                              <span>·</span>
                              <span>
                                {formatDateTime(g.startedAt, lang)} →{' '}
                                {formatDateTime(g.endedAt, lang)}
                              </span>
                              {g.endedAt && (
                                <>
                                  <span>·</span>
                                  <span>{formatDuration(g.startedAt, g.endedAt, lang)}</span>
                                </>
                              )}
                            </div>
                          </div>
                          <ArrowRight className="w-4 h-4 shrink-0 opacity-70" />
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )
          ) : (
            <>
              {/* Add Friend Form */}
              <form onSubmit={handleAddFriend} className="flex items-center gap-2">
                <input
                  type="text"
                  value={targetUsername}
                  onChange={(e) => setTargetUsername(e.target.value)}
                  placeholder={t.addFriendPlaceholder}
                  disabled={isBusy}
                  className="theme-input flex-1 min-w-0 rounded-xl px-3.5 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={isBusy || !targetUsername.trim()}
                  className="theme-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  {t.addFriendBtn}
                </button>
              </form>

              {isLoading ? (
                <p className="text-sm text-center py-6" style={{ color: 'var(--text-muted)' }}>
                  {t.loading}
                </p>
              ) : (
                <>
                  {/* Incoming Requests */}
                  {incoming.length > 0 && (
                    <section className="space-y-2">
                      <h3
                        className="text-xs font-bold uppercase tracking-wider"
                        style={{ color: 'var(--accent)' }}
                      >
                        {t.incomingRequestsTitle} ({incoming.length})
                      </h3>
                      <div className="space-y-2">
                        {incoming.map((req) => (
                          <div
                            key={req.id}
                            className="theme-subcard rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div
                                className="text-sm font-bold truncate"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                {req.displayName}
                              </div>
                              <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                                @{req.username}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleRespond(req.id, 'accept')}
                                className="theme-btn-primary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                                {t.acceptBtn}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleRespond(req.id, 'decline')}
                                className="theme-btn-secondary rounded-lg px-2.5 py-1 text-xs cursor-pointer"
                              >
                                {t.declineBtn}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Friends List */}
                  <section className="space-y-2">
                    <h3
                      className="text-xs font-bold uppercase tracking-wider"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {t.friendsTitle} ({friends.length})
                    </h3>
                    {friends.length === 0 ? (
                      <div
                        className="rounded-xl px-4 py-6 text-center text-xs"
                        style={{
                          border: '1px dashed var(--border-panel)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {t.noFriendsYet}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {friends.map((friend) => (
                          <div
                            key={friend.id}
                            className="theme-subcard rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2"
                          >
                            <button
                              type="button"
                              onClick={() => void openFriendGames(friend)}
                              className="flex-1 min-w-0 text-left cursor-pointer"
                            >
                              <div className="flex items-center gap-2">
                                <span
                                  className="text-sm font-bold truncate"
                                  style={{ color: 'var(--text-primary)' }}
                                >
                                  {friend.displayName}
                                </span>
                                {friend.activeGameCount > 0 && (
                                  <span
                                    className="rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0"
                                    style={{
                                      background: 'var(--accent-soft)',
                                      color: 'var(--accent)',
                                      border: '1px solid var(--border-accent)',
                                    }}
                                  >
                                    {t.liveGamesCount(friend.activeGameCount)}
                                  </span>
                                )}
                              </div>
                              <div
                                className="text-xs mt-0.5 truncate"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                @{friend.username} · {t.totalGamesCount(friend.totalGameCount)}
                              </div>
                            </button>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => void openFriendGames(friend)}
                                className="theme-btn-secondary rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer"
                              >
                                <ArrowRight className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleRemove(friend.id)}
                                className="rounded-lg p-1.5 opacity-60 hover:opacity-100 cursor-pointer"
                                style={{ color: 'var(--danger-text)' }}
                                title={t.removeFriendBtn}
                                aria-label={t.removeFriendBtn}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Outgoing Requests */}
                  {outgoing.length > 0 && (
                    <section className="space-y-2">
                      <h3
                        className="text-xs font-bold uppercase tracking-wider"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {t.outgoingRequestsTitle} ({outgoing.length})
                      </h3>
                      <div className="space-y-1.5">
                        {outgoing.map((out) => (
                          <div
                            key={out.id}
                            className="theme-subcard rounded-xl px-3.5 py-2 flex items-center justify-between gap-2 text-xs"
                          >
                            <span style={{ color: 'var(--text-secondary)' }}>
                              {out.displayName} (@{out.username})
                            </span>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleRemove(out.id)}
                              className="opacity-70 hover:opacity-100 cursor-pointer"
                              style={{ color: 'var(--danger-text)' }}
                            >
                              {t.cancel}
                            </button>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
