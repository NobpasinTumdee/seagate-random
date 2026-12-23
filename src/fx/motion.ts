// Pure motion maths. Positions and speeds are in SCREEN HEIGHTS, so the look is the same on
// every resolution; the caller multiplies by the viewport height when drawing.

/** Scroll speed of the fastest name-stream column, in screen heights per second. */
export const STREAM_SPEED = 0.034;
/** Columns move at slightly different speeds (parallax look). */
const STREAM_FACTORS = [1, 0.79, 0.65, 0.55, 0.48];

export interface StreamState {
  /** Current offset, 0 ≤ pos < loop (screen heights). */
  pos: number;
  /** Screen heights per second. */
  speed: number;
}

export function streamColumn(i: number): StreamState {
  return { pos: i * 0.137, speed: STREAM_SPEED * STREAM_FACTORS[i % STREAM_FACTORS.length]! };
}

/** Advance by dt seconds and wrap at `loop` (length of one copy of the list, in screen heights). */
export function stepStream(state: StreamState, dt: number, loop: number): StreamState {
  const next = state.pos + state.speed * dt;
  return { ...state, pos: loop > 0 ? next % loop : 0 };
}

export interface Particle {
  /** Screen heights (x may exceed 1 on wide screens). */
  x: number;
  y: number;
  /** Screen heights per second. */
  vx: number;
  vy: number;
}

/** Move a particle and bounce it off the box [0, maxX] × [0, maxY]. */
export function stepParticle(p: Particle, dt: number, maxX: number, maxY: number): void {
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  // Point the velocity back inside instead of flipping it, so nothing gets stuck past an edge.
  if (p.x < 0) p.vx = Math.abs(p.vx);
  else if (p.x > maxX) p.vx = -Math.abs(p.vx);
  if (p.y < 0) p.vy = Math.abs(p.vy);
  else if (p.y > maxY) p.vy = -Math.abs(p.vy);
}

/** Linear progress 0..1 of a duration-based animation. */
export function progress(nowMs: number, startMs: number, durationMs: number): number {
  return durationMs <= 0 ? 1 : Math.min(1, Math.max(0, (nowMs - startMs) / durationMs));
}
