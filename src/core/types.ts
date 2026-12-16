// Shared data model — pure TypeScript, no React imports.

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

export interface EventSettings {
  eventTitle: string;
  repeatPolicy: RepeatPolicy;
  forfeitedCanWinAgain: boolean;
  singlePreset: RevealPresetId;
  batchPreset: RevealPresetId;
  dramaticTopRanks: number;
  customReveal: CustomRevealConfig;
  chargeStyle: ChargeStyle;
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

/** Merge stored settings with defaults so older records gain new fields safely. */
export function normalizeSettings(s: Partial<EventSettings> | undefined): EventSettings {
  const d = defaultSettings();
  const merged = { ...d, ...(s ?? {}) };
  merged.customReveal = { ...d.customReveal, ...(s?.customReveal ?? {}) };
  return merged;
}

/** Stable GID ordering used everywhere a pool is sorted. */
export function compareGid(a: string, b: string): number {
  const c = a.localeCompare(b, 'en', { numeric: true });
  if (c !== 0) return c;
  // Tie-break (e.g. "012" vs "12") so the order is total and deterministic.
  return a < b ? -1 : a > b ? 1 : 0;
}
