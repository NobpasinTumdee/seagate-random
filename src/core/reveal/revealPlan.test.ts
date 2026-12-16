import { describe, expect, it } from 'vitest';
import { buildRevealPlan, CLIMAX_MIN, filterCandidates, matchesEvidence, maskGid, presetForSlot, resolveClimax, type RevealConfig } from './revealPlan';
import { mulberry32 } from './fxRng';
import { defaultCustomReveal, type Employee, type RevealPresetId } from '../types';

function randomRoster(rng: () => number, n: number): Employee[] {
  const teams = Math.max(1, Math.floor(rng() * 20));
  const used = new Set<string>();
  const out: Employee[] = [];
  const len = 4 + Math.floor(rng() * 4);
  while (out.length < n) {
    let gid = '';
    for (let i = 0; i < len; i++) gid += Math.floor(rng() * 10);
    if (used.has(gid)) continue;
    used.add(gid);
    out.push({
      GID: gid,
      Team: `T${Math.floor(rng() * teams)}`,
      Level: `P${Math.floor(rng() * 6)}`,
      Job_Name: `J${Math.floor(rng() * 5)}`,
      Employee: `N${out.length}`,
    });
  }
  return out;
}

const presets: RevealPresetId[] = ['quick', 'standard', 'epic', 'custom'];

