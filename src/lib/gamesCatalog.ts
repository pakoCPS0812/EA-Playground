export type GameSlug = 'big-two' | 'mahjong' | 'texas-holdem' | 'spin-wheel';

export interface GameCatalogEntry {
  slug: GameSlug;
  available: boolean;
  iconType?: 'card' | 'mahjong-tile' | 'spin-wheel';
  cardRank: string;
  cardSuit: '♠' | '♥' | '♣' | '♦' | '';
  isRed: boolean;
}

export const GAME_CATALOG: readonly GameCatalogEntry[] = [
  {
    slug: 'big-two',
    available: true,
    iconType: 'card',
    cardRank: '2',
    cardSuit: '♠',
    isRed: false,
  },
  {
    slug: 'mahjong',
    available: true,
    iconType: 'mahjong-tile',
    cardRank: '發',
    cardSuit: '',
    isRed: false,
  },
  {
    slug: 'texas-holdem',
    available: true,
    iconType: 'card',
    cardRank: 'A',
    cardSuit: '♥',
    isRed: true,
  },
  {
    slug: 'spin-wheel',
    available: true,
    iconType: 'spin-wheel',
    cardRank: '',
    cardSuit: '',
    isRed: false,
  },
] as const;
