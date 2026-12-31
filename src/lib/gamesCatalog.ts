export type GameSlug = 'big-two' | 'mahjong' | 'texas-holdem';

export interface GameCatalogEntry {
  slug: GameSlug;
  available: boolean;
  cardRank: string;
  cardSuit: '♠' | '♥' | '♣' | '♦';
  isRed: boolean;
}

export const GAME_CATALOG: readonly GameCatalogEntry[] = [
  {
    slug: 'big-two',
    available: true,
    cardRank: '2',
    cardSuit: '♠',
    isRed: false,
  },
  {
    slug: 'mahjong',
    available: false,
    cardRank: '發',
    cardSuit: '♣',
    isRed: false,
  },
  {
    slug: 'texas-holdem',
    available: false,
    cardRank: 'A',
    cardSuit: '♥',
    isRed: true,
  },
] as const;
