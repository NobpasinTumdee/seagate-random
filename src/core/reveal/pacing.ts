// Per-rank pacing rules: templates, validation, editing and conversion of old settings. Pure.

import type { CustomRevealConfig, EventSettings, PacingRule, PacingStyle, RevealPresetId, RoundMode, StageKind } from '../types';
import { presetForSlot } from './revealPlan';
import { climaxStage, effectiveSpeed, getStageDurationMs, resolveStageTiming, SPEED_MAX, SPEED_MIN, type StageVariant } from './timing';

const PRESETS: readonly RevealPresetId[] = ['quick', 'standard', 'epic', 'custom'];

export type PacingTemplateId = 'graduated' | 'allQuick' | 'allEpic';
const QUICK_REST: PacingStyle = { preset: 'quick', speedMultiplier: 1.5, advance: 'auto' };

export function pacingTemplate(id: PacingTemplateId): PacingRule[] {
  if (id === 'allQuick') return [{ fromRank: 1, toRank: null, preset: 'quick', speedMultiplier: 1, advance: 'inherit' }];
  if (id === 'allEpic') return [{ fromRank: 1, toRank: null, preset: 'epic', speedMultiplier: 1, advance: 'inherit' }];
  return [
    { fromRank: 1, toRank: 1, preset: 'epic', speedMultiplier: 1, advance: 'space' },
    { fromRank: 2, toRank: 3, preset: 'standard', speedMultiplier: 1, advance: 'inherit' },
    { fromRank: 4, toRank: null, ...QUICK_REST },
  ];
}

export const defaultSingleStyle = (): PacingStyle => ({ preset: 'epic', speedMultiplier: 1, advance: 'inherit' });

export const styleOf = ({ preset, speedMultiplier, advance }: PacingStyle): PacingStyle => ({ preset, speedMultiplier, advance });

// ---------- validation ----------

export interface PacingValidation {
  ok: boolean;
  /** Ranks covered by no rule. */
  missing: number[];
  /** Ranks covered by more than one rule. */
  overlapping: number[];
  /** Indexes of rules with an impossible range. */
  badRange: number[];
  /** Indexes of rules whose speed is out of range. */
  badSpeed: number[];
}

/** Ranks 1..slotCount must each be covered exactly once. `toRank: null` means "through the last rank". */
export function validatePacing(rules: readonly PacingRule[], slotCount: number): PacingValidation {
  const hits = new Array<number>(slotCount + 1).fill(0);
  const badRange: number[] = [];
  const badSpeed: number[] = [];
  rules.forEach((r, i) => {
    const to = r.toRank ?? slotCount;
    if (!(r.speedMultiplier >= SPEED_MIN && r.speedMultiplier <= SPEED_MAX)) badSpeed.push(i);
    if (!Number.isInteger(r.fromRank) || !Number.isInteger(to) || r.fromRank < 1 || to < r.fromRank || to > slotCount) badRange.push(i);
    for (let k = Math.max(1, r.fromRank); k <= Math.min(slotCount, to); k++) hits[k]!++;
  });
  const missing: number[] = [];
  const overlapping: number[] = [];
  for (let k = 1; k <= slotCount; k++) {
    if (hits[k] === 0) missing.push(k);
    if (hits[k]! > 1) overlapping.push(k);
  }
  return { ok: !missing.length && !overlapping.length && !badRange.length && !badSpeed.length, missing, overlapping, badRange, badSpeed };
}

/** Fit a template to a real number of prizes: rules past the end are dropped, open or long ones cut to the last rank. */
export function resolvePacing(rules: readonly PacingRule[], slotCount: number): PacingRule[] {
  return rules.filter((r) => !(r.fromRank > slotCount)).map((r) => ({ ...r, toRank: r.toRank === null ? slotCount : r.toRank >= r.fromRank ? Math.min(r.toRank, slotCount) : r.toRank }));
}

const sameStyle = (a: PacingStyle, b: PacingStyle) => a.preset === b.preset && a.speedMultiplier === b.speedMultiplier && a.advance === b.advance;

/**
 * Always returns rules that cover 1..slotCount exactly once, whatever the input: the first matching
 * rule wins and gaps play quick. Pacing is only presentation, so it must never stop a round.
 */
export function ensurePacing(rules: readonly PacingRule[], slotCount: number): PacingRule[] {
  const fitted = resolvePacing(rules, slotCount);
  if (validatePacing(fitted, slotCount).ok) return fitted;
  const out: PacingRule[] = [];
  for (let rank = 1; rank <= slotCount; rank++) {
    const hit = fitted.find((r) => rank >= r.fromRank && rank <= r.toRank!);
    const style = hit ? { ...styleOf(hit), speedMultiplier: Math.min(SPEED_MAX, Math.max(SPEED_MIN, hit.speedMultiplier || 1)) } : QUICK_REST;
    const prev = out[out.length - 1];
    if (prev && sameStyle(prev, style)) prev.toRank = rank;
    else out.push({ fromRank: rank, toRank: rank, ...style });
  }
  return out;
}

// ---------- editing ----------

/** Add quick rules for every rank that no rule covers. */
export function fillRemaining(rules: readonly PacingRule[], slotCount: number): PacingRule[] {
  const { missing } = validatePacing(resolvePacing(rules, slotCount), slotCount);
  const out = rules.slice();
  let start = 0;
  for (let i = 0; i < missing.length; i++) {
    if (missing[i + 1] === missing[i]! + 1) continue;
    out.push({ fromRank: missing[start]!, toRank: missing[i] === slotCount ? null : missing[i]!, ...QUICK_REST });
    start = i + 1;
  }
  return sortRules(out);
}

