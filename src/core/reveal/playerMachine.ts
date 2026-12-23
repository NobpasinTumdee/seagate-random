// Decides when a reveal moves to its next stage. Pure, so every timing rule can be tested.

import type { AdvanceMode } from '../types';

export interface PlayerStep {
  durationMs: number;
  advance: AdvanceMode;
  holdAfterMs: number;
}

export type PlayerPhase =
  | 'playing'
  /** Stage finished, waiting for Space. */
  | 'waiting'
  /** Stage finished, continues by itself after holdAfterMs. */
  | 'holding'
  /** The last stage has finished. */
  | 'ended';

export interface PlayerState {
  idx: number;
  phase: PlayerPhase;
  /** Time spent in the current phase. */
  elapsedMs: number;
}

export type PlayerEvent = { type: 'TICK'; dtMs: number } | { type: 'NEXT' } | { type: 'SKIP' };

export const startPlayer = (idx = 0): PlayerState => ({ idx, phase: 'playing', elapsedMs: 0 });

/** Next stage, or the end when the current one is the last. */
const forward = (s: PlayerState, last: number): PlayerState => (s.idx >= last ? { ...s, phase: 'ended', elapsedMs: 0 } : startPlayer(s.idx + 1));

export function stepPlayer(s: PlayerState, ev: PlayerEvent, steps: readonly PlayerStep[]): PlayerState {
  const last = steps.length - 1;
  const step = steps[s.idx];
  if (!step || s.phase === 'ended') return s;
  switch (ev.type) {
    case 'SKIP':
      // Straight to the final; stages in between never get a chance to wait for Space.
      return s.idx >= last ? s : startPlayer(last);
    case 'NEXT':
      // Continues a waiting stage, or cuts a running one short. The last stage always plays out.
      if (s.phase === 'playing' && s.idx >= last) return s;
      return forward(s, last);
    case 'TICK': {
      if (s.phase === 'waiting') return s;
      const elapsedMs = s.elapsedMs + ev.dtMs;
      if (s.phase === 'holding') return elapsedMs >= step.holdAfterMs ? forward(s, last) : { ...s, elapsedMs };
      if (elapsedMs < step.durationMs) return { ...s, elapsedMs };
      if (step.advance === 'space') return { ...s, phase: 'waiting', elapsedMs: 0 };
      if (step.holdAfterMs > 0) return { ...s, phase: 'holding', elapsedMs: 0 };
      return forward(s, last);
    }
  }
}

/** Accepts a "next" key only when it is a fresh press and not right after the previous one. */
export function createPressGuard(minGapMs = 400) {
  let lastAt = -Infinity;
  return (repeat: boolean, now: number): boolean => {
    if (repeat || now - lastAt < minGapMs) return false;
    lastAt = now;
    return true;
  };
}
