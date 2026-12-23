import { describe, expect, it } from 'vitest';
import { createPressGuard, startPlayer, stepPlayer, type PlayerEvent, type PlayerState, type PlayerStep } from './playerMachine';

const auto = (durationMs = 1000, holdAfterMs = 0): PlayerStep => ({ durationMs, advance: 'auto', holdAfterMs });
const space = (durationMs = 1000): PlayerStep => ({ durationMs, advance: 'space', holdAfterMs: 2000 });
const run = (s: PlayerState, steps: PlayerStep[], ms: number, dt = 10) => {
  for (let t = 0; t < ms; t += dt) s = stepPlayer(s, { type: 'TICK', dtMs: dt }, steps);
  return s;
};
const next: PlayerEvent = { type: 'NEXT' };
const skip: PlayerEvent = { type: 'SKIP' };

describe('reveal player', () => {
  it('a Space stage waits until the next command, then plays the next stage from its start', () => {
    const steps = [space(), auto(), auto()];
    const s = run(startPlayer(), steps, 60_000);
    expect(s).toMatchObject({ idx: 0, phase: 'waiting' });
    expect(stepPlayer(s, next, steps)).toEqual({ idx: 1, phase: 'playing', elapsedMs: 0 });
  });
  it('an Auto stage continues after holdAfterMs', () => {
    const steps = [auto(1000, 500), auto()];
    expect(run(startPlayer(), steps, 1000)).toMatchObject({ idx: 0, phase: 'holding' });
    expect(run(startPlayer(), steps, 1490)).toMatchObject({ idx: 0, phase: 'holding' });
    expect(run(startPlayer(), steps, 1500)).toMatchObject({ idx: 1, phase: 'playing' });
    expect(run(startPlayer(), [auto(1000), auto()], 1000)).toMatchObject({ idx: 1 });
  });
  it('S goes straight to the final from any phase and never waits on the way', () => {
    const steps = [space(), space(), space(), auto(500)];
    for (const from of [startPlayer(), run(startPlayer(), steps, 2000), startPlayer(2)]) {
      const s = stepPlayer(from, skip, steps);
      expect(s).toMatchObject({ idx: 3, phase: 'playing' });
      expect(run(s, steps, 500).phase).toBe('ended');
    }
    expect(stepPlayer(startPlayer(3), skip, steps).idx).toBe(3);
  });
  it('the last stage cannot be cut short, and nothing happens after the end', () => {
    const steps = [auto(), auto(500)];
    const last = startPlayer(1);
    expect(stepPlayer(last, next, steps)).toBe(last);
    const end = run(last, steps, 500);
    expect(end.phase).toBe('ended');
    for (const ev of [next, skip, { type: 'TICK', dtMs: 99 } as const]) expect(stepPlayer(end, ev, steps)).toBe(end);
  });
  it('one long frame moves one stage at most', () => {
    expect(stepPlayer(startPlayer(), { type: 'TICK', dtMs: 99_999 }, [auto(), auto(), auto()]).idx).toBe(1);
  });
  it('a one-stage preview ends by itself, or after Space', () => {
    expect(run(startPlayer(), [auto(100, 100)], 200).phase).toBe('ended');
    const w = run(startPlayer(), [space(100)], 5000);
    expect(w.phase).toBe('waiting');
    expect(stepPlayer(w, next, [space(100)]).phase).toBe('ended');
  });
});

describe('press guard', () => {
  it('holding the key or hammering it cannot skip several stages', () => {
    const steps = [space(), space(), space(), space(), auto()];
    let s = run(startPlayer(), steps, 2000);
    const guard = createPressGuard();
    const press = (repeat: boolean, at: number) => {
      if (guard(repeat, at)) s = stepPlayer(s, next, steps);
    };
    press(false, 1000);
    for (let i = 1; i < 60; i++) press(true, 1000 + i * 33); // key held for 2 s
    expect(s.idx).toBe(1);
    for (let i = 0; i < 5; i++) press(false, 4000 + i * 50); // 5 presses in 0.2 s
    expect(s.idx).toBe(2);
    press(false, 4500);
    expect(s.idx).toBe(3);
  });
});
