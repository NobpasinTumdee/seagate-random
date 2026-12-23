import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { progress, stepParticle, stepStream, streamColumn, STREAM_SPEED, type Particle } from './motion';
import { getActiveLoopCount, startFrameLoop } from './useFrameLoop';
import { createSimulatedRaf, parseSimulatedHz } from '../debug/simulateHz';
import { readFlag } from '../debug/flags';
import { scrambleGlyph } from '../stage/useSceneClock';

describe('stepStream', () => {
  const run = (hz: number, vh: number) => {
    let s = streamColumn(0);
    for (let i = 0; i < hz; i++) s = stepStream(s, 1 / hz, 1.04);
    return s.pos * vh;
  };
  it('ends at the same position after 1 s at 60, 144 and 240 Hz', () => {
    const at60 = run(60, 1080);
    expect(at60).toBeCloseTo(STREAM_SPEED * 1080, 3);
    expect(Math.abs(run(144, 1080) - at60)).toBeLessThan(0.5);
    expect(Math.abs(run(240, 1080) - at60)).toBeLessThan(0.5);
  });
  it('moves the same share of the screen at every resolution', () => {
    expect(run(60, 768) / 768).toBeCloseTo(run(60, 1080) / 1080, 9);
  });
  it('wraps inside the loop', () => {
    expect(stepStream({ pos: 0.99, speed: 0.5 }, 1, 1).pos).toBeCloseTo(0.49);
    expect(stepStream({ pos: 0.99, speed: 0.5 }, 1, 0).pos).toBe(0);
  });
});

describe('stepParticle / progress / scrambleGlyph', () => {
  it('particles do not depend on refresh rate and never stick outside', () => {
    const run = (hz: number) => {
      const p: Particle = { x: 0.5, y: 0.5, vx: 0.01, vy: -0.01 };
      for (let i = 0; i < hz; i++) stepParticle(p, 1 / hz, 1.8, 0.8);
      return p;
    };
    expect(run(240).x).toBeCloseTo(run(60).x, 9);
    const out: Particle = { x: 5, y: 0.1, vx: 0.01, vy: 0 };
    stepParticle(out, 0.016, 1.8, 0.8);
    stepParticle(out, 0.016, 1.8, 0.8);
    expect(out.vx).toBeLessThan(0);
  });
  it('progress is clamped', () => {
    expect([progress(0, 10, 100), progress(60, 10, 100), progress(999, 10, 100), progress(1, 1, 0)]).toEqual([0, 0.5, 1, 1]);
  });
  it('scrambled text depends on time only', () => {
    expect(scrambleGlyph(100, 3)).toBe(scrambleGlyph(101, 3));
    expect(new Set(Array.from({ length: 30 }, (_, i) => scrambleGlyph(i * 45, 3))).size).toBeGreaterThan(8);
  });
});

describe('frame loop + simulated refresh rate', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  const install = (hz: number) => {
    const sim = createSimulatedRaf(hz);
    vi.stubGlobal('requestAnimationFrame', sim.request);
    vi.stubGlobal('cancelAnimationFrame', sim.cancel);
  };

  it.each([30, 60, 144, 240])('fires about %i callbacks per second', (hz) => {
    install(hz);
    let n = 0;
    const stop = startFrameLoop(() => n++);
    vi.advanceTimersByTime(1000);
    stop();
    expect(Math.abs(n - hz)).toBeLessThanOrEqual(2);
  });

  it('dt adds up to real time at every rate', () => {
    for (const hz of [60, 144, 240]) {
      install(hz);
      let sum = 0;
      const stop = startFrameLoop((dt) => (sum += dt));
      vi.advanceTimersByTime(2000);
      stop();
      expect(sum).toBeGreaterThan(1.95);
      expect(sum).toBeLessThanOrEqual(2.001);
    }
  });

  it('cancelAnimationFrame really cancels, also inside the same frame', () => {
    const sim = createSimulatedRaf(144);
    const calls: string[] = [];
    let b = 0;
    sim.request(() => {
      calls.push('a');
      sim.cancel(b);
    });
    b = sim.request(() => calls.push('b'));
    const c = sim.request(() => calls.push('c'));
    sim.cancel(c);
    vi.advanceTimersByTime(100);
    expect(calls).toEqual(['a']);
  });

  it('start/stop five times leaves the loop count where it was; stop is idempotent', () => {
    install(60);
    const before = getActiveLoopCount();
    for (let i = 0; i < 5; i++) {
      const stops = [startFrameLoop(() => undefined), startFrameLoop(() => undefined)];
      expect(getActiveLoopCount()).toBe(before + 2);
      vi.advanceTimersByTime(50);
      stops.forEach((s) => (s(), s()));
    }
    expect(getActiveLoopCount()).toBe(before);
  });

  it('hidden tab pauses the loop and resumes without a jump', () => {
    install(60);
    const listeners = new Set<() => void>();
    const doc = { hidden: false, addEventListener: (_: string, f: () => void) => listeners.add(f), removeEventListener: (_: string, f: () => void) => listeners.delete(f) };
    vi.stubGlobal('document', doc);
    let n = 0;
    let max = 0;
    const stop = startFrameLoop((dt) => (n++, (max = Math.max(max, dt))), 10);
    vi.advanceTimersByTime(500);
    doc.hidden = true;
    listeners.forEach((f) => f());
    const atHide = n;
    vi.advanceTimersByTime(60_000);
    expect(n).toBe(atHide);
    doc.hidden = false;
    listeners.forEach((f) => f());
    vi.advanceTimersByTime(500);
    expect(n).toBeGreaterThan(atHide + 20);
    expect(max).toBeLessThan(0.05);
    stop();
    expect(listeners.size).toBe(0);
  });
});

describe('url flags', () => {
  it('reads flags before or inside the hash', () => {
    expect(readFlag('debug', 'http://x/?debug=1#/roster')).toBe('1');
    expect(readFlag('debug', 'http://x/#/roster?debug=1&simulateHz=144')).toBe('1');
    expect(readFlag('simulateHz', 'http://x/#/roster')).toBeNull();
  });
  it('limits the simulated rate and is off without the flag', () => {
    expect([null, '', 'abc', '144', '5', '999'].map(parseSimulatedHz)).toEqual([null, null, null, 144, 30, 240]);
  });
});