export const sortRules = (rules: readonly PacingRule[]) => rules.slice().sort((a, b) => a.fromRank - b.fromRank);

/** Change one rank only: the rule that covers it is split around it. */
export function setRankStyle(rules: readonly PacingRule[], rank: number, style: PacingStyle): PacingRule[] {
  const out: PacingRule[] = [{ fromRank: rank, toRank: rank, ...styleOf(style) }];
  for (const r of rules) {
    if (rank < r.fromRank || (r.toRank !== null && rank > r.toRank)) {
      out.push(r);
      continue;
    }
    if (r.fromRank < rank) out.push({ ...r, toRank: rank - 1 });
    if (r.toRank === null || r.toRank > rank) out.push({ ...r, fromRank: rank + 1 });
  }
  return sortRules(out);
}

// ---------- time estimate ----------

function typicalStages(preset: RevealPresetId, custom: CustomRevealConfig, grand: boolean): [StageKind, StageVariant][] {
  const finalStage: [StageKind, StageVariant] = ['final', { grand }];
  if (preset === 'quick') return [['prize', {}], ['charge', {}], ['climax_reel', {}], finalStage];
  if (preset === 'standard') return [['prize', {}], ['charge', {}], ['team', {}], ['gid', {}], ['climax_reel', {}], finalStage];
  if (preset === 'epic') return [['prize', {}], ['charge', {}], ['team', {}], ['level', {}], ['job', {}], ['gid', {}], ['gid', { gidDigits: 1 }], ['climax_reel', { fakeOut: true }], finalStage];
  return [['prize', {}], ...custom.stages.filter((s) => s.enabled).map((s): [StageKind, StageVariant] => [s.id, {}]), [climaxStage(custom.climax === 'random' ? 'reel' : custom.climax), { fakeOut: custom.fakeOut }], finalStage];
}

export interface PacingEstimate {
  ms: number;
  /** Number of times someone has to press Space during the reveals. */
  waits: number;
}

type EstimateSettings = Pick<EventSettings, 'stageTimings' | 'customReveal' | 'batchFlow' | 'continuousDelaySec'>;

/** Rough running time of a round, not counting the time spent waiting for Space. */
export function estimateRound(rules: readonly PacingRule[], slotCount: number, mode: RoundMode, settings: EstimateSettings): PacingEstimate {
  const pacing = ensurePacing(rules, slotCount);
  let ms = 0;
  let waits = 0;
  for (let rank = 1; rank <= slotCount; rank++) {
    const { preset } = pacing.find((r) => rank >= r.fromRank && rank <= r.toRank!)!;
    for (const [stage, variant] of typicalStages(preset, settings.customReveal, mode === 'single' || rank === 1)) {
      const t = resolveStageTiming(stage, rank, { pacing }, settings);
      const speed = effectiveSpeed(t.speed, preset, settings.customReveal);
      ms += getStageDurationMs(stage, preset, speed, variant);
      if (t.advance === 'space') waits++;
      else ms += t.holdAfterMs;
    }
  }
  if (mode === 'batch' && settings.batchFlow === 'continuous') ms += (slotCount - 1) * settings.continuousDelaySec * 1000;
  return { ms, waits };
}

// ---------- old data ----------

export interface LegacyPresets {
  singlePreset: RevealPresetId;
  batchPreset: RevealPresetId;
  dramaticTopRanks: number;
}

/** Old "top N dramatic, rest = batch preset" settings as rules that play exactly as before. */
export function legacyBatchPacing(old: LegacyPresets): PacingRule[] {
  const k = Math.max(0, Math.floor(old.dramaticTopRanks) || 0);
  const rule = (fromRank: number, toRank: number | null): PacingRule => ({ fromRank, toRank, preset: presetForSlot('batch', fromRank, old).preset, speedMultiplier: 1, advance: 'inherit' });
  const rest = rule(k + 1, null);
  if (k === 0) return [rest];
  const top = rule(1, k);
  return sameStyle(top, rest) ? [{ ...rest, fromRank: 1 }] : [top, rest];
}

export function normalizeStyle(raw: unknown, fallback: PacingStyle): PacingStyle {
  const v = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<PacingStyle>;
  return {
    preset: PRESETS.includes(v.preset!) ? v.preset! : fallback.preset,
    speedMultiplier: typeof v.speedMultiplier === 'number' && Number.isFinite(v.speedMultiplier) ? Math.min(SPEED_MAX, Math.max(SPEED_MIN, v.speedMultiplier)) : fallback.speedMultiplier,
    advance: v.advance === 'inherit' || v.advance === 'auto' || v.advance === 'space' ? v.advance : fallback.advance,
  };
}

/** Clean a stored rule list; null when it holds nothing usable. */
export function normalizeRules(raw: unknown): PacingRule[] | null {
  if (!Array.isArray(raw)) return null;
  const out: PacingRule[] = [];
  for (const r of raw as unknown[]) {
    if (typeof r !== 'object' || r === null) continue;
    const { fromRank, toRank } = r as Partial<PacingRule>;
    if (!Number.isInteger(fromRank) || (toRank !== null && !Number.isInteger(toRank))) continue;
    out.push({ fromRank: fromRank!, toRank: toRank!, ...normalizeStyle(r, QUICK_REST) });
  }
  return out.length ? out : null;
}
