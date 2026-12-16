import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import s from './ui.module.css';

/**
 * Shrinks its content to fit the available width (and optional max height) without
 * wrapping or overflowing. Re-measures on resize and when content changes.
 */
export function FitText({ children, className, style, minScale = 0.15 }: { children: ReactNode; className?: string; style?: CSSProperties; minScale?: number }) {
  const outer = useRef<HTMLSpanElement>(null);
  const inner = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    const fit = () => {
      i.style.transform = 'none';
      const avail = o.clientWidth;
      const need = i.scrollWidth;
      if (!avail || !need) return;
      if (need <= avail) return; // fits: text-align handles placement
      const scale = Math.max(minScale, avail / need);
      // When overflowing, the inline-block starts at the left edge, so scale from the left and
      // shift the result back to the centre explicitly.
      const offset = Math.max(0, (avail - need * scale) / 2);
      i.style.transform = `translateX(${offset}px) scale(${scale})`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(o);
    void document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, [children, minScale]);

  return (
    <span ref={outer} className={`${s.fit} ${className ?? ''}`} style={style}>
      <span ref={inner} className={s.fitInner}>
        {children}
      </span>
    </span>
  );
}
