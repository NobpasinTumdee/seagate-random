import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { openLuckyDb, type DB } from '../../db/schema';
import {
  cancelRound,
  changeRepeatPolicy,
  clearRehearsalData,
  confirmDraw,
  createEvent,
  createRound,
  dumpAll,
  forfeitDraw,
  getCurrentContext,
  listDraws,
  listRounds,
  loadEventData,
  reopenRound,
  RepoError,
  restoreAll,
  saveExclusions,
  saveRoster,
  setDecisions,
  setRehearsalMode,
  updateEventSettings,
} from '../../db/repo';
import { drawNext } from './drawService';
import { verifyDraw } from './verify';
import { getEligiblePool } from './eligibility';
import { buildBackup } from '../export/backup';
import { roster, cash1000 } from '../../test/fixtures';
import type { LuckyEvent } from '../types';

let db: DB;
let ev: LuckyEvent;
let n = 0;
const R = roster(20);

async function setup(policy: LuckyEvent['settings']['repeatPolicy'] = 'exclude') {
  db = await openLuckyDb(`test-${Date.now()}-${n++}`);
  ev = await createEvent(db, 'Test');
  ev = await updateEventSettings(db, ev.id, { ...ev.settings, repeatPolicy: policy });
  await saveRoster(db, ev.id, R, 'r.json', { total: 20, valid: 20, duplicates: 0, invalid: 0 });
}

function batch(nSlots: number) {
  return {
    mode: 'batch' as const,
    slots: Array.from({ length: nSlots }, (_, i) => ({ rank: i + 1, prize: cash1000 })),
    revealSequence: Array.from({ length: nSlots }, (_, i) => nSlots - i),
    equalPrize: true,
  };
}

beforeEach(async () => {
  await setup();
});

