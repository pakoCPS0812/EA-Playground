export interface SeatSuit {
  symbol: '♠' | '♥' | '♣' | '♦';
  label: string;
  isRed: boolean;
}

export const SEAT_SUITS: readonly [SeatSuit, SeatSuit, SeatSuit, SeatSuit] = [
  { symbol: '♠', label: 'Spades', isRed: false },
  { symbol: '♥', label: 'Hearts', isRed: true },
  { symbol: '♣', label: 'Clubs', isRed: false },
  { symbol: '♦', label: 'Diamonds', isRed: true },
] as const;

export function getSeatSuit(seatIndex: number): SeatSuit {
  return SEAT_SUITS[((seatIndex % 4) + 4) % 4];
}
