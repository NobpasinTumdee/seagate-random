import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { DrawRecord, ExclusionRecord, LuckyEvent, MetaRecord, PrizePreset, RosterRecord, Round } from '../core/types';
import { SCHEMA_VERSION } from '../core/export/backup';

export const DB_NAME = 'seagate-lucky-draw';
export const DB_VERSION = 1;

export interface LuckyDB extends DBSchema {
  events: { key: string; value: LuckyEvent };
  rosters: { key: string; value: RosterRecord };
  exclusions: { key: string; value: ExclusionRecord };
  rounds: { key: string; value: Round; indexes: { eventId: string; status: string } };
  draws: { key: string; value: DrawRecord; indexes: { eventId: string; roundId: string; status: string; drawnAt: string } };
  prizePresets: { key: string; value: PrizePreset };
  meta: { key: string; value: MetaRecord };
}

export type DB = IDBPDatabase<LuckyDB>;

export async function openLuckyDb(name = DB_NAME): Promise<DB> {
  return openDB<LuckyDB>(name, DB_VERSION, {
    upgrade(db, oldVersion, _newVersion, tx) {
      // Each block migrates from one version to the next; add new `if (oldVersion < N)` blocks for future versions.
      if (oldVersion < 1) {
        db.createObjectStore('events', { keyPath: 'id' });
        db.createObjectStore('rosters', { keyPath: 'eventId' });
        db.createObjectStore('exclusions', { keyPath: 'eventId' });
        const rounds = db.createObjectStore('rounds', { keyPath: 'id' });
        rounds.createIndex('eventId', 'eventId');
        rounds.createIndex('status', 'status');
        const draws = db.createObjectStore('draws', { keyPath: 'id' });
        draws.createIndex('eventId', 'eventId');
        draws.createIndex('roundId', 'roundId');
        draws.createIndex('status', 'status');
        draws.createIndex('drawnAt', 'drawnAt');
        db.createObjectStore('prizePresets', { keyPath: 'id' });
        db.createObjectStore('meta', { keyPath: 'key' });
        void tx.objectStore('meta').put({ key: 'schemaVersion', value: SCHEMA_VERSION });
      }
    },
    blocked() {
      // Another tab holds an older version open; it will be asked to close via `versionchange`.
    },
  });
}

/** Ask the browser not to evict our data under storage pressure. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      if (await navigator.storage.persisted()) return true;
      return await navigator.storage.persist();
    }
  } catch {
    // ignore — persistence is best-effort
  }
  return false;
}

export function newId(): string {
  return crypto.randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}
