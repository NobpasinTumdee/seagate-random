import { createContext, useContext, useRef, useState } from 'react';
import { useFrameLoop } from '../fx/useFrameLoop';

export interface Cue {
  at: number;
  fn: () => void;
}

/** Speed of the stage being played. Scenes are written for speed 1; their clock runs faster or slower. */
export const SceneSpeedContext = createContext(1);

/** A slow frame may advance a scene by at most this much; a hidden tab pauses it entirely. */
const MAX_SCENE_DT_SEC = 0.25;

/**
 * Per-scene clock driven by the shared frame loop. Visuals and sound cues share this
 * single clock (sound is never on a separate setTimeout). Stops on unmount.
 * Returns scene time: real time × stage speed.
 */
export function useSceneClock(cues: Cue[] = [], onFrame?: (ms: number) => void): number {
  const [ms, setMs] = useState(0);
  const speed = useContext(SceneSpeedContext);
  const elapsed = useRef(0);
  const fired = useRef(new Set<number>());

  useFrameLoop(
    (dt) => {
      const e = (elapsed.current += dt * 1000 * speed);
      cues.forEach((c, i) => {
        if (fired.current.has(i) || e < c.at) return;
        fired.current.add(i);
        c.fn();
      });
      onFrame?.(e);
      setMs(e);
    },
    true,
    MAX_SCENE_DT_SEC,
  );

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
/** How long one scrambled character stays on screen. */
const GLYPH_MS = 45;
/**
 * Scrambled character for position `i` at scene time `ms`. Depends on time only, so the text
 * flickers at the same rate on every monitor (it used to change on every rendered frame).
 */
export function scrambleGlyph(ms: number, i: number): string {
  let h = Math.imul(Math.floor(ms / GLYPH_MS) + 1, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return GLYPHS[((h ^ (h >>> 13)) >>> 0) % GLYPHS.length]!;
}
