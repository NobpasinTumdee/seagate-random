import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { parseBackupText } from '../core/export/backup';
import { defaultSettings, type EventSettings, type LuckyEvent, type Round } from '../core/types';
import { validatePacing } from '../core/reveal/pacing';
import { draw, roster } from '../test/fixtures';
import { createRound, dumpAll, getCurrentContext, loadEventData, restoreAll, updateEventSettings } from './repo';
import { openLuckyDb, type DB } from './schema';

const open: DB[] = [];
let n = 0;
const fresh = async () => {
  const db = await openLuckyDb(`migration-${++n}`);
  open.push(db);
  return db;
};
afterEach(() => open.splice(0).forEach((d) => d.close()));

/** Data exactly as the app stored it before round 2: no stageTimings, no pacing. */
function oldStores() {
  const { stageTimings: _a, defaultBatchPacing: _b, defaultSinglePacing: _c, ...rest } = defaultSettings();
  const settings = { ...rest, eventTitle: 'Old event', advanceMode: 'manual', batchPreset: 'standard', dramaticTopRanks: 1 } as unknown as EventSettings;
  const people = roster(20);
  const { pacing: _p, ...oldRound } = { id: 'r1', eventId: 'e1', mode: 'batch', slots: [1, 2, 3].map((rank) => ({ rank, prize: { type: 'cash' as const, cashAmount: 100 } })), revealSequence: [3, 2, 1], equalPrize: true, settingsSnapshot: settings, status: 'in_progress', createdAt: '2027-01-01T00:00:00Z', pacing: undefined } as unknown as Round;
  return {
    events: [{ id: 'e1', name: 'Old event', createdAt: '2027-01-01T00:00:00Z', isRehearsal: false, settings }, { id: 'e2', name: 'Old event', createdAt: '2027-01-01T00:00:01Z', isRehearsal: true, parentEventId: 'e1', settings }] as LuckyEvent[],
    rosters: [{ eventId: 'e1', employees: people, importedAt: '', sourceFileName: 'x.json', report: { total: 20, valid: 20, duplicates: 0, invalid: 0 } }],
    exclusions: [{ eventId: 'e1', gids: [people[0]!.GID], updatedAt: '', sources: [] }],
    rounds: [oldRound as Round],
    draws: [draw({ id: 'd1', winner: people[3]!, rank: 3, status: 'revealing' })],
    prizePresets: [],
    meta: [{ key: 'activeEventId', value: 'e1' }],
  };
}
const oldBackup = () => JSON.stringify({ app: 'seagate-lucky-draw', kind: 'backup', schemaVersion: 1, exportedAt: '2027-01-01T00:00:00Z', stores: oldStores() });

describe('data saved before round 2', () => {
  it('an old backup restores, keeps every record and plays as before', async () => {
    const db = await fresh();
    const v = parseBackupText(oldBackup());
    if (!v.ok) throw new Error(v.error);
    await restoreAll(db, v.backup);
    expect(JSON.parse(JSON.stringify(await dumpAll(db)))).toEqual(JSON.parse(JSON.stringify(v.backup.stores)));

    const ctx = await getCurrentContext(db);
    expect(ctx.event.settings.stageTimings.team.advance).toBe('space');
    expect(ctx.event.settings.defaultBatchPacing.map((r) => [r.fromRank, r.toRank, r.preset])).toEqual([[1, 1, 'epic'], [2, null, 'standard']]);
    const data = await loadEventData(db, ctx.event);
    expect(data.roster).toHaveLength(20);
    expect(data.exclusions).toHaveLength(1);
    expect(data.draws[0]).toMatchObject({ id: 'd1', status: 'revealing' });
    expect(data.rounds[0]!.pacing.map((r) => [r.fromRank, r.toRank, r.preset])).toEqual([[1, 1, 'epic'], [2, 3, 'standard']]);
  });

  it('changing settings mid-round leaves the round pacing alone', async () => {
    const db = await fresh();
    const v = parseBackupText(oldBackup());
    if (!v.ok) throw new Error(v.error);
    await restoreAll(db, v.backup);
    const { event } = await getCurrentContext(db);
    const before = (await loadEventData(db, event)).rounds[0]!;
    await updateEventSettings(db, 'e1', { ...event.settings, defaultBatchPacing: [{ fromRank: 1, toRank: null, preset: 'quick', speedMultiplier: 3, advance: 'auto' }] });
    expect((await loadEventData(db, event)).rounds[0]).toEqual(before);
  });

  it('new rounds store full pacing, given or from the defaults', async () => {
    const db = await fresh();
    const stores = oldStores();
    await restoreAll(db, { ...(JSON.parse(oldBackup()) as Parameters<typeof restoreAll>[1]), stores: { ...stores, rounds: [], draws: [] } });
    const slots = Array.from({ length: 6 }, (_, i) => ({ rank: i + 1, prize: { type: 'cash' as const, cashAmount: 1 } }));
    const r = await createRound(db, 'e1', { mode: 'batch', slots, revealSequence: [6, 5, 4, 3, 2, 1], equalPrize: true });
    expect(validatePacing(r.pacing, 6).ok).toBe(true);
    expect((await db.get('rounds', r.id))!.pacing).toEqual(r.pacing);
    expect(r.pacing.every((x) => x.toRank !== null)).toBe(true);
  });
});