describe('drawService', () => {
  it('commits a revealing record before returning (commit-before-reveal) and it verifies', async () => {
    const round = await createRound(db, ev.id, batch(1));
    const res = await drawNext({ db }, ev.id, round.id);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const stored = (await listDraws(db, ev.id))[0]!;
    expect(stored).toEqual(res.draw);
    expect(stored.status).toBe('revealing');
    expect(stored.poolGids).toHaveLength(20);
    expect(stored.eligibleCount).toBe(20);
    expect(stored.poolGids[stored.pickedIndex]).toBe(stored.winner.GID);
    expect(stored.rngMethod).toBe('crypto.getRandomValues/rejection-sampling');
    expect((await verifyDraw(stored)).ok).toBe(true);
    expect((await verifyDraw({ ...stored, pickedIndex: (stored.pickedIndex + 1) % 20 })).indexOk).toBe(false);
    expect((await verifyDraw({ ...stored, poolGids: stored.poolGids.slice(1) })).hashOk).toBe(false);
  });

  it('a failed write yields no winner and leaves the DB unchanged', async () => {
    const round = await createRound(db, ev.id, batch(2));
    const ok = await drawNext({ db, newId: () => 'fixed-id' }, ev.id, round.id);
    expect(ok.ok).toBe(true);
    await confirmDraw(db, 'fixed-id');
    // Second draw reuses the same id → add() fails with ConstraintError.
    const fail = await drawNext({ db, newId: () => 'fixed-id' }, ev.id, round.id);
    expect(fail).toMatchObject({ ok: false, reason: 'dbError' });
    expect(await listDraws(db, ev.id)).toHaveLength(1);
  });

  it('two concurrent calls produce exactly one draw', async () => {
    const round = await createRound(db, ev.id, batch(3));
    const [a, b] = await Promise.all([drawNext({ db }, ev.id, round.id), drawNext({ db }, ev.id, round.id)]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    expect(await listDraws(db, ev.id)).toHaveLength(1);
    // a further call while one is revealing is refused (resume, never redraw)
    expect(await drawNext({ db }, ev.id, round.id)).toMatchObject({ ok: false, reason: 'revealingExists' });
  });

  it('batch: never repeats within a round, follows revealSequence and completes', async () => {
    const round = await createRound(db, ev.id, batch(5));
    const winners: string[] = [];
    const ranks: number[] = [];
    for (let i = 0; i < 5; i++) {
      const r = await drawNext({ db }, ev.id, round.id);
      if (!r.ok) throw new Error(r.reason);
      winners.push(r.draw.winner.GID);
      ranks.push(r.draw.rank);
      expect(r.draw.eligibleCount).toBe(20 - i);
      const c = await confirmDraw(db, r.draw.id);
      expect(c.roundCompleted).toBe(i === 4);
    }
    expect(new Set(winners).size).toBe(5);
    expect(ranks).toEqual([5, 4, 3, 2, 1]);
    expect((await listRounds(db, ev.id))[0]!.status).toBe('completed');
    expect(await drawNext({ db }, ev.id, round.id)).toMatchObject({ ok: false, reason: 'roundNotActive' });
  });

  it('uses the injected random index', async () => {
    const round = await createRound(db, ev.id, batch(1));
    const r = await drawNext({ db, random: () => 7 }, ev.id, round.id);
    if (!r.ok) throw new Error();
    expect(r.draw.pickedIndex).toBe(7);
    expect(r.draw.winner.GID).toBe(R[7]!.GID);
  });

  it('blocks rounds larger than the eligible pool, and a second in-progress round', async () => {
    await expect(createRound(db, ev.id, batch(21))).rejects.toMatchObject({ code: 'notEnoughEligible' });
    await createRound(db, ev.id, batch(1));
    await expect(createRound(db, ev.id, batch(1))).rejects.toBeInstanceOf(RepoError);
  });

  it('respects exclusions', async () => {
    await saveExclusions(db, ev.id, R.slice(0, 19).map((e) => e.GID), 'x.json');
    const round = await createRound(db, ev.id, batch(1));
    const r = await drawNext({ db }, ev.id, round.id);
    if (!r.ok) throw new Error();
    expect(r.draw.winner.GID).toBe(R[19]!.GID);
  });

  it('forfeit + redraw reuses the slot with replacesDrawId; forfeited person not redrawn', async () => {
    const round = await createRound(db, ev.id, { ...batch(1), mode: 'single' });
    const a = await drawNext({ db }, ev.id, round.id);
    if (!a.ok) throw new Error();
    await confirmDraw(db, a.draw.id);
    await forfeitDraw(db, a.draw.id, 'absent');
    await reopenRound(db, round.id);
    const b = await drawNext({ db }, ev.id, round.id);
    if (!b.ok) throw new Error(b.reason);
    expect(b.draw.rank).toBe(1);
    expect(b.draw.replacesDrawId).toBe(a.draw.id);
    expect(b.draw.poolGids).not.toContain(a.draw.winner.GID);
    expect(b.draw.prize).toEqual(a.draw.prize);
  });

  it('cancelling a round voids its draws and restores eligibility', async () => {
    const round = await createRound(db, ev.id, batch(2));
    const a = await drawNext({ db }, ev.id, round.id);
    if (!a.ok) throw new Error();
    await confirmDraw(db, a.draw.id);
    await cancelRound(db, round.id, 'mistake');
    const data = await loadEventData(db, ev);
    expect(data.draws[0]!.status).toBe('voided');
    expect(data.rounds[0]!.status).toBe('cancelled');
    expect(getEligiblePool(data.roster, data.exclusions, data.draws, null, data.event.settings)).toHaveLength(20);
  });

  it('ask mode: pending blocks the next round until answered', async () => {
    await setup('ask');
    const r1 = await createRound(db, ev.id, { ...batch(1), mode: 'single' });
    const a = await drawNext({ db }, ev.id, r1.id);
    if (!a.ok) throw new Error();
    expect(a.draw.eligibilityDecision).toBe('pending');
    await confirmDraw(db, a.draw.id);
    const r2 = await createRound(db, ev.id, { ...batch(1), mode: 'single' });
    expect(await drawNext({ db }, ev.id, r2.id)).toMatchObject({ ok: false, reason: 'pendingDecisions' });
    await setDecisions(db, [{ drawId: a.draw.id, decision: 'keep' }]);
    const b = await drawNext({ db }, ev.id, r2.id);
    if (!b.ok) throw new Error(b.reason);
    expect(b.draw.eligibleCount).toBe(20);
  });

  it('ask mode: batches continue while decisions are pending inside the round', async () => {
    await setup('ask');
    const r = await createRound(db, ev.id, batch(3));
    for (let i = 0; i < 3; i++) {
      const d = await drawNext({ db }, ev.id, r.id);
      if (!d.ok) throw new Error(d.reason);
      await confirmDraw(db, d.draw.id);
    }
    expect((await listDraws(db, ev.id)).every((d) => d.eligibilityDecision === 'pending')).toBe(true);
  });

  it('changing policy can apply to previous winners', async () => {
    await setup('ask');
    const r = await createRound(db, ev.id, { ...batch(1), mode: 'single' });
    const a = await drawNext({ db }, ev.id, r.id);
    if (!a.ok) throw new Error();
    await confirmDraw(db, a.draw.id);
    await changeRepeatPolicy(db, ev.id, ev.id, 'include', true);
    expect((await listDraws(db, ev.id))[0]!.eligibilityDecision).toBe('keep');
  });

  it('rehearsal draws never affect the real event', async () => {
    await setRehearsalMode(db, true);
    const ctx = await getCurrentContext(db);
    expect(ctx.rehearsal).toBe(true);
    expect(ctx.event.isRehearsal).toBe(true);
    const r = await createRound(db, ctx.event.id, batch(2));
    const d = await drawNext({ db }, ctx.event.id, r.id);
    if (!d.ok) throw new Error(d.reason);
    expect(d.draw.isRehearsal).toBe(true);
    expect(d.draw.eligibleCount).toBe(20); // shares the real roster
    expect(await listDraws(db, ev.id)).toHaveLength(0);
    await setRehearsalMode(db, false);
    await clearRehearsalData(db);
    expect(await listDraws(db, ctx.event.id)).toHaveLength(0);
  });

  it('backup → restore yields identical data', async () => {
    const r = await createRound(db, ev.id, batch(2));
    const d = await drawNext({ db }, ev.id, r.id);
    if (!d.ok) throw new Error();
    const before = await dumpAll(db);
    const backup = JSON.parse(JSON.stringify(buildBackup(before, new Date())));
    const db2 = await openLuckyDb(`restore-${n++}`);
    await restoreAll(db2, backup);
    const after = await dumpAll(db2);
    const sortById = <T extends Record<string, unknown>>(a: T[], k: string) => [...a].sort((x, y) => String(x[k]).localeCompare(String(y[k])));
    expect(sortById(after.draws as never, 'id')).toEqual(sortById(before.draws as never, 'id'));
    expect(after.rosters).toEqual(before.rosters);
    expect(sortById(after.meta as never, 'key')).toEqual(sortById(before.meta as never, 'key'));
  });
});

describe('per-round reveal preset', () => {
  it('stores the chosen preset in the round snapshot without touching event settings', async () => {
    const r1 = await createRound(db, ev.id, { ...batch(2), revealPreset: 'custom' });
    expect(r1.settingsSnapshot.batchPreset).toBe('custom');
    expect(r1.settingsSnapshot.singlePreset).toBe(ev.settings.singlePreset);
    await cancelRound(db, r1.id, 'test');
    const r2 = await createRound(db, ev.id, { mode: 'single', slots: [{ rank: 1, prize: cash1000 }], revealSequence: [1], equalPrize: true, revealPreset: 'quick' });
    expect(r2.settingsSnapshot.singlePreset).toBe('quick');
    const stored = await db.get('events', ev.id);
    expect(stored?.settings.singlePreset).toBe(ev.settings.singlePreset);
    expect(stored?.settings.batchPreset).toBe(ev.settings.batchPreset);
  });
});