describe('buildRevealPlan property tests', () => {
  it('holds all invariants on 1,000 random rosters', () => {
    const meta = mulberry32(12345);
    for (let iter = 0; iter < 1000; iter++) {
      const n = 1 + Math.floor(meta() * (iter % 10 === 0 ? 400 : 60));
      const pool = randomRoster(meta, n);
      const winner = pool[Math.floor(meta() * pool.length)]!;
      const preset = presets[iter % presets.length]!;
      const custom = { ...defaultCustomReveal(), autoShuffle: iter % 3 === 0, climax: (['random', 'reel', 'grid', 'finalists', 'decode'] as const)[iter % 5]! };
      custom.stages = custom.stages.map((s) => ({ ...s, enabled: meta() > 0.3 }));
      const config: RevealConfig = { preset, custom, grand: iter % 2 === 0 };
      const plan = buildRevealPlan(winner, pool, config, mulberry32(iter));
      const steps = plan.steps;

      // prize first, final last
      expect(steps[0]!.kind).toBe('prize');
      expect(steps[steps.length - 1]!.kind).toBe('final');
      expect(steps.filter((s) => s.kind === 'climax')).toHaveLength(1);
      expect(steps[steps.length - 2]!.kind).toBe('climax');

      let prev = Infinity;
      for (const s of steps) {
        const cands = filterCandidates(pool, winner, s.evidence);
        // winner always among candidates; count matches; never increases
        expect(cands.some((c) => c.GID === winner.GID)).toBe(true);
        expect(cands.length).toBe(s.candidates);
        expect(s.candidates).toBeLessThanOrEqual(prev);
        prev = s.candidates;
      }

      // at least one GID digit is kept for the final
      const climax = steps[steps.length - 2]!;
      const final = steps[steps.length - 1]!;
      expect(climax.evidence.gid.filter((x) => !x).length).toBeGreaterThanOrEqual(1);
      if (final.kind === 'final') expect(final.revealPositions.length).toBeGreaterThanOrEqual(1);
      expect(final.candidates).toBe(1);

      if (climax.kind === 'climax') {
        // fallback correctness
        const c = climax.climax.type;
        expect(climax.candidates).toBeGreaterThanOrEqual(CLIMAX_MIN[c]);
        // decoys come from candidates consistent with the revealed clues
        for (const g of climax.decoys) {
          const e = pool.find((p) => p.GID === g)!;
          expect(matchesEvidence(e, winner, climax.evidence)).toBe(true);
          expect(g).not.toBe(winner.GID);
        }
        if (climax.climax.type === 'reel') {
          expect(climax.climax.names.length).toBeLessThanOrEqual(60);
          expect(climax.climax.names.some((x) => x.GID === winner.GID)).toBe(true);
          const fake = climax.climax.fakeOut;
          if (fake) {
            expect(fake.GID).not.toBe(winner.GID);
            expect(climax.climax.names.some((x) => x.GID === fake.GID)).toBe(true);
          }
        }
        if (climax.climax.type === 'grid') {
          const g = climax.climax;
          expect(g.tiles.length).toBeLessThanOrEqual(120);
          expect(g.tiles.some((x) => x.GID === winner.GID)).toBe(true);
          expect(g.waves.length).toBeGreaterThanOrEqual(Math.min(3, g.tiles.length - 1));
          expect(g.waves.length).toBeLessThanOrEqual(5);
          expect(g.waves.flat().sort()).toEqual(g.tiles.filter((t) => t.GID !== winner.GID).map((t) => t.GID).sort());
          expect(g.extra).toBe(climax.candidates - g.tiles.length);
        }
        if (climax.climax.type === 'finalists') {
          expect(climax.climax.cards).toHaveLength(3);
          expect(climax.climax.cards.some((x) => x.GID === winner.GID)).toBe(true);
        }
      }

      // team wheel segments are proportional to real candidate counts
      for (const s of steps) {
        if (s.kind === 'team') {
          const total = s.segments.reduce((a, b) => a + b.count, 0);
          const idx = steps.indexOf(s);
          expect(total).toBe(steps[idx - 1]!.candidates);
          expect(s.segments.some((x) => x.team === winner.Team)).toBe(true);
          expect(s.display).toBe(s.segments.length <= 1 ? 'single' : s.segments.length > 16 ? 'reel' : 'wheel');
        }
      }
    }
  });

  it('adaptive GID keeps at least min(3, pool) candidates through GID reveals', () => {
    const rng = mulberry32(7);
    for (let i = 0; i < 200; i++) {
      const pool = randomRoster(rng, 5 + Math.floor(rng() * 300));
      const winner = pool[Math.floor(rng() * pool.length)]!;
      const plan = buildRevealPlan(winner, pool, { preset: 'epic', custom: defaultCustomReveal(), grand: false }, mulberry32(i));
      for (const s of plan.steps) if (s.kind === 'gid') expect(s.candidates).toBeGreaterThanOrEqual(Math.min(3, pool.length));
    }
  });

  it('is deterministic for the same seed', () => {
    const rng = mulberry32(1);
    const pool = randomRoster(rng, 100);
    const a = buildRevealPlan(pool[5]!, pool, { preset: 'epic', custom: defaultCustomReveal(), grand: true }, mulberry32(99));
    const b = buildRevealPlan(pool[5]!, pool, { preset: 'epic', custom: defaultCustomReveal(), grand: true }, mulberry32(99));
    expect(a).toEqual(b);
  });

  it('works with a single-person pool and adds a missing winner', () => {
    const w: Employee = { GID: '0001', Team: 'A', Level: 'P1', Job_Name: 'J', Employee: 'Solo' };
    const plan = buildRevealPlan(w, [], { preset: 'epic', custom: defaultCustomReveal(), grand: true }, mulberry32(3));
    expect(plan.poolSize).toBe(1);
    const climax = plan.steps.find((s) => s.kind === 'climax');
    expect(climax?.kind === 'climax' && climax.climax.type).toBe('decode');
  });

  it('epic duration is in the 45–70s ballpark and quick is short', () => {
    const rng = mulberry32(2);
    const pool = randomRoster(rng, 500);
    const epic = buildRevealPlan(pool[0]!, pool, { preset: 'epic', custom: defaultCustomReveal(), grand: true }, mulberry32(5));
    const quick = buildRevealPlan(pool[0]!, pool, { preset: 'quick', custom: defaultCustomReveal(), grand: false }, mulberry32(5));
    expect(epic.totalMs).toBeGreaterThan(35_000);
    expect(epic.totalMs).toBeLessThan(75_000);
    expect(quick.totalMs).toBeLessThan(14_000);
  });

  it('custom speed scales durations', () => {
    const rng = mulberry32(4);
    const pool = randomRoster(rng, 50);
    const c1 = buildRevealPlan(pool[0]!, pool, { preset: 'custom', custom: { ...defaultCustomReveal(), speed: 1 }, grand: false }, mulberry32(1));
    const c2 = buildRevealPlan(pool[0]!, pool, { preset: 'custom', custom: { ...defaultCustomReveal(), speed: 2 }, grand: false }, mulberry32(1));
    expect(c2.totalMs).toBeLessThan(c1.totalMs * 0.6);
  });
});

describe('helpers', () => {
  it('resolveClimax falls back grid → finalists → reel → decode', () => {
    expect(resolveClimax('grid', 10)).toBe('grid');
    expect(resolveClimax('grid', 3)).toBe('finalists');
    expect(resolveClimax('grid', 2)).toBe('reel');
    expect(resolveClimax('grid', 1)).toBe('decode');
    expect(resolveClimax('finalists', 2)).toBe('reel');
    expect(resolveClimax('reel', 1)).toBe('decode');
    expect(resolveClimax('decode', 100)).toBe('decode');
  });

  it('masks GIDs', () => {
    expect(maskGid('123457', [false, false, true, false, false, true])).toEqual(['_', '_', '3', '_', '_', '7']);
  });

  it('chooses presets per slot', () => {
    const s = { singlePreset: 'epic' as const, batchPreset: 'quick' as const, dramaticTopRanks: 3 };
    expect(presetForSlot('single', 1, s)).toEqual({ preset: 'epic', grand: true });
    expect(presetForSlot('batch', 1, s)).toEqual({ preset: 'epic', grand: true });
    expect(presetForSlot('batch', 3, s)).toEqual({ preset: 'epic', grand: false });
    expect(presetForSlot('batch', 4, s)).toEqual({ preset: 'quick', grand: false });
  });
});

