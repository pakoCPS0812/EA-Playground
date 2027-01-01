export type StorageBackend = 'upstash' | 'memory';
export type GameAccessRole = 'host' | 'viewer';
export type GameStatus = 'active' | 'ended';
export type ScoringMode = 'place_winning' | 'last_man_losing';
export type LastManTieRule = 'all_tied' | 'draw_card';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  isAdmin: boolean;
}

export interface AdminUserRecord extends AuthUser {
  createdAt: string;
  hostedGamesCount: number;
}

export interface Player {
  id: string;
  name: string;
}

export interface MultiplierRules {
  enabled: boolean;
  /** Minimum remaining cards to trigger 雙炒 (2x). Must be 2..13 when enabled. */
  doubleAt: number;
  /** Minimum remaining cards to trigger 三炒 (3x). Must be (doubleAt + 1)..13, or null to disable 3x. */
  tripleAt: number | null;
  /** Scoring mode: 'place_winning' (all non-winners count) or 'last_man_losing' (only max card holder(s) count). */
  scoringMode?: ScoringMode;
  /** Sub-rule for last_man_losing when 2+ players tie for max cards. */
  lastManTieRule?: LastManTieRule;
}

export interface RoundCell {
  /** Raw remaining cards at end of round (0..13). */
  cards: number;
  /** Points crossed out via 找數 (0..effective). */
  settledPoints: number;
}

export interface RoundEntry {
  id: string;
  roundNumber: number;
  /** Only the 4 active players for this round have entries; benched players are omitted. */
  entries: Record<string, RoundCell>;
  /** When last_man_losing + draw_card resolves a tie, identifies the sole losing player. */
  lastManLoserId?: string | null;
  /** Optional record of drawn card labels per tied player (e.g. { p2: '4♦', p3: 'K♠' }). */
  tieBreakDraw?: Record<string, string> | null;
  createdAt: string;
  updatedAt?: string;
}

export interface GameState {
  id: string;
  title: string;
  hostUserId: string;
  hostName: string;
  /** Only populated when returned to the host. */
  inviteToken?: string;
  status: GameStatus;
  startedAt: string;
  endedAt: string | null;
  players: Player[];
  activePlayerIds: [string, string, string, string];
  rules: MultiplierRules;
  rounds: RoundEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface GameSummary {
  id: string;
  title: string;
  hostUserId: string;
  hostName: string;
  role: GameAccessRole;
  status: GameStatus;
  startedAt: string;
  endedAt: string | null;
  playerNames: string[];
  totalPlayers: number;
  roundCount: number;
  rules: MultiplierRules;
  updatedAt: string;
}

export interface PlayerSummary {
  playerId: string;
  /** Total remaining points excluding 找數 crossed-out amounts. */
  unpaidTotal: number;
  /** Total points crossed out via 找數. */
  settledTotal: number;
  /** Gross effective points before 找數. */
  grossTotal: number;
  /** Sum of raw remaining card counts (excluding sat-out rounds). */
  rawCardsTotal: number;
  /** Number of rounds won (0 cards). */
  wins: number;
  /** Number of rounds actively played (sat-out rounds excluded). */
  roundsPlayed: number;
}

export interface CreateGameInput {
  title?: string;
  playerNames: string[];
  rules: MultiplierRules;
}

export interface UpdateGameInput {
  title?: string;
  renamePlayer?: { playerId: string; name: string };
  swapPlayer?: { activePlayerId: string; benchPlayerId: string };
  addPlayer?: { name: string };
  rules?: MultiplierRules;
  endSession?: boolean;
  reopenSession?: boolean;
  rotateInvite?: boolean;
}

export interface RoundCardsPayload {
  entries: Record<string, number>;
  lastManLoserId?: string | null;
  tieBreakDraw?: Record<string, string> | null;
}

export interface UpdateRoundPayload {
  roundId: string;
  entries: Record<string, number>;
  lastManLoserId?: string | null;
  tieBreakDraw?: Record<string, string> | null;
}

export type SettleRequest =
  | {
      mode: 'cells';
      changes: Array<{ roundId: string; playerId: string; settled: boolean }>;
    }
  | {
      mode: 'amount';
      playerId: string;
      amount: number;
    }
  | {
      mode: 'player_all';
      playerId: string;
    };

export interface HealthResponse {
  ok: true;
  storageBackend: StorageBackend;
  timestamp: string;
}

export interface AuthResponse {
  user: AuthUser | null;
  storageBackend: StorageBackend;
}

export interface GamesListResponse {
  hosted: GameSummary[];
  saved: GameSummary[];
  storageBackend: StorageBackend;
}

export interface GameResponse {
  game: GameState;
  role: GameAccessRole;
  isSaved: boolean;
  storageBackend: StorageBackend;
  meta?: {
    settledNow?: number;
    affectedRounds?: number;
  };
}

export interface FriendProfile {
  id: string;
  username: string;
  displayName: string;
  activeGameCount: number;
  totalGameCount: number;
}

export interface FriendsListResponse {
  friends: FriendProfile[];
  incoming: AuthUser[];
  outgoing: AuthUser[];
  storageBackend: StorageBackend;
}

export interface FriendGamesResponse {
  friend: {
    id: string;
    username: string;
    displayName: string;
  };
  games: GameSummary[];
  storageBackend: StorageBackend;
}

export interface AdminUsersResponse {
  users: AdminUserRecord[];
  deletedGames?: number;
  storageBackend: StorageBackend;
}

export type AdminUserActionRequest =
  | {
      action: 'resetPassword';
      userId: string;
      newPassword: string;
    }
  | {
      action: 'setRole';
      userId: string;
      isAdmin: boolean;
    }
  | {
      action: 'resetGames';
    };
