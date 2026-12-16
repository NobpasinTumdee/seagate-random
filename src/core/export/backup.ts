import type { DrawRecord, ExclusionRecord, LuckyEvent, MetaRecord, PrizePreset, RosterRecord, Round } from '../types';

export const SCHEMA_VERSION = 1;

export interface BackupStores {
  events: LuckyEvent[];
  rosters: RosterRecord[];
  exclusions: ExclusionRecord[];
  rounds: Round[];
  draws: DrawRecord[];
  prizePresets: PrizePreset[];
  meta: MetaRecord[];
}

export interface BackupFile {
  app: 'seagate-lucky-draw';
  kind: 'backup';
  schemaVersion: number;
  exportedAt: string;
  stores: BackupStores;
}

export const STORE_NAMES = ['events', 'rosters', 'exclusions', 'rounds', 'draws', 'prizePresets', 'meta'] as const;
export type StoreName = (typeof STORE_NAMES)[number];

const KEY_OF: Record<StoreName, string> = {
  events: 'id',
  rosters: 'eventId',
  exclusions: 'eventId',
  rounds: 'id',
  draws: 'id',
  prizePresets: 'id',
  meta: 'key',
};

export function buildBackup(stores: BackupStores, exportedAt: Date): BackupFile {
  return { app: 'seagate-lucky-draw', kind: 'backup', schemaVersion: SCHEMA_VERSION, exportedAt: exportedAt.toISOString(), stores };
}

export type BackupErrorCode = 'invalidJson' | 'notBackup' | 'newerSchema' | 'badStore';

export type BackupValidation = { ok: true; backup: BackupFile; counts: Record<StoreName, number> } | { ok: false; error: BackupErrorCode; detail?: string };

export function validateBackup(value: unknown): BackupValidation {
  if (typeof value !== 'object' || value === null) return { ok: false, error: 'notBackup' };
  const v = value as Partial<BackupFile>;
  if (v.app !== 'seagate-lucky-draw' || v.kind !== 'backup' || typeof v.stores !== 'object' || v.stores === null) {
    return { ok: false, error: 'notBackup' };
  }
  if (typeof v.schemaVersion !== 'number' || v.schemaVersion > SCHEMA_VERSION) return { ok: false, error: 'newerSchema' };
  const counts = {} as Record<StoreName, number>;
  for (const name of STORE_NAMES) {
    const arr = (v.stores as unknown as Record<string, unknown>)[name];
    if (!Array.isArray(arr)) return { ok: false, error: 'badStore', detail: name };
    const key = KEY_OF[name];
    for (const item of arr) {
      if (typeof item !== 'object' || item === null || typeof (item as Record<string, unknown>)[key] !== 'string') {
        return { ok: false, error: 'badStore', detail: name };
      }
    }
    counts[name] = arr.length;
  }
  return { ok: true, backup: v as BackupFile, counts };
}

export function parseBackupText(text: string): BackupValidation {
  try {
    return validateBackup(JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text));
  } catch (e) {
    return { ok: false, error: 'invalidJson', detail: e instanceof Error ? e.message : String(e) };
  }
}
