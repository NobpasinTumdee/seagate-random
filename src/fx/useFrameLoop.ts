import { useEffect, useRef } from 'react';

// The ONLY place in the app that may call requestAnimationFrame (ESLint enforces it).
// Every JS animation goes through here, so the loop count in the debug overlay is complete.

let activeLoops = 0;
/** Number of running loops, shown in the debug overlay. Must return to its old value after unmounts. */
export const getActiveLoopCount = () => activeLoops;

export type FrameCallback = (dtSec: number, nowMs: number) => void;

/** Default dt clamp: a slow frame moves things a little less instead of making them jump. */
export const MAX_DT_SEC = 0.05;

/**
 * Start a frame loop; returns stop(). `dt` is real elapsed time in seconds, so speeds multiplied by
 * dt are the same at any refresh rate. Paused while the tab is hidden; resumes without a jump.
 */
export function startFrameLoop(onFrame: FrameCallback, maxDtSec = MAX_DT_SEC): () => void {
  activeLoops++;
  const doc = typeof document === 'undefined' ? null : document;
  let rafId = 0;
  let stopped = false;
  let last = performance.now();
  const loop = (now: number) => {
    const dt = Math.min(Math.max(0, (now - last) / 1000), maxDtSec);
    last = now;
    rafId = requestAnimationFrame(loop);
    onFrame(dt, now);
  };
  const onVisibility = () => {
    cancelAnimationFrame(rafId);
    if (doc!.hidden) return;
    last = performance.now();
    rafId = requestAnimationFrame(loop);
  };
  if (!doc?.hidden) rafId = requestAnimationFrame(loop);
  doc?.addEventListener('visibilitychange', onVisibility);
  return () => {
    if (stopped) return;
    stopped = true;
    activeLoops--;
    cancelAnimationFrame(rafId);
    doc?.removeEventListener('visibilitychange', onVisibility);
  };
}

/** Calls onFrame every frame with dt in seconds. Speeds must always be multiplied by dt. */
export function useFrameLoop(onFrame: FrameCallback, active = true, maxDtSec = MAX_DT_SEC) {
  const cbRef = useRef(onFrame);
  cbRef.current = onFrame;
  useEffect(() => {
    if (!active) return;
    return startFrameLoop((dt, now) => cbRef.current(dt, now), maxDtSec);
  }, [active, maxDtSec]);
}
