import type {
  CreateMahjongInput,
  MahjongGameState,
  MahjongGameSummary,
  MahjongHand,
  MahjongPatchInput,
  MahjongPlayer,
} from '../../shared/mahjong.ts';
import {
  DEFAULT_MAHJONG_RULES,
  computeDealerStateAfterHands,
  computeMahjongHandDeltas,
  toMahjongSummary,
  validateMahjongHandInput,
  validateMahjongRules,
} from '../../shared/mahjong.ts';

export const LOCAL_MAHJONG_STORAGE_KEY = 'bigtwo:localMahjong:v1';

export function isLocalMahjongId(id?: string | null): boolean {
  return typeof id === 'string' && id.startsWith('local_mj_');
}

function generateId(prefix: string): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${ts}${rand}`;
}

function readLocalMahjongGames(): MahjongGameState[] {
  try {
    const raw = globalThis.localStorage?.getItem(LOCAL_MAHJONG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is MahjongGameState => Boolean(item && typeof item === 'object' && 'id' in item))
      .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  } catch {
    return [];
  }
}

function writeLocalMahjongGames(games: MahjongGameState[]): void {
  try {
    const sorted = [...games].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
    globalThis.localStorage?.setItem(LOCAL_MAHJONG_STORAGE_KEY, JSON.stringify(sorted));
  } catch {
    // Ignore storage errors.
  }
}

function saveLocalMahjongGame(game: MahjongGameState): MahjongGameState {
  const all = readLocalMahjongGames();
  const idx = all.findIndex((g) => g.id === game.id);
  if (idx >= 0) all[idx] = game;
  else all.unshift(game);
  writeLocalMahjongGames(all);
  return game;
}

export function listLocalMahjongGames(): MahjongGameSummary[] {
  return readLocalMahjongGames().map((g) => toMahjongSummary(g, 'host'));
}

export function getLocalMahjongGame(id: string): MahjongGameState | null {
  if (!isLocalMahjongId(id)) return null;
  return readLocalMahjongGames().find((g) => g.id === id) ?? null;
}

export function createLocalMahjongGame(input: CreateMahjongInput): MahjongGameState {
  const rawNames = Array.isArray(input.playerNames) ? input.playerNames : [];
  const names = [0, 1, 2, 3].map((idx) => {
    const val = rawNames[idx];
    return typeof val === 'string' && val.trim() ? val.trim().slice(0, 24) : `玩家 ${idx + 1}`;
  }) as [string, string, string, string];

  const rules = input.rules ?? DEFAULT_MAHJONG_RULES;
  const rulesErr = validateMahjongRules(rules);
  if (rulesErr) throw new Error(rulesErr);

  const players: [MahjongPlayer, MahjongPlayer, MahjongPlayer, MahjongPlayer] = [
    { id: 's0', name: names[0], seatIndex: 0 },
    { id: 's1', name: names[1], seatIndex: 1 },
    { id: 's2', name: names[2], seatIndex: 2 },
    { id: 's3', name: names[3], seatIndex: 3 },
  ];

  const now = new Date().toISOString();
  const game: MahjongGameState = {
    id: generateId('local_mj'),
    title: (input.title ?? '').trim().slice(0, 60) || '廣東麻雀',
    hostUserId: 'local',
    hostName: 'Local',
    status: 'active',
    startedAt: now,
    endedAt: null,
    players,
    rules: {
      preset: rules.preset,
      shooterRule: rules.shooterRule,
      minFan: rules.minFan,
      maxFan: rules.maxFan,
      stakeMultiplier: rules.stakeMultiplier,
      drawKeepsDealer: Boolean(rules.drawKeepsDealer),
    },
    prevailingWind: 'east',
    dealerSeat: 0,
    dealerStreak: 0,
    hands: [],
    createdAt: now,
    updatedAt: now,
  };

  return saveLocalMahjongGame(game);
}

export function patchLocalMahjongGame(
  id: string,
  patch: Exclude<MahjongPatchInput, { action: 'save' | 'unsave' | 'rotateInvite' }>,
): MahjongGameState {
  const game = getLocalMahjongGame(id);
  if (!game) throw new Error('Local Mahjong table not found.');
  const now = new Date().toISOString();

  if (patch.action === 'endSession') {
    return saveLocalMahjongGame({
      ...game,
      status: 'ended',
      endedAt: game.endedAt ?? now,
      updatedAt: now,
    });
  }

  if (patch.action === 'reopenSession') {
    return saveLocalMahjongGame({
      ...game,
      status: 'active',
      endedAt: null,
      updatedAt: now,
    });
  }

  if (patch.action === 'renamePlayer') {
    const clean = patch.name.trim().slice(0, 24);
    if (!clean) throw new Error('Player name cannot be empty.');
    const idx = game.players.findIndex((p) => p.id === patch.playerId);
    if (idx === -1) throw new Error('Player not found.');
    const nextPlayers = [...game.players] as [
      MahjongPlayer,
      MahjongPlayer,
      MahjongPlayer,
      MahjongPlayer,
    ];
    nextPlayers[idx] = { ...nextPlayers[idx], name: clean };
    return saveLocalMahjongGame({ ...game, players: nextPlayers, updatedAt: now });
  }

  if (patch.action === 'setDealer') {
    return saveLocalMahjongGame({
      ...game,
      dealerSeat: patch.dealerSeat,
      prevailingWind: patch.prevailingWind ?? game.prevailingWind,
      dealerStreak: 0,
      updatedAt: now,
    });
  }

  if (game.status === 'ended') {
    throw new Error('This session has ended. Reopen the table to record hands.');
  }

  if (patch.action === 'addHand') {
    const err = validateMahjongHandInput(game.players, patch.hand, game.rules);
    if (err) throw new Error(err);

    const deltas = computeMahjongHandDeltas(game.players, patch.hand, game.rules);
    const newHand: MahjongHand = {
      id: generateId('h'),
      handNumber: game.hands.length + 1,
      prevailingWind: game.prevailingWind,
      dealerSeat: game.dealerSeat,
      dealerStreak: game.dealerStreak,
      winType: patch.hand.winType,
      fan: patch.hand.winType === 'draw' ? 0 : patch.hand.fan,
      winnerId:
        patch.hand.winType === 'draw' || patch.hand.winType === 'false_win'
          ? null
          : patch.hand.winnerId,
      loserId:
        patch.hand.winType === 'discard' ||
        patch.hand.winType === 'bao_self_draw' ||
        patch.hand.winType === 'false_win'
          ? patch.hand.loserId
          : null,
      ...(patch.hand.note?.trim() ? { note: patch.hand.note.trim().slice(0, 60) } : {}),
      deltas,
      createdAt: now,
    };
    const nextHands = [...game.hands, newHand];
    const dealerState = computeDealerStateAfterHands(game.players, nextHands, game.rules);
    return saveLocalMahjongGame({ ...game, hands: nextHands, ...dealerState, updatedAt: now });
  }

  if (patch.action === 'deleteHand') {
    if (game.hands.length === 0) return game;
    const filtered = patch.handId
      ? game.hands.filter((h) => h.id !== patch.handId)
      : game.hands.slice(0, -1);
    const renumbered = filtered.map((h, idx) => ({ ...h, handNumber: idx + 1 }));
    const dealerState = computeDealerStateAfterHands(game.players, renumbered, game.rules);
    return saveLocalMahjongGame({ ...game, hands: renumbered, ...dealerState, updatedAt: now });
  }

  if (patch.action === 'resetHands') {
    return saveLocalMahjongGame({
      ...game,
      hands: [],
      prevailingWind: 'east',
      dealerSeat: 0,
      dealerStreak: 0,
      updatedAt: now,
    });
  }

  throw new Error('Unsupported Mahjong action.');
}

export function deleteLocalMahjongGame(id: string): boolean {
  if (!isLocalMahjongId(id)) return false;
  const all = readLocalMahjongGames();
  const next = all.filter((g) => g.id !== id);
  if (next.length === all.length) return false;
  writeLocalMahjongGames(next);
  return true;
}
