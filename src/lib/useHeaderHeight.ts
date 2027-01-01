import { useEffect, useState } from 'react';

export function useStickyHeaderOffset(): number {
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    const measure = () => {
      const header = document.querySelector<HTMLElement>('header.theme-header');
      if (!header) {
        setOffset((prev) => (prev === 0 ? prev : 0));
        return;
      }
      const height = header.getBoundingClientRect().height;
      // Overlap by 1px behind the z-20 header's bottom border to avoid HiDPI hairline gaps.
      const next = height > 1 ? Math.floor(height) - 1 : 0;
      setOffset((prev) => (prev === next ? prev : next));
    };

    measure();

    const header = document.querySelector<HTMLElement>('header.theme-header');
    const ro =
      typeof ResizeObserver !== 'undefined' && header ? new ResizeObserver(measure) : null;
    if (ro && header) ro.observe(header);

    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);

    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('orientationchange', measure);
    };
  }, []);

  return offset;
}
