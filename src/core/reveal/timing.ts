// Single source of truth for how long every reveal stage takes. Pure.
// Scenes run in "base time" (as if speed were 1) and their clock is scaled by the stage speed.

import type { AdvanceMode, ClimaxId, CustomRevealConfig, PacingRule, RevealPresetId, StageKind, StageTiming, StageTimingMap } from '../types';

export const STAGE_KINDS: readonly StageKind[] = ['prize', 'charge', 'team', 'level', 'job', 'gid', 'climax_reel', 'climax_grid', 'climax_finalists', 'climax_decode', 'final'];

export const SPEED_MIN = 0.25;
export const SPEED_MAX = 3;
/** Upper limit after stage speed × rank multiplier. */
export const EFFECTIVE_SPEED_MAX = 4;
export const HOLD_MAX_MS = 5000;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

// Choreography lengths shared by the duration table and the scenes, so they cannot drift apart.
export const GID_T = { lead: 900, digit: 1100, slow: 1500, tail: 600 };
export const GRID_T = { first: 2200, wave: 1400, end: 400, tail: 1400 };
export const FINALISTS_T = { first: 2000, step: 2300, tail: 1400 };
export const REEL_T = { landHold: 1200, fakeHold: 800, glitch: 600, slide: 1400 };

const TYPICAL_GID_DIGITS = 2;
const TYPICAL_WAVES = 4;
const REEL_FAKE_EXTRA = REEL_T.fakeHold + REEL_T.glitch + REEL_T.slide;
const COUNTDOWN_SAVES = { long: 700, short: 400 };

const FULL: Record<StageKind, number> = {
  prize: 5000,
  charge: 5200,
  team: 7200,
  level: 3800,
  job: 4200,
  gid: GID_T.lead + (TYPICAL_GID_DIGITS - 1) * GID_T.digit + GID_T.slow + GID_T.tail,
  climax_reel: 6000,
  climax_grid: GRID_T.first + TYPICAL_WAVES * GRID_T.wave + GRID_T.tail,
  climax_finalists: FINALISTS_T.first + 2 * FINALISTS_T.step + FINALISTS_T.tail,
  climax_decode: 4500,
  final: 3500,
};

/** Milliseconds at speed 1 for the typical version of each stage. */
export const BASE_DURATIONS: Record<RevealPresetId, Record<StageKind, number>> = {
  quick: { ...FULL, prize: 3000, charge: 2400, climax_reel: 4500 },
  standard: FULL,
  epic: FULL,
  custom: FULL,
};

/** What makes one showing of a stage longer or shorter than the typical one. */
export interface StageVariant {
  gidDigits?: number;
  gridWaves?: number;
  /** Only one team left: the name is shown without a spin. */
  singleTeam?: boolean;
  fakeOut?: boolean;
  /** 3-2-1 countdown instead of the hard-disk scene. */
  countdown?: boolean;
  grand?: boolean;
}

function variantExtraMs(stage: StageKind, preset: RevealPresetId, v: StageVariant): number {
  switch (stage) {
    case 'gid':
      return ((v.gidDigits ?? TYPICAL_GID_DIGITS) - TYPICAL_GID_DIGITS) * GID_T.digit;
    case 'climax_grid':
      return ((v.gridWaves ?? TYPICAL_WAVES) - TYPICAL_WAVES) * GRID_T.wave;
    case 'climax_reel':
      return v.fakeOut ? REEL_FAKE_EXTRA : 0;
    case 'team':
      return v.singleTeam ? -4000 : 0;
    case 'charge':
      return v.countdown ? -(preset === 'quick' ? COUNTDOWN_SAVES.short : COUNTDOWN_SAVES.long) : 0;
    case 'final':
      return v.grand ? 4500 : 0;
    default:
      return 0;
  }
}

export function getStageDurationMs(stage: StageKind, preset: RevealPresetId, speed: number, variant: StageVariant = {}): number {
  return (BASE_DURATIONS[preset][stage] + variantExtraMs(stage, preset, variant)) / speed;
}

export const climaxStage = (c: ClimaxId): StageKind => `climax_${c}`;

export function defaultStageTimings(advance: AdvanceMode = 'auto'): StageTimingMap {
  return Object.fromEntries(STAGE_KINDS.map((k) => [k, { speed: 1, advance, holdAfterMs: 0 }])) as StageTimingMap;
}

/** Replace anything missing or invalid with its default. */
export function normalizeStageTimings(raw: unknown, fallbackAdvance: AdvanceMode = 'auto'): StageTimingMap {
  const out = defaultStageTimings(fallbackAdvance);
  if (typeof raw !== 'object' || raw === null) return out;
  for (const k of STAGE_KINDS) {
    const v = (raw as Record<string, unknown>)[k];
    if (typeof v !== 'object' || v === null) continue;
    const { speed, advance, holdAfterMs } = v as Partial<StageTiming>;
    if (typeof speed === 'number' && Number.isFinite(speed)) out[k].speed = clamp(speed, SPEED_MIN, SPEED_MAX);
    if (advance === 'auto' || advance === 'space') out[k].advance = advance;
    if (typeof holdAfterMs === 'number' && Number.isFinite(holdAfterMs)) out[k].holdAfterMs = clamp(holdAfterMs, 0, HOLD_MAX_MS);
  }
  return out;
}

export function ruleForRank(pacing: readonly PacingRule[], rank: number): PacingRule | undefined {
  return pacing.find((r) => rank >= r.fromRank && (r.toRank === null || rank <= r.toRank));
}

/** Timing of one stage for one rank: the stage setting combined with the round's pacing rule. */
export function resolveStageTiming(stage: StageKind, rank: number, round: { pacing: readonly PacingRule[] }, settings: { stageTimings: StageTimingMap }): StageTiming {
  const base = settings.stageTimings[stage];
  const rule = ruleForRank(round.pacing, rank);
  const advance = !rule || rule.advance === 'inherit' ? base.advance : rule.advance;
  return {
    speed: clamp(base.speed * (rule?.speedMultiplier ?? 1), SPEED_MIN, EFFECTIVE_SPEED_MAX),
    // The final is where the reveal ends; what follows is decided by batchFlow.
    advance: stage === 'final' ? 'auto' : advance,
    holdAfterMs: stage === 'final' ? 0 : base.holdAfterMs,
  };
}

/** The custom preset has its own speed slider on top of the stage and rank speeds. */
export function effectiveSpeed(speed: number, preset: RevealPresetId, custom: Pick<CustomRevealConfig, 'speed'>): number {
  return preset === 'custom' ? clamp(speed * clamp(custom.speed || 1, 0.5, 2), SPEED_MIN, EFFECTIVE_SPEED_MAX) : speed;
}
