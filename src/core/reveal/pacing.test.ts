import { describe, expect, it } from 'vitest';
import { defaultCustomReveal, defaultSettings, normalizeRound, normalizeSettings, type EventSettings, type PacingRule, type RevealPresetId, type Round, type StageKind } from '../types';
import { roster } from '../../test/fixtures';
import { mulberry32 } from './fxRng';
import { ensurePacing, estimateRound, fillRemaining, legacyBatchPacing, pacingTemplate, resolvePacing, setRankStyle, validatePacing } from './pacing';
import { buildPreviewPlan } from './previewPlan';
import { buildRevealPlan, presetForSlot } from './revealPlan';
import { BASE_DURATIONS, getStageDurationMs, resolveStageTiming, ruleForRank, STAGE_KINDS } from './timing';

const rule = (fromRank: number, toRank: number | null, over: Partial<PacingRule> = {}): PacingRule => ({ fromRank, toRank, preset: 'quick', speedMultiplier: 1, advance: 'inherit', ...over });
const settings = (over: Partial<EventSettings> = {}) => ({ ...defaultSettings(), ...over });

describe('resolveStageTiming', () => {
  const s = settings();
  s.stageTimings.team = { speed: 2, advance: 'space', holdAfterMs: 700 };
  s.stageTimings.job = { speed: 0.5, advance: 'auto', holdAfterMs: 0 };
  const round = { pacing: [rule(1, 1, { advance: 'space' }), rule(2, 3, { speedMultiplier: 1.5 }), rule(4, 10, { advance: 'auto', speedMultiplier: 3 })] };

  it('inherit uses the stage setting; auto and space override it', () => {
    expect(resolveStageTiming('team', 2, round, s).advance).toBe('space');
    expect(resolveStageTiming('job', 2, round, s).advance).toBe('auto');
    expect(resolveStageTiming('job', 1, round, s).advance).toBe('space');
    expect(resolveStageTiming('team', 5, round, s).advance).toBe('auto');
    expect(resolveStageTiming('team', 5, round, s).holdAfterMs).toBe(700);
  });
  it('multiplies speeds and clamps to 0.25–4', () => {
    expect(resolveStageTiming('team', 2, round, s).speed).toBe(3);
    expect(resolveStageTiming('team', 9, round, s).speed).toBe(4);
    expect(resolveStageTiming('job', 1, { pacing: [rule(1, 1, { speedMultiplier: 0.25 })] }, s).speed).toBe(0.25);
  });
  it('the final never waits for Space here', () => {
    expect(resolveStageTiming('final', 1, round, s)).toMatchObject({ advance: 'auto', holdAfterMs: 0 });
  });
});

describe('getStageDurationMs', () => {
  it('2× halves and 0.5× doubles, for every stage and preset', () => {
    for (const preset of Object.keys(BASE_DURATIONS) as RevealPresetId[])
      for (const k of STAGE_KINDS) {
        const base = getStageDurationMs(k, preset, 1);
        expect(base).toBe(BASE_DURATIONS[preset][k]);
        expect(getStageDurationMs(k, preset, 2)).toBe(base / 2);
        expect(getStageDurationMs(k, preset, 0.5)).toBe(base * 2);
      }
  });
  it('keeps the lengths the show had before', () => {
    expect(getStageDurationMs('gid', 'epic', 1, { gidDigits: 4 })).toBe(3 * 1100 + 2600 + 400);
    expect(getStageDurationMs('climax_grid', 'epic', 1, { gridWaves: 3 })).toBe(2200 + 3 * 1400 + 1400);
    expect(getStageDurationMs('climax_reel', 'epic', 1, { fakeOut: true })).toBe(8800);
    expect(getStageDurationMs('team', 'epic', 1, { singleTeam: true })).toBe(3200);
    expect(getStageDurationMs('charge', 'quick', 1, { countdown: true })).toBe(2000);
    expect(getStageDurationMs('charge', 'epic', 1, { countdown: true })).toBe(4500);
    expect(getStageDurationMs('final', 'epic', 1, { grand: true })).toBe(8000);
  });
});

