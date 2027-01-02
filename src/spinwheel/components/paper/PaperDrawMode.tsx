import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Database,
  Eye,
  KeyRound,
  Link2,
  LogOut,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { RevealedPairing } from '../../../../shared/spinwheel/paperSession';
import type { WheelEntry } from '../../../../shared/spinwheel/wheel';
import { usePaperSession } from '../../hooks/usePaperSession';
import {
  buildPaperInviteUrl,
  fetchPaperSession,
} from '../../lib/paperSessionClient';
import { generateQrSvgDataUrl } from '../../lib/qrSvg';
import { FoldedPaperSlip } from './FoldedPaperSlip';
import { PaperBowlPhysics } from './PaperBowlPhysics';

interface PaperDrawModeProps {
  wheelEntries: WheelEntry[];
  wheelTitle: string;
  onArchivePairingsToDb?: (
    title: string,
    pairings: RevealedPairing[]
  ) => Promise<void>;
}

export function PaperDrawMode({
  wheelEntries,
  wheelTitle,
  onArchivePairingsToDb,
}: PaperDrawModeProps) {
  const session = usePaperSession();

  // Entry gate state
  const [joinCode, setJoinCode] = useState(session.activeCode ?? '');
  const [joinName, setJoinName] = useState('');
  const [unclaimedPreview, setUnclaimedPreview] = useState<
    Array<{ id: string; name: string }>
  >([]);
  const [hostTab, setHostTab] = useState<'create' | 'login'>('create');
  const [createTitle, setCreateTitle] = useState(wheelTitle || '聖誕交換禮物');
  const [hostName, setHostName] = useState('Host');
  const [hostPin, setHostPin] = useState('');
  const [hostParticipates, setHostParticipates] = useState(true);
  const [importWheel, setImportWheel] = useState(wheelEntries.length >= 2);
  const [loginCode, setLoginCode] = useState('');
  const [loginPin, setLoginPin] = useState('');

  // In-session local UI state
  const [newPlayerName, setNewPlayerName] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedBoard, setCopiedBoard] = useState(false);
  const [pickingIndex, setPickingIndex] = useState<number | null>(null);
  const [confirmBoardReveal, setConfirmBoardReveal] = useState(false);
  const [archivedFeedback, setArchivedFeedback] = useState(false);

  // Sync joinCode when URL has ?paper=CODE
  useEffect(() => {
    if (session.activeCode && !joinCode) {
      setJoinCode(session.activeCode);
    }
  }, [session.activeCode, joinCode]);

  // Preview unclaimed pre-added slots when user types a valid 6-char code on the Entry Gate
  useEffect(() => {
    const clean = joinCode.trim().toUpperCase();
    if (session.view || !/^[A-Z0-9]{6}$/.test(clean)) {
      setUnclaimedPreview([]);
      return;
    }
    let cancelled = false;
    fetchPaperSession(clean, null)
      .then((res) => {
        if (cancelled) return;
        setUnclaimedPreview(
          res.view.players
            .filter((p) => !p.claimedDevice)
            .map((p) => ({ id: p.id, name: p.name }))
        );
      })
      .catch(() => {
        if (!cancelled) setUnclaimedPreview([]);
      });
    return () => {
      cancelled = true;
    };
  }, [joinCode, session.view]);

  const view = session.view;
  const inviteUrl = useMemo(
    () => (view ? buildPaperInviteUrl(view.code) : ''),
    [view]
  );
  const qrDataUrl = useMemo(
    () => (inviteUrl ? generateQrSvgDataUrl(inviteUrl, 6) : null),
    [inviteUrl]
  );

  async function copyText(text: string, setFlag: (v: boolean) => void) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setFlag(true);
    window.setTimeout(() => setFlag(false), 1800);
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    const initialPlayerNames = importWheel
      ? wheelEntries
          .map((e) => e.label.trim())
          .filter(
            (name) =>
              Boolean(name) &&
              (!hostParticipates ||
                name.toLowerCase() !== hostName.trim().toLowerCase())
          )
      : [];
    await session.createSession({
      title: createTitle.trim() || '聖誕交換禮物',
      hostName: hostName.trim() || 'Host',
      hostPin: hostPin.trim(),
      hostParticipates,
      initialPlayerNames,
    });
  }

  async function handleHostLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    await session.hostLogin(loginCode, loginPin);
  }

  async function handleJoinSubmit(e: React.FormEvent) {
    e.preventDefault();
    const clean = (view?.code ?? joinCode).trim().toUpperCase();
    if (clean.length !== 6) return;
    if (joinName.trim()) {
      const ok = await session.joinSession({
        code: clean,
        playerName: joinName.trim(),
      });
      if (ok) setJoinName('');
    } else if (!session.view) {
      session.openSession(clean);
    }
  }

  async function handleQuickClaim(playerId: string) {
    const clean = (view?.code ?? joinCode).trim().toUpperCase();
    if (clean.length !== 6) return;
    await session.joinSession({ code: clean, claimPlayerId: playerId });
  }

  async function handleAddPlayerSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newPlayerName.trim();
    if (!trimmed) return;
    const ok = await session.hostAddPlayers([trimmed]);
    if (ok) setNewPlayerName('');
  }

  async function handlePickSlip(slipIndex: number) {
    if (pickingIndex !== null || session.busy) return;
    setPickingIndex(slipIndex);
    try {
      await session.pickSlip(slipIndex);
    } finally {
      setPickingIndex(null);
    }
  }

  async function handleArchivePairings() {
    if (!view?.pairings || !onArchivePairingsToDb) return;
    await onArchivePairingsToDb(view.title, view.pairings);
    setArchivedFeedback(true);
    window.setTimeout(() => setArchivedFeedback(false), 2200);
  }

  /* ======================================================================== */
  /* 1. ENTRY GATE (No active session view yet)                               */
  /* ======================================================================== */
  if (!view) {
    return (
      <div className="space-y-5">
        {/* Top bar: mode description + resume + sound */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-extrabold text-[var(--text-primary)] sm:text-xl">
              Live Folded Paper Draw
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Everyone joins on their own phone, pulls a folded slip from the physics
              bowl, and unfolds together on 3-2-1.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {session.savedCredentials && (
              <button
                type="button"
                onClick={() => session.resumeSaved()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-300 ring-1 ring-cyan-400/35 transition hover:bg-cyan-500/25"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Resume {session.savedCredentials.code}</span>
              </button>
            )}

            <button
              type="button"
              onClick={session.toggleMuted}
              aria-label={session.muted ? 'Unmute sound effects' : 'Mute sound effects'}
              className="glass-subtle inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
            >
              {session.muted ? (
                <VolumeX className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4 text-cyan-400" />
              )}
            </button>
          </div>
        </div>

        {session.error && (
          <div className="rounded-2xl border border-rose-400/40 bg-rose-500/12 px-4 py-3 text-xs text-rose-200">
            {session.error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Join Session Card */}
          <div className="glass-subtle flex flex-col justify-between rounded-2xl p-5">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                <Smartphone className="h-4 w-4 text-cyan-400" />
                <span>Join on Your Phone</span>
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Enter the 6-character code from the Host&apos;s screen or scan their QR code.
              </p>

              <form onSubmit={handleJoinSubmit} className="mt-4 space-y-3">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[var(--text-secondary)] uppercase">
                    Session Code
                  </label>
                  <input
                    type="text"
                    value={joinCode}
                    onChange={(e) =>
                      setJoinCode(
                        e.target.value
                          .toUpperCase()
                          .replace(/[^A-Z0-9]/g, '')
                          .slice(0, 6)
                      )
                    }
                    placeholder="e.g. XMAS26"
                    className="glass-input tabular-metrics w-full rounded-xl px-3.5 py-2.5 text-base font-bold tracking-[0.22em] uppercase"
                  />
                </div>

                {unclaimedPreview.length > 0 && (
                  <div>
                    <div className="mb-1.5 text-[11px] font-semibold text-cyan-300">
                      Tap your name to claim your pre-added slot:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {unclaimedPreview.map((slot) => (
                        <button
                          key={slot.id}
                          type="button"
                          disabled={session.busy}
                          onClick={() => void handleQuickClaim(slot.id)}
                          className="rounded-full bg-cyan-500/15 px-3 py-1 text-xs font-semibold text-cyan-200 ring-1 ring-cyan-400/35 transition hover:bg-cyan-500/25"
                        >
                          {slot.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[var(--text-secondary)] uppercase">
                    Your Name
                  </label>
                  <input
                    type="text"
                    value={joinName}
                    onChange={(e) => setJoinName(e.target.value)}
                    maxLength={24}
                    placeholder="Enter your name..."
                    className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={
                    session.busy ||
                    joinCode.trim().length !== 6 ||
                    !joinName.trim()
                  }
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:brightness-110 disabled:opacity-45"
                >
                  <span>Join Session</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            </div>
          </div>

          {/* Host Setup Card */}
          <div className="glass-subtle rounded-2xl p-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                <Crown className="h-4 w-4 text-amber-400" />
                <span>Host Controls</span>
              </div>

              <div className="glass-subtle inline-flex rounded-xl p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setHostTab('create')}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    hostTab === 'create'
                      ? 'bg-indigo-500 text-white'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Create New
                </button>
                <button
                  type="button"
                  onClick={() => setHostTab('login')}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    hostTab === 'login'
                      ? 'bg-indigo-500 text-white'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Host Re-Login
                </button>
              </div>
            </div>

            {hostTab === 'create' ? (
              <form onSubmit={handleCreateSubmit} className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[var(--text-secondary)] uppercase">
                      Event Title
                    </label>
                    <input
                      type="text"
                      value={createTitle}
                      onChange={(e) => setCreateTitle(e.target.value)}
                      maxLength={60}
                      className="glass-input w-full rounded-xl px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[var(--text-secondary)] uppercase">
                      Host Name
                    </label>
                    <input
                      type="text"
                      value={hostName}
                      onChange={(e) => setHostName(e.target.value)}
                      maxLength={24}
                      className="glass-input w-full rounded-xl px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[var(--text-secondary)] uppercase">
                    Host PIN (4–12 chars)
                  </label>
                  <input
                    type="password"
                    value={hostPin}
                    onChange={(e) => setHostPin(e.target.value)}
                    maxLength={12}
                    placeholder="e.g. 2026"
                    className="glass-input tabular-metrics w-full rounded-xl px-3 py-2 text-sm"
                  />
                </div>

                <div className="space-y-2 pt-1 text-xs text-[var(--text-secondary)]">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={hostParticipates}
                      onChange={(e) => setHostParticipates(e.target.checked)}
                      className="h-4 w-4 rounded accent-indigo-500"
                    />
                    <span>I am also participating in this draw</span>
                  </label>

                  {wheelEntries.length >= 2 && (
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={importWheel}
                        onChange={(e) => setImportWheel(e.target.checked)}
                        className="h-4 w-4 rounded accent-cyan-500"
                      />
                      <span>
                        Import {wheelEntries.length} participants from current wheel
                      </span>
                    </label>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={session.busy || hostPin.trim().length < 4}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-500 via-indigo-500 to-cyan-500 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:brightness-110 disabled:opacity-45"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>Create Folded-Paper Session</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleHostLoginSubmit} className="space-y-3">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[var(--text-secondary)] uppercase">
                    Session Code
                  </label>
                  <input
                    type="text"
                    value={loginCode}
                    onChange={(e) =>
                      setLoginCode(
                        e.target.value
                          .toUpperCase()
                          .replace(/[^A-Z0-9]/g, '')
                          .slice(0, 6)
                      )
                    }
                    placeholder="6-char code"
                    className="glass-input tabular-metrics w-full rounded-xl px-3 py-2 text-sm uppercase"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[var(--text-secondary)] uppercase">
                    Host PIN
                  </label>
                  <input
                    type="password"
                    value={loginPin}
                    onChange={(e) => setLoginPin(e.target.value)}
                    placeholder="Enter your Host PIN"
                    className="glass-input tabular-metrics w-full rounded-xl px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={
                    session.busy ||
                    loginCode.trim().length !== 6 ||
                    loginPin.trim().length < 4
                  }
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-400 disabled:opacity-45"
                >
                  <KeyRound className="h-4 w-4" />
                  <span>Log In as Host</span>
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  /* ======================================================================== */
  /* 2. ACTIVE SESSION HEADER BAR                                             */
  /* ======================================================================== */
  const pickedCount = view.players.filter((p) => p.hasPicked).length;
  const totalCount = view.players.length;
  const unclaimedPlayers = view.players.filter((p) => !p.claimedDevice);
  const mySlip = view.myPlayer
    ? view.slips.find((s) => s.pickedByPlayerId === view.myPlayer?.id) ?? null
    : null;

  return (
    <div className="space-y-5">
      {/* Session Header Strip */}
      <div className="glass-subtle flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="tabular-metrics rounded-xl bg-indigo-500/20 px-2.5 py-1 text-sm font-extrabold tracking-[0.18em] text-indigo-300 ring-1 ring-indigo-400/35">
            {view.code}
          </span>
          <div>
            <div className="font-display text-sm font-bold text-[var(--text-primary)]">
              {view.title}
            </div>
            <div className="flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
              <span className="capitalize">{view.status}</span>
              <span>·</span>
              <span>
                {view.isHost
                  ? 'Host'
                  : view.myPlayer
                    ? `Joined as ${view.myPlayer.name}`
                    : 'Observer'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => void copyText(view.code, setCopiedCode)}
            className="glass-subtle inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)]"
          >
            {copiedCode ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            )}
            <span>{copiedCode ? 'Copied' : 'Code'}</span>
          </button>

          <button
            type="button"
            onClick={() => void copyText(inviteUrl, setCopiedLink)}
            className="glass-subtle inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)]"
          >
            {copiedLink ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Link2 className="h-3.5 w-3.5 text-cyan-400" />
            )}
            <span>{copiedLink ? 'Link Copied' : 'Invite Link'}</span>
          </button>

          <button
            type="button"
            onClick={session.toggleMuted}
            aria-label={session.muted ? 'Unmute sounds' : 'Mute sounds'}
            className="glass-subtle inline-flex h-8 w-8 items-center justify-center rounded-xl text-[var(--text-secondary)]"
          >
            {session.muted ? (
              <VolumeX className="h-3.5 w-3.5" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-cyan-400" />
            )}
          </button>

          <button
            type="button"
            onClick={() => session.refresh()}
            aria-label="Refresh session"
            className="glass-subtle inline-flex h-8 w-8 items-center justify-center rounded-xl text-[var(--text-secondary)]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={session.exitSession}
            className="glass-subtle inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-rose-400"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Exit</span>
          </button>
        </div>
      </div>

      {session.error && (
        <div className="rounded-2xl border border-rose-400/40 bg-rose-500/12 px-4 py-2.5 text-xs text-rose-200">
          {session.error}
        </div>
      )}

      {/* Visitor / Unclaimed Slot Claim Prompt (works in Lobby, Drawing & Revealed!) */}
      {!view.myPlayer && !view.isHost && (
        <div className="glass-subtle rounded-2xl border-cyan-400/35 p-4">
          <div className="text-xs font-bold text-cyan-300">
            {view.status === 'lobby'
              ? 'Join this session to participate'
              : 'Reclaim your reset player slot'}
          </div>
          {unclaimedPlayers.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {unclaimedPlayers.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  disabled={session.busy}
                  onClick={() => void handleQuickClaim(p.id)}
                  className="rounded-full bg-cyan-500/20 px-3 py-1.5 text-xs font-semibold text-cyan-200 ring-1 ring-cyan-400/40 hover:bg-cyan-500/30"
                >
                  Claim: {p.name}
                </button>
              ))}
            </div>
          )}
          {view.status === 'lobby' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!joinName.trim()) return;
                void session.joinSession({ playerName: joinName.trim() });
                setJoinName('');
              }}
              className="mt-3 flex gap-2"
            >
              <input
                type="text"
                value={joinName}
                onChange={(e) => setJoinName(e.target.value)}
                maxLength={24}
                placeholder="Or enter a new name..."
                className="glass-input flex-1 rounded-xl px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={session.busy || !joinName.trim()}
                className="rounded-xl bg-indigo-500 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-400 disabled:opacity-45"
              >
                Join
              </button>
            </form>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* PHASE A: LOBBY                                                       */}
      {/* ==================================================================== */}
      {view.status === 'lobby' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left: QR Code & Invite Card */}
          <div className="glass-subtle flex flex-col items-center justify-center rounded-2xl p-5 text-center lg:col-span-5">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300">
              <QrCode className="h-4 w-4" />
              <span>Scan to Join on Phone</span>
            </div>

            {qrDataUrl ? (
              <div className="mt-3 rounded-2xl bg-white p-3 shadow-xl">
                <img
                  src={qrDataUrl}
                  alt={`QR code to join session ${view.code}`}
                  className="h-44 w-44 sm:h-48 sm:w-48"
                />
              </div>
            ) : (
              <div className="mt-3 rounded-2xl border border-dashed border-[var(--glass-border)] px-6 py-10 text-xs text-[var(--text-muted)]">
                Share the code or invite link below
              </div>
            )}

            <div className="tabular-metrics mt-3 text-2xl font-extrabold tracking-[0.28em] text-[var(--text-primary)]">
              {view.code}
            </div>
            <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
              Server-side secret derangement · Zero self-draws
            </p>
          </div>

          {/* Right: Live Roster + Host Controls */}
          <div className="glass-subtle flex flex-col justify-between rounded-2xl p-5 lg:col-span-7">
            <div>
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
                  <Users className="h-4 w-4 text-indigo-400" />
                  <span>Lobby Roster ({totalCount})</span>
                </div>
                {view.myPlayer && !view.myPlayer.isHost && (
                  <button
                    type="button"
                    disabled={session.busy}
                    onClick={() => void session.leaveSession()}
                    className="text-xs font-medium text-rose-400 hover:underline"
                  >
                    Leave Lobby
                  </button>
                )}
              </div>

              {view.isHost && (
                <form onSubmit={handleAddPlayerSubmit} className="mb-3 flex gap-2">
                  <input
                    type="text"
                    value={newPlayerName}
                    onChange={(e) => setNewPlayerName(e.target.value)}
                    maxLength={24}
                    placeholder="Pre-add participant name..."
                    className="glass-input flex-1 rounded-xl px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={session.busy || !newPlayerName.trim()}
                    className="inline-flex items-center gap-1 rounded-xl bg-indigo-500 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-400 disabled:opacity-45"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add</span>
                  </button>
                </form>
              )}

              <div className="custom-scrollbar max-h-60 space-y-1.5 overflow-y-auto pr-1">
                {view.players.map((p) => (
                  <div
                    key={p.id}
                    className="glass-subtle flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {p.isHost && (
                        <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                      )}
                      <span className="truncate font-semibold text-[var(--text-primary)]">
                        {p.name}
                      </span>
                      {view.myPlayer?.id === p.id && (
                        <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 text-[10px] font-bold text-indigo-300">
                          You
                        </span>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          p.claimedDevice
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {p.claimedDevice ? 'Phone Ready' : 'Unclaimed'}
                      </span>

                      {view.isHost && !p.isHost && (
                        <>
                          {p.claimedDevice && (
                            <button
                              type="button"
                              disabled={session.busy}
                              onClick={() => void session.resetPlayerDevice(p.id)}
                              title="Reset device lock so this player can rejoin on another browser"
                              className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-cyan-500/15 hover:text-cyan-300"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={session.busy}
                            onClick={() => void session.kickPlayer(p.id)}
                            aria-label={`Remove ${p.name}`}
                            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-rose-500/15 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {view.isHost ? (
              <div className="mt-5 border-t border-[var(--glass-border)] pt-4">
                <button
                  type="button"
                  disabled={session.busy || totalCount < 2}
                  onClick={() => void session.startDraw()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-500 via-violet-500 to-cyan-500 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:brightness-110 disabled:opacity-45"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>
                    {totalCount < 2
                      ? 'Need at least 2 players to start'
                      : `Start Folded-Paper Draw (${totalCount} slips)`}
                  </span>
                </button>
              </div>
            ) : (
              <p className="mt-4 text-center text-xs text-[var(--text-secondary)]">
                Waiting for the Host to start the folded-paper draw...
              </p>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* PHASE B: DRAWING BOWL                                                */}
      {/* ==================================================================== */}
      {view.status === 'drawing' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Interactive Bowl or Held Sealed Paper */}
          <div className="glass-subtle flex flex-col items-center justify-center rounded-2xl p-5 lg:col-span-7">
            {view.myPlayer && !view.myPlayer.hasPicked ? (
              <PaperBowlPhysics
                slips={view.slips}
                disabled={session.busy}
                pickingIndex={pickingIndex}
                onPickSlip={(idx) => void handlePickSlip(idx)}
              />
            ) : view.myPlayer && view.myPlayer.hasPicked ? (
              <div className="py-4 text-center">
                <FoldedPaperSlip
                  mode="sealed"
                  tone={mySlip?.tone ?? 'crimson'}
                  foldStyle={mySlip?.foldStyle ?? 'diamond'}
                  ownerName={view.myPlayer.name}
                />
                <p className="mt-4 text-xs text-[var(--text-secondary)]">
                  Your slip is sealed in your hand! Wait for the Host to trigger
                  the synchronized reveal.
                </p>
              </div>
            ) : (
              <div className="py-6 text-center">
                <PaperBowlPhysics
                  slips={view.slips}
                  disabled
                  pickingIndex={null}
                  onPickSlip={() => undefined}
                />
                <p className="mt-3 text-xs text-[var(--text-muted)]">
                  Live bowl preview — players are pulling slips on their phones.
                </p>
              </div>
            )}
          </div>

          {/* Live Pick Progress + Host Controls */}
          <div className="glass-subtle flex flex-col justify-between rounded-2xl p-5 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-secondary)]">
                <span>Slips Pulled</span>
                <span className="tabular-metrics text-cyan-300">
                  {pickedCount} / {totalCount}
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-900/50">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-cyan-400 to-emerald-400 transition-[width] duration-300"
                  style={{
                    width: `${totalCount > 0 ? (pickedCount / totalCount) * 100 : 0}%`,
                  }}
                />
              </div>

              <div className="mt-4 flex flex-wrap gap-1.5">
                {view.players.map((p) => (
                  <span
                    key={p.id}
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                      p.hasPicked
                        ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/35'
                        : 'glass-subtle text-[var(--text-secondary)]'
                    }`}
                  >
                    {p.hasPicked ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : (
                      <span className="h-2 w-2 rounded-full bg-amber-400" />
                    )}
                    <span>{p.name}</span>
                  </span>
                ))}
              </div>
            </div>

            {view.isHost && (
              <div className="mt-5 space-y-2.5 border-t border-[var(--glass-border)] pt-4">
                {pickedCount === totalCount ? (
                  <button
                    type="button"
                    disabled={session.busy}
                    onClick={() => void session.revealNow(false)}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-emerald-500/25 transition hover:brightness-110"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>Reveal Together! (3-2-1)</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={session.busy}
                    onClick={() => void session.revealNow(true)}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-500 to-cyan-500 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:brightness-110"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>
                      Auto-Pick Remaining ({totalCount - pickedCount}) &amp; Reveal
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={session.busy}
                  onClick={() => void session.resetRound()}
                  className="glass-subtle inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Back to Lobby</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* PHASE C: SYNCED 3-2-1 REVEAL & FULL BOARD                            */}
      {/* ==================================================================== */}
      {view.status === 'revealed' && (
        <div className="space-y-5">
          {/* Personal Reveal Stage */}
          <div className="glass-subtle flex flex-col items-center rounded-2xl px-4 py-7 text-center">
            {session.countdownSec > 0 ? (
              <>
                <div className="font-display mb-4 inline-flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-rose-500 to-amber-400 text-3xl font-extrabold text-white shadow-2xl shadow-rose-500/40">
                  {session.countdownSec}
                </div>
                <FoldedPaperSlip
                  mode="sealed"
                  tone={view.myDraw?.tone ?? mySlip?.tone ?? 'crimson'}
                  foldStyle={view.myDraw?.foldStyle ?? mySlip?.foldStyle ?? 'diamond'}
                  ownerName={view.myPlayer?.name}
                  trembling
                />
              </>
            ) : view.myDraw ? (
              <FoldedPaperSlip
                mode="unfold"
                tone={view.myDraw.tone}
                foldStyle={view.myDraw.foldStyle}
                drawerName={view.myPlayer?.name}
                targetName={view.myDraw.targetName}
                unfolded={session.isUnfolded}
              />
            ) : (
              <div className="py-4">
                <ShieldCheck className="mx-auto h-8 w-8 text-emerald-400" />
                <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
                  All players have unfolded their secret papers!
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Individual matches remain private on the server until the Host
                  unlocks the Full Board.
                </p>
              </div>
            )}

            {/* Host Post-Reveal Actions */}
            {view.isHost && (
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                {!view.boardRevealed ? (
                  !confirmBoardReveal ? (
                    <button
                      type="button"
                      disabled={session.busy}
                      onClick={() => setConfirmBoardReveal(true)}
                      className="glass-subtle inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-amber-300 ring-1 ring-amber-400/35 hover:bg-amber-500/15"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Reveal Full Board to Everyone</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={session.busy}
                      onClick={async () => {
                        setConfirmBoardReveal(false);
                        await session.toggleRevealBoard(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 shadow-lg hover:bg-amber-400"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Confirm: Show All Pairings</span>
                    </button>
                  )
                ) : (
                  onArchivePairingsToDb &&
                  view.pairings && (
                    <button
                      type="button"
                      onClick={() => void handleArchivePairings()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/20 px-4 py-2 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-400/40 hover:bg-emerald-500/30"
                    >
                      {archivedFeedback ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Database className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {archivedFeedback
                          ? 'Saved to DB Assets!'
                          : 'Save Pairings to DB Assets'}
                      </span>
                    </button>
                  )
                )}

                <button
                  type="button"
                  disabled={session.busy}
                  onClick={() => {
                    setConfirmBoardReveal(false);
                    void session.resetRound();
                  }}
                  className="glass-subtle inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-indigo-400/50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>New Round (Keep Players)</span>
                </button>
              </div>
            )}
          </div>

          {/* Full Pairings Board (only sent by server once boardRevealed === true) */}
          {view.boardRevealed && view.pairings && (
            <div className="glass-subtle rounded-2xl p-5">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-emerald-400 uppercase">
                  <ShieldCheck className="h-4 w-4" />
                  <span>Full Pairings Board ({view.pairings.length})</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void copyText(
                      view.pairings!
                        .map((p, i) => `${i + 1}. ${p.drawerName} -> ${p.targetName}`)
                        .join('\n'),
                      setCopiedBoard
                    )
                  }
                  className="glass-subtle inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-[var(--text-primary)]"
                >
                  {copiedBoard ? (
                    <Check className="h-3 w-3 text-emerald-400" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>{copiedBoard ? 'Copied' : 'Copy All'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {view.pairings.map((p, idx) => (
                  <div
                    key={p.drawerId}
                    className="glass-subtle flex items-center gap-2 rounded-xl px-3 py-2 text-xs"
                  >
                    <span className="tabular-metrics text-[10px] text-[var(--text-muted)]">
                      #{idx + 1}
                    </span>
                    <span className="truncate font-semibold text-[var(--text-primary)]">
                      {p.drawerName}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                    <span className="truncate font-semibold text-cyan-400">
                      {p.targetName}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
