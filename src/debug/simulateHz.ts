import { readFlag } from './flags';

// Pretends the monitor runs at another refresh rate, to test animation speed on any machine.
// Off unless the URL has ?simulateHz=30..240.

export interface RafLike {
  request: (cb: FrameRequestCallback) => number;
  cancel: (id: number) => void;
}

/** A requestAnimationFrame replacement that fires `hz` times per second through setTimeout. */
export function createSimulatedRaf(hz: number, now: () => number = () => performance.now()): RafLike {
  const period = 1000 / hz;
  let nextId = 1;
  let pending = new Map<number, FrameRequestCallback>();
  let scheduled = false;
  let due = now();

  const fire = () => {
    scheduled = false;
    const batch = pending;
    pending = new Map();
    current = batch;
    const t = now();
    for (const [id, cb] of batch) {
      batch.delete(id); // a callback may cancel a later one of the same frame
      cb(t);
    }
    current = null;
  };
  let current: Map<number, FrameRequestCallback> | null = null;

  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    const t = now();
    // Keep the average rate exact even though timers only have ~1 ms precision; when far behind
    // (e.g. the tab slept) start over instead of firing a burst.
    due = t - due > period * 4 ? t + period : due + period;
    setTimeout(fire, Math.max(0, due - t));
  };

  return {
    request(cb) {
      const id = nextId++;
      pending.set(id, cb);
      schedule();
      return id;
    },
    cancel(id) {
      pending.delete(id);
      current?.delete(id);
    },
  };
}

export function parseSimulatedHz(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.min(240, Math.max(30, Math.round(n))) : null;
}

let installed: number | null = null;
export const getSimulatedHz = () => installed;

/** Call once in main.tsx, before the app renders. Does nothing without the URL flag. */
export function installSimulatedHz(): void {
  const hz = parseSimulatedHz(readFlag('simulateHz'));
  if (hz === null) return;
  const sim = createSimulatedRaf(hz);
  window.requestAnimationFrame = sim.request;
  window.cancelAnimationFrame = sim.cancel;
  installed = hz;
}
