import { useEffect, useRef, useState } from 'react';

export interface Cue {
  at: number;
  fn: () => void;
}

/**
 * Per-scene clock driven by requestAnimationFrame. Visuals and sound cues share this
 * single clock (sound is never on a separate setTimeout). Cancelled on unmount.
 * If the tab was hidden and the clock jumps, stale cues are dropped silently.
 */
export function useSceneClock(cues: Cue[] = [], onFrame?: (ms: number) => void): number {
  const [ms, setMs] = useState(0);
  const cuesRef = useRef(cues);
  cuesRef.current = cues;
  const frameRef = useRef(onFrame);
  frameRef.current = onFrame;

  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const fired = new Set<number>();
    const loop = (now: number) => {
      const e = now - start;
      const list = cuesRef.current;
      for (let i = 0; i < list.length; i++) {
        const c = list[i]!;
        if (!fired.has(i) && e >= c.at) {
          fired.add(i);
          if (e - c.at < 1200) c.fn();
        }
      }
      frameRef.current?.(e);
      setMs(e);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  return ms;
}

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const easeOutCubic = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);
export const easeInOutCubic = (x: number) => {
  const t = clamp01(x);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
export const easeOutQuint = (x: number) => 1 - Math.pow(1 - clamp01(x), 5);

const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#$%&@<>/\\[]{}=+*';
export function randomGlyph(): string {
  return GLYPHS[Math.floor(Math.random() * GLYPHS.length)]!;
}