describe('custom preset and scene options', () => {
  const mk = (n: number, teams: number): Employee[] =>
    Array.from({ length: n }, (_, i) => ({ GID: String(100000 + i * 7), Team: `T${i % teams}`, Level: `P${i % 4}`, Job_Name: `J${i % 3}`, Employee: `N${i}` }));
  const middleKinds = (plan: ReturnType<typeof buildRevealPlan>) => plan.steps.map((s) => s.kind).filter((k) => k !== 'prize' && k !== 'climax' && k !== 'final');

  it('plays clue scenes in exactly the configured order when auto-shuffle is off', () => {
    const pool = mk(400, 8);
    const custom = {
      ...defaultCustomReveal(),
      autoShuffle: false,
      stages: [
        { id: 'level' as const, enabled: true },
        { id: 'job' as const, enabled: true },
        { id: 'charge' as const, enabled: true },
        { id: 'team' as const, enabled: true },
        { id: 'gid' as const, enabled: false },
      ],
    };
    for (let seed = 1; seed <= 20; seed++) {
      const plan = buildRevealPlan(pool[seed]!, pool, { preset: 'custom', custom, grand: false }, mulberry32(seed));
      expect(middleKinds(plan)).toEqual(['level', 'job', 'charge', 'team']);
    }
  });

  it('skips disabled stages', () => {
    const pool = mk(200, 5);
    const custom = { ...defaultCustomReveal(), stages: defaultCustomReveal().stages.map((s) => ({ ...s, enabled: s.id === 'team' })) };
    const plan = buildRevealPlan(pool[3]!, pool, { preset: 'custom', custom, grand: false }, mulberry32(4));
    expect(middleKinds(plan)).toEqual(['team']);
  });

  it('shows a single team without spinning when only one team is left', () => {
    const pool = mk(60, 1);
    const plan = buildRevealPlan(pool[0]!, pool, { preset: 'standard', custom: defaultCustomReveal(), grand: false }, mulberry32(9));
    const team = plan.steps.find((s) => s.kind === 'team');
    expect(team && team.kind === 'team' && team.display).toBe('single');
    const multi = buildRevealPlan(mk(60, 4)[0]!, mk(60, 4), { preset: 'standard', custom: defaultCustomReveal(), grand: false }, mulberry32(9));
    const t2 = multi.steps.find((s) => s.kind === 'team');
    expect(t2 && t2.kind === 'team' && t2.display).toBe('wheel');
  });

  it('applies the charge style, and never changes the winner or clues', () => {
    const pool = mk(300, 6);
    const base = { preset: 'epic' as const, custom: defaultCustomReveal(), grand: false };
    const hdd = buildRevealPlan(pool[5]!, pool, { ...base, chargeStyle: 'hdd' }, mulberry32(3));
    const cd = buildRevealPlan(pool[5]!, pool, { ...base, chargeStyle: 'countdown' }, mulberry32(3));
    const ch = hdd.steps.find((s) => s.kind === 'charge');
    expect(ch && ch.kind === 'charge' && ch.style).toBe('hdd');
    const ch2 = cd.steps.find((s) => s.kind === 'charge');
    expect(ch2 && ch2.kind === 'charge' && ch2.style).toBe('countdown');
    expect(hdd.winner.GID).toBe(cd.winner.GID);
    expect(hdd.steps.map((s) => s.kind)).toEqual(cd.steps.map((s) => s.kind));
    const styles = new Set(
      Array.from({ length: 30 }, (_, i) => {
        const p = buildRevealPlan(pool[5]!, pool, { ...base, chargeStyle: 'random' }, mulberry32(i));
        const c = p.steps.find((s) => s.kind === 'charge');
        return c && c.kind === 'charge' ? c.style : null;
      }),
    );
    expect(styles).toEqual(new Set(['hdd', 'countdown']));
  });

  it('uses the custom preset for dramatic batch ranks when custom is the batch preset', () => {
    const s = { singlePreset: 'custom' as const, batchPreset: 'custom' as const, dramaticTopRanks: 3 };
    expect(presetForSlot('single', 1, s)).toEqual({ preset: 'custom', grand: true });
    expect(presetForSlot('batch', 1, s)).toEqual({ preset: 'custom', grand: true });
    expect(presetForSlot('batch', 5, s)).toEqual({ preset: 'custom', grand: false });
  });
});
