import { useEffect, useState, type RefObject } from 'react';

export function useRoundTableStageWidth(
  containerRef: RefObject<HTMLDivElement | null>,
  fallbackWidth = 860,
): number {
  const [width, setWidth] = useState(fallbackWidth);

  useEffect(() => {
    const el = containerRef.current;
    if (el === null) return undefined;
    const sync = (): void => {
      const measured = Math.round(el.getBoundingClientRect().width);
      if (measured >= 360) {
        setWidth((prev) => (Math.abs(prev - measured) > 4 ? measured : prev));
      }
    };
    sync();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(sync) : null;
    observer?.observe(el);
    return () => observer?.disconnect();
  }, [containerRef]);

  return width;
}
