// Shared data model — pure TypeScript, no React imports.

import { defaultSingleStyle, ensurePacing, legacyBatchPacing, normalizeRules, normalizeStyle, pacingTemplate } from './reveal/pacing';
import { defaultStageTimings, normalizeStageTimings } from './reveal/timing';

export interface Employee {
  Team: string;
  /** Always a string to preserve leading zeros. */
  GID: string;
  Employee: string;
  Job_Name: string;
  Level: string;
}

export type PrizeType = 'cash' | 'gold' | 'item';
/** 1 baht-weight of gold = 4 salung. Grams are never converted. */
export type GoldUnit = 'salung' | 'baht' | 'gram';

export interface Prize {
  type: PrizeType;
  cashAmount?: number;
  goldQty?: number;
  goldUnit?: GoldUnit;
  itemName?: string;
  itemNameEn?: string;
  note?: string;
}

export interface PrizeSlot {
  rank: number;
  prize: Prize;
}

export type RepeatPolicy = 'exclude' | 'include' | 'ask';
export type DrawStatus = 'revealing' | 'confirmed' | 'forfeited' | 'voided';
export type EligibilityDecision = 'pending' | 'keep' | 'remove';

export type RevealPresetId = 'quick' | 'standard' | 'epic' | 'custom';
export type ClueStageId = 'charge' | 'team' | 'level' | 'job' | 'gid';
/** Look of the charge scene. Visual only — never affects who wins. */
export type ChargeStyle = 'countdown' | 'hdd' | 'random';
export type ClimaxId = 'reel' | 'grid' | 'finalists' | 'decode';

export interface CustomRevealConfig {
  /** Ordered list of optional middle stages and whether each is enabled. */
  stages: { id: ClueStageId; enabled: boolean }[];
  autoShuffle: boolean;
  climax: ClimaxId | 'random';
  fakeOut: boolean;
  /** 0.5 – 2 */
  speed: number;
}

export type StageKind = 'prize' | 'charge' | 'team' | 'level' | 'job' | 'gid' | 'climax_reel' | 'climax_grid' | 'climax_finalists' | 'climax_decode' | 'final';
export type AdvanceMode = 'auto' | 'space';

export interface StageTiming {
  /** 0.25–3 (1 = normal, 2 = twice as fast, 0.5 = half speed). */
  speed: number;
  /** When the stage ends: continue by itself, or wait for Space. */
  advance: AdvanceMode;
  /** When auto: how long to hold before the next stage (0–5000). */
  holdAfterMs: number;
}
export type StageTimingMap = Record<StageKind, StageTiming>;

export interface PacingStyle {
  preset: RevealPresetId;
  /** 0.25–3, multiplied on top of every stage's own speed. */
  speedMultiplier: number;
  /** inherit = use the per-stage setting. */
  advance: 'inherit' | AdvanceMode;
}

export interface PacingRule extends PacingStyle {
  fromRank: number;
  /** null = through the last rank (templates only). */
  toRank: number | null;
}

export interface EventSettings {
  eventTitle: string;
  repeatPolicy: RepeatPolicy;
  forfeitedCanWinAgain: boolean;
  stageTimings: StageTimingMap;
  /** Starting rules for new batch rounds. */
  defaultBatchPacing: PacingRule[];
  /** Starting style for new single rounds. */
  defaultSinglePacing: PacingStyle;
  /** Before round 2. Kept only to convert old data; replaced by defaultSinglePacing. */
  singlePreset: RevealPresetId;
  /** Before round 2. Kept only to convert old data; replaced by defaultBatchPacing. */
  batchPreset: RevealPresetId;
  /** Before round 2. Kept only to convert old data; replaced by defaultBatchPacing. */
  dramaticTopRanks: number;
  customReveal: CustomRevealConfig;
  chargeStyle: ChargeStyle;
  /** Before round 2. Kept only to convert old data; replaced by stageTimings. */
  advanceMode: 'auto' | 'manual';
  batchFlow: 'step' | 'continuous';
  continuousDelaySec: number;
  stageCallTimerSec: number;
  effectsQuality: 'high' | 'medium' | 'low';
}

export interface LuckyEvent {
  id: string;
  name: string;
  createdAt: string;
  isRehearsal: boolean;
  settings: EventSettings;
  /** For rehearsal events: the real event whose roster/exclusions are shared. */
  parentEventId?: string;
}

export type RoundMode = 'single' | 'batch';
export type RoundStatus = 'in_progress' | 'completed' | 'cancelled';

export interface Round {
  id: string;
  eventId: string;
  mode: RoundMode;
  title?: string;
  slots: PrizeSlot[];
  revealSequence: number[];
  equalPrize: boolean;
  settingsSnapshot: EventSettings;
  /** Pacing by rank, fixed when the round is created. Covers every rank exactly once. */
  pacing: PacingRule[];
  status: RoundStatus;
  createdAt: string;
  completedAt?: string;
  cancelReason?: string;
}