describe('validatePacing', () => {
  it('accepts complete rules and templates with an open end', () => {
    expect(validatePacing([rule(1, 1), rule(2, 3), rule(4, 10)], 10).ok).toBe(true);
    for (const id of ['graduated', 'allQuick', 'allEpic'] as const)
      for (const n of [1, 2, 3, 4, 10, 500]) expect(validatePacing(resolvePacing(pacingTemplate(id), n), n).ok).toBe(true);
  });
  it('names missing and overlapping ranks', () => {
    expect(validatePacing([rule(1, 2), rule(5, 6)], 7)).toMatchObject({ ok: false, missing: [3, 4, 7], overlapping: [] });
    expect(validatePacing([rule(1, 4), rule(3, null)], 6)).toMatchObject({ ok: false, missing: [], overlapping: [3, 4] });
    expect(validatePacing([], 2).missing).toEqual([1, 2]);
  });
  it('rejects bad ranges and speeds', () => {
    expect(validatePacing([rule(0, 3)], 3).badRange).toEqual([0]);
    expect(validatePacing([rule(1, 3), rule(3, 2)], 3).badRange).toEqual([1]);
    expect(validatePacing([rule(1, 9)], 3).badRange).toEqual([0]);
    expect(validatePacing([rule(1, 3, { speedMultiplier: 3.25 })], 3).badSpeed).toEqual([0]);
    expect(validatePacing([rule(1, 3, { speedMultiplier: Number.NaN })], 3).badSpeed).toEqual([0]);
  });
  it('ensurePacing always yields full coverage', () => {
    const rng = mulberry32(3);
    for (let i = 0; i < 300; i++) {
      const n = 1 + Math.floor(rng() * 20);
      const rules = Array.from({ length: Math.floor(rng() * 5) }, () => rule(Math.floor(rng() * 25), rng() < 0.2 ? null : Math.floor(rng() * 25), { speedMultiplier: rng() * 5 }));
      expect(validatePacing(ensurePacing(rules, n), n).ok).toBe(true);
    }
  });
});

describe('editing rules', () => {
  it('setRankStyle splits only the rule that covers the rank', () => {
    const out = setRankStyle([rule(1, null)], 5, { preset: 'epic', speedMultiplier: 1, advance: 'space' });
    expect(out.map((r) => [r.fromRank, r.toRank, r.preset])).toEqual([[1, 4, 'quick'], [5, 5, 'epic'], [6, null, 'quick']]);
    expect(validatePacing(resolvePacing(out, 10), 10).ok).toBe(true);
    expect(validatePacing(resolvePacing(out, 5), 5).ok).toBe(true);
  });
  it('fillRemaining closes every gap', () => {
    const out = fillRemaining([rule(2, 3, { preset: 'epic' }), rule(6, 6)], 9);
    expect(validatePacing(resolvePacing(out, 9), 9).ok).toBe(true);
    expect(ruleForRank(out, 2)?.preset).toBe('epic');
  });
});

describe('graduated batch of 10', () => {
  it('rank 1 epic + Space everywhere, 2–3 standard, 4–10 quick and automatic', () => {
    const s = settings();
    const pacing = ensurePacing(pacingTemplate('graduated'), 10);
    const pool = roster(200);
    for (let rank = 1; rank <= 10; rank++) {
      const plan = buildRevealPlan(pool[rank]!, pool, { preset: ruleForRank(pacing, rank)!.preset, custom: s.customReveal, grand: rank === 1, chargeStyle: 'hdd', timing: (k) => resolveStageTiming(k, rank, { pacing }, s) }, mulberry32(rank));
      const middle = plan.steps.slice(0, -1);
      expect(ruleForRank(pacing, rank)!.preset).toBe(rank === 1 ? 'epic' : rank <= 3 ? 'standard' : 'quick');
      expect(middle.every((x) => x.advance === (rank === 1 ? 'space' : 'auto'))).toBe(true);
      expect(middle.every((x) => x.speed === (rank > 3 ? 1.5 : 1) && x.durationMs === x.baseMs / x.speed)).toBe(true);
    }
    const est = estimateRound(pacing, 10, 'batch', s);
    expect(est.waits).toBeGreaterThan(5);
    expect(est.ms).toBeGreaterThan(120_000);
    expect(est.ms).toBeLessThan(360_000);
  });
  it('timing never changes what is shown', () => {
    const pool = roster(80);
    const cfg = { preset: 'epic' as const, custom: defaultCustomReveal(), grand: true };
    const strip = (p: ReturnType<typeof buildRevealPlan>) => p.steps.map(({ speed: _s, durationMs: _d, advance: _a, holdAfterMs: _h, ...rest }) => rest);
    const a = buildRevealPlan(pool[7]!, pool, cfg, mulberry32(9));
    const b = buildRevealPlan(pool[7]!, pool, { ...cfg, timing: () => ({ speed: 3, advance: 'space', holdAfterMs: 0 }) }, mulberry32(9));
    expect(strip(b)).toEqual(strip(a));
    expect(b.totalMs).toBeCloseTo(a.totalMs / 3);
  });
});

