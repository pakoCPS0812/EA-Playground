export type PreloadableRoute = 'big-two' | 'mahjong' | 'texas-holdem' | 'records';

export const loadBigTwoPage = () => import('../pages/BigTwoPage.tsx');
export const loadMahjongPage = () => import('../pages/MahjongPage.tsx');
export const loadTexasPage = () => import('../pages/TexasPage.tsx');
export const loadRecordsPage = () => import('../pages/RecordsPage.tsx');

const preloaded = new Set<PreloadableRoute>();

export function preloadRoute(page: PreloadableRoute): void {
  if (preloaded.has(page)) return;
  preloaded.add(page);
  const loader =
    page === 'big-two'
      ? loadBigTwoPage
      : page === 'mahjong'
        ? loadMahjongPage
        : page === 'texas-holdem'
          ? loadTexasPage
          : loadRecordsPage;
  void loader().catch(() => {
    preloaded.delete(page);
  });
}