export const RNG_METHOD = 'crypto.getRandomValues/rejection-sampling' as const;

export interface DrawRecord {
  id: string;
  eventId: string;
  roundId: string;
  rank: number;
  prize: Prize;
  winner: Employee;
  status: DrawStatus;
  eligibilityDecision: EligibilityDecision;
  eligibleCount: number;
  poolGids: string[];
  pickedIndex: number;
  poolHash: string;
  rngMethod: typeof RNG_METHOD;
  drawnAt: string;
  revealedAt?: string;
  statusChangedAt?: string;
  statusReason?: string;
  replacesDrawId?: string;
  isRehearsal: boolean;
}

export interface RosterRecord {
  eventId: string;
  employees: Employee[];
  importedAt: string;
  sourceFileName: string;
  report: RosterImportSummary;
}

export interface RosterImportSummary {
  total: number;
  valid: number;
  duplicates: number;
  invalid: number;
}

export interface ExclusionRecord {
  eventId: string;
  gids: string[];
  updatedAt: string;
  sources: string[];
}

export interface PrizePreset {
  id: string;
  name: string;
  createdAt: string;
  equalPrize: boolean;
  order: 'asc' | 'desc';
  slots: PrizeSlot[];
}

export interface MetaRecord {
  key: string;
  value: unknown;
}

export const DEFAULT_EVENT_TITLE = 'Seagate Team Building 2027 · Golden Lucky Draw';

export function defaultCustomReveal(): CustomRevealConfig {
  return {
    stages: [
      { id: 'charge', enabled: true },
      { id: 'team', enabled: true },
      { id: 'gid', enabled: true },
      { id: 'level', enabled: true },
      { id: 'job', enabled: false },
    ],
    autoShuffle: false,
    climax: 'random',
    fakeOut: true,
    speed: 1,
  };
}

export function defaultSettings(): EventSettings {
  return {
    eventTitle: DEFAULT_EVENT_TITLE,
    repeatPolicy: 'ask',
    forfeitedCanWinAgain: false,
    stageTimings: defaultStageTimings(),
    defaultBatchPacing: pacingTemplate('graduated'),
    defaultSinglePacing: defaultSingleStyle(),
    singlePreset: 'epic',
    batchPreset: 'quick',
    dramaticTopRanks: 3,
    customReveal: defaultCustomReveal(),
    chargeStyle: 'hdd',
    advanceMode: 'auto',
    batchFlow: 'step',
    continuousDelaySec: 6,
    stageCallTimerSec: 30,
    effectsQuality: 'high',
  };
}

/**
 * Turn stored settings of any age into complete current settings: missing or invalid new fields get
 * defaults, and settings saved before round 2 are converted so they play as they did.
 */
export function normalizeSettings(s: Partial<EventSettings> | undefined): EventSettings {
  const d = defaultSettings();
  const merged = { ...d, ...(s ?? {}) };
  merged.customReveal = { ...d.customReveal, ...(s?.customReveal ?? {}) };
  const isOld = s?.singlePreset !== undefined || s?.batchPreset !== undefined || s?.dramaticTopRanks !== undefined;
  merged.stageTimings = normalizeStageTimings(s?.stageTimings, s?.advanceMode === 'manual' ? 'space' : 'auto');
  merged.defaultBatchPacing = normalizeRules(s?.defaultBatchPacing) ?? (isOld ? legacyBatchPacing(merged) : d.defaultBatchPacing);
  merged.defaultSinglePacing = normalizeStyle(s?.defaultSinglePacing, normalizeStyle({ preset: s?.singlePreset }, d.defaultSinglePacing));
  return merged;
}

/** Rounds stored before round 2 have no pacing: build it from the settings they were created with. */
export function normalizeRound(r: Omit<Round, 'pacing'> & { pacing?: PacingRule[] }): Round {
  const settingsSnapshot = normalizeSettings(r.settingsSnapshot);
  // Snapshots older than the hard-disk charge scene played the countdown.
  if (r.settingsSnapshot && r.settingsSnapshot.chargeStyle === undefined) settingsSnapshot.chargeStyle = 'countdown';
  const rules = normalizeRules(r.pacing) ?? roundPacing(r.mode, settingsSnapshot);
  return { ...r, settingsSnapshot, pacing: ensurePacing(rules, r.slots.length) };
}

/** Default rules for a new round. */
export function roundPacing(mode: RoundMode, settings: Pick<EventSettings, 'defaultBatchPacing' | 'defaultSinglePacing'>): PacingRule[] {
  return mode === 'single' ? [{ fromRank: 1, toRank: 1, ...settings.defaultSinglePacing }] : settings.defaultBatchPacing;
}

/** Stable GID ordering used everywhere a pool is sorted. */
export function compareGid(a: string, b: string): number {
  const c = a.localeCompare(b, 'en', { numeric: true });
  if (c !== 0) return c;
  // Tie-break (e.g. "012" vs "12") so the order is total and deterministic.
  return a < b ? -1 : a > b ? 1 : 0;
}