describe('normalizeSettings', () => {
  const old = (over: Record<string, unknown>) => {
    const { stageTimings: _a, defaultBatchPacing: _b, defaultSinglePacing: _c, ...rest } = defaultSettings();
    return { ...rest, ...over } as Partial<EventSettings>;
  };
  it('manual → every stage Space, auto → every stage Auto', () => {
    expect(STAGE_KINDS.every((k) => normalizeSettings(old({ advanceMode: 'manual' })).stageTimings[k].advance === 'space')).toBe(true);
    expect(STAGE_KINDS.every((k) => normalizeSettings(old({ advanceMode: 'auto' })).stageTimings[k].advance === 'auto')).toBe(true);
  });
  it('dramaticTopRanks + batchPreset → rules; singlePreset → single style', () => {
    const n = normalizeSettings(old({ dramaticTopRanks: 5, batchPreset: 'standard', singlePreset: 'custom' }));
    expect(n.defaultBatchPacing).toEqual([rule(1, 5, { preset: 'epic' }), rule(6, null, { preset: 'standard' })]);
    expect(n.defaultSinglePacing).toEqual({ preset: 'custom', speedMultiplier: 1, advance: 'inherit' });
    expect(normalizeSettings(old({ dramaticTopRanks: 0, batchPreset: 'quick' })).defaultBatchPacing).toEqual([rule(1, null)]);
    expect(normalizeSettings(old({ dramaticTopRanks: 3, batchPreset: 'epic' })).defaultBatchPacing).toEqual([rule(1, null, { preset: 'epic' })]);
  });
  it('converted rules pick the same preset as before for every rank', () => {
    for (const batchPreset of ['quick', 'standard', 'epic', 'custom'] as const)
      for (const dramaticTopRanks of [0, 1, 3, 20]) {
        const o = { singlePreset: 'epic' as const, batchPreset, dramaticTopRanks };
        const rules = legacyBatchPacing(o);
        for (let r = 1; r <= 12; r++) expect(ruleForRank(rules, r)?.preset).toBe(presetForSlot('batch', r, o).preset);
      }
  });
  it('unknown values fall back, valid new values survive and win over old ones', () => {
    const n = normalizeSettings(old({ advanceMode: 'manual', stageTimings: { prize: { speed: 99, advance: 'later', holdAfterMs: -5 }, team: { speed: 'x' }, job: { speed: 2, advance: 'auto', holdAfterMs: 900 }, bogus: {} }, defaultBatchPacing: [{ fromRank: 1, toRank: null, preset: 'nope', speedMultiplier: 'x', advance: 'x' }, 7], defaultSinglePacing: 'x' }));
    expect(n.stageTimings.prize).toEqual({ speed: 3, advance: 'space', holdAfterMs: 0 });
    expect(n.stageTimings.team.speed).toBe(1);
    expect(n.stageTimings.job).toEqual({ speed: 2, advance: 'auto', holdAfterMs: 900 });
    expect(Object.keys(n.stageTimings)).toHaveLength(STAGE_KINDS.length);
    expect(n.defaultBatchPacing).toEqual([rule(1, null, { speedMultiplier: 1.5, advance: 'auto' })]);
    expect(n.defaultSinglePacing.preset).toBe('epic');
  });
  it('empty input gives defaults, and normalizing twice changes nothing', () => {
    expect(normalizeSettings(undefined)).toEqual(defaultSettings());
    const once = normalizeSettings(old({ advanceMode: 'manual', dramaticTopRanks: 2 }));
    expect(normalizeSettings(once)).toEqual(once);
  });
  it('gives old rounds pacing from their own snapshot', () => {
    const { chargeStyle: _x, ...snap } = old({ advanceMode: 'manual', dramaticTopRanks: 2, batchPreset: 'standard' });
    const raw = { id: 'r', eventId: 'e', mode: 'batch', slots: Array.from({ length: 5 }, (_, i) => ({ rank: i + 1, prize: { type: 'cash' } })), revealSequence: [5, 4, 3, 2, 1], equalPrize: true, settingsSnapshot: snap, status: 'in_progress', createdAt: '' } as unknown as Round;
    const r = normalizeRound(raw);
    expect(r.pacing).toEqual([rule(1, 2, { preset: 'epic' }), rule(3, 5, { preset: 'standard' })]);
    expect(resolveStageTiming('team', 3, r, r.settingsSnapshot).advance).toBe('space');
    expect(r.settingsSnapshot.chargeStyle).toBe('countdown');
    const single = normalizeRound({ ...raw, mode: 'single', slots: raw.slots.slice(0, 1) });
    expect(single.pacing).toEqual([rule(1, 1, { preset: 'epic' })]);
  });
});

describe('buildPreviewPlan', () => {
  it('shows exactly the requested stage, with a normal, tiny or empty roster', () => {
    const s = settings();
    s.stageTimings.team = { speed: 0.5, advance: 'space', holdAfterMs: 0 };
    for (const people of [roster(300), roster(1), []])
      for (const k of STAGE_KINDS as StageKind[]) {
        const plan = buildPreviewPlan(k, people, s, mulberry32(5));
        expect(plan.steps.map((x) => x.stage)).toEqual([k]);
      }
    expect(buildPreviewPlan('team', roster(300), s, mulberry32(1)).steps[0]).toMatchObject({ speed: 0.5, advance: 'space', durationMs: 14400 });
  });
});
