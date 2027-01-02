export type PaperSessionStatus = 'lobby' | 'drawing' | 'revealed';
export type PaperTone =
  | 'crimson'
  | 'emerald'
  | 'gold'
  | 'sapphire'
  | 'ivory'
  | 'plum';
export type PaperFoldStyle = 'diamond' | 'envelope' | 'square' | 'origami';

export interface PaperSlipLayout {
  index: number;
  x: number;
  y: number;
  rotation: number;
  tone: PaperTone;
  foldStyle: PaperFoldStyle;
}

export interface PaperSessionMeta {
  code: string;
  title: string;
  status: PaperSessionStatus;
  hostPinHash: string;
  hostToken: string;
  hostPlayerId: string | null;
  createdAt: number;
  version: number;
  revealAt: number | null;
  boardRevealed: boolean;
}

export interface PaperPlayerRecord {
  id: string;
  name: string;
  joinedAt: number;
  claimedDevice: boolean;
  token: string;
  isHost: boolean;
}

export interface PublicPaperPlayer {
  id: string;
  name: string;
  joinedAt: number;
  claimedDevice: boolean;
  hasPicked: boolean;
  pickedSlipIndex: number | null;
  isHost: boolean;
}

export interface PublicPaperSlip extends PaperSlipLayout {
  pickedByPlayerId: string | null;
  pickedByName: string | null;
}

export interface PersonalDrawReveal {
  targetPlayerId: string;
  targetName: string;
  slipIndex: number | null;
  tone: PaperTone;
  foldStyle: PaperFoldStyle;
}

export interface RevealedPairing {
  drawerId: string;
  drawerName: string;
  targetId: string;
  targetName: string;
  slipIndex: number | null;
}

export interface PaperSessionView {
  code: string;
  title: string;
  status: PaperSessionStatus;
  version: number;
  serverNow: number;
  revealAt: number | null;
  boardRevealed: boolean;
  players: PublicPaperPlayer[];
  slips: PublicPaperSlip[];
  myPlayer: PublicPaperPlayer | null;
  myDraw: PersonalDrawReveal | null;
  pairings: RevealedPairing[] | null;
  isHost: boolean;
  provider: 'upstash-redis' | 'local-nosql-dev' | 'in-memory';
}

export interface PaperSessionCredentials {
  code: string;
  hostToken?: string;
  playerId?: string;
  playerToken?: string;
  playerName?: string;
}
