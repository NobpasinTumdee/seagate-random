// Pick + commit. The winner is chosen here and persisted BEFORE any animation plays.
// Never call drawNext() from a useEffect — React StrictMode runs effects twice in dev,
// which would draw twice. Draws must originate from a user event handler only.

import type { IDBPTransaction } from 'idb';
import type { DB, LuckyDB } from '../../db/schema';
import { rosterEventIdOf } from '../../db/repo';
import { normalizeSettings, RNG_METHOD, type DrawRecord, type Round } from '../types';
import { decisionForPolicy, getEligiblePool } from './eligibility';
import { hashPool, secureRandomInt } from './rng';
import { findReplacedDrawId, getBlockingPendingDraws, getNextRank, getSlot } from '../round/roundEngine';

export type DrawFailReason =
  | 'busy'
  | 'roundNotActive'
  | 'revealingExists'
  | 'pendingDecisions'
  | 'noSlot'
  | 'noEligible'
  | 'stale'
  | 'dbError';

export type DrawResult = { ok: true; draw: DrawRecord; round: Round } | { ok: false; reason: DrawFailReason; detail?: string };

export interface DrawDeps {
  db: DB;
  /** Injected for tests only; defaults to secureRandomInt (crypto.getRandomValues). */
  random?: (maxExclusive: number) => number;
  newId?: () => string;
  now?: () => Date;
}

const inFlight = new WeakSet<object>();

/**
 * Draw the next slot of an in-progress round.
 * 1. computes the eligible pool from the DB, 2. picks with crypto RNG,
 * 3. re-validates inside a read-write transaction and commits a `revealing` record.
 * Only when the transaction has committed does it return ok — the caller may then reveal.
 */
export async function drawNext(deps: DrawDeps, eventId: string, roundId: string): Promise<DrawResult> {
  const { db } = deps;
  if (inFlight.has(db)) return { ok: false, reason: 'busy' };
  inFlight.add(db);
  try {
    const random = deps.random ?? secureRandomInt;
    const now = deps.now ?? (() => new Date());
    const makeId = deps.newId ?? (() => crypto.randomUUID());

    const snap = await readSnapshot(db, eventId, roundId);
    if ('reason' in snap) return { ok: false, reason: snap.reason };
    const { eligible, rank } = snap;
    if (eligible.length === 0) return { ok: false, reason: 'noEligible' };

    const pickedIndex = random(eligible.length);
    const winner = eligible[pickedIndex];
    if (!winner || !Number.isInteger(pickedIndex)) return { ok: false, reason: 'dbError', detail: 'bad index' };
    const poolGids = eligible.map((e) => e.GID);
    const poolHash = await hashPool(poolGids);

    try {
      const tx = db.transaction(['events', 'rosters', 'exclusions', 'rounds', 'draws'], 'readwrite');
      tx.done.catch(() => undefined);
      const fresh = await readInTx(tx, eventId, roundId);
      if ('reason' in fresh) {
        tx.abort();
        return { ok: false, reason: fresh.reason };
      }
      // Re-validate: the pool and slot must be exactly what we picked from.
      if (fresh.rank !== rank || fresh.eligible.length !== poolGids.length || fresh.eligible.some((e, i) => e.GID !== poolGids[i])) {
        tx.abort();
        return { ok: false, reason: 'stale' };
      }
      const slot = getSlot(fresh.round, rank)!;
      const replacesDrawId = findReplacedDrawId(fresh.draws, roundId, rank);
      const record: DrawRecord = {
        id: makeId(),
        eventId,
        roundId,
        rank,
        prize: slot.prize,
        winner: { ...winner },
        status: 'revealing',
        eligibilityDecision: decisionForPolicy(fresh.settings.repeatPolicy),
        eligibleCount: poolGids.length,
        poolGids,
        pickedIndex,
        poolHash,
        rngMethod: RNG_METHOD,
        drawnAt: now().toISOString(),
        ...(replacesDrawId ? { replacesDrawId } : {}),
        isRehearsal: fresh.isRehearsal,
      };
      await tx.objectStore('draws').add(record);
      await tx.done; // commit-before-reveal
      return { ok: true, draw: record, round: fresh.round };
    } catch (e) {
      return { ok: false, reason: 'dbError', detail: e instanceof Error ? e.message : String(e) };
    }
  } catch (e) {
    return { ok: false, reason: 'dbError', detail: e instanceof Error ? e.message : String(e) };
  } finally {
    inFlight.delete(db);
  }
}

type Snapshot =
  | {
      eligible: ReturnType<typeof getEligiblePool>;
      rank: number;
      round: Round;
      draws: DrawRecord[];
      settings: ReturnType<typeof normalizeSettings>;
      isRehearsal: boolean;
    }
  | { reason: DrawFailReason };

async function readSnapshot(db: DB, eventId: string, roundId: string): Promise<Snapshot> {
  const tx = db.transaction(['events', 'rosters', 'exclusions', 'rounds', 'draws'], 'readonly');
  const res = await readInTx(tx, eventId, roundId);
  await tx.done;
  return res;
}

type Stores = ('events' | 'rosters' | 'exclusions' | 'rounds' | 'draws')[];

async function readInTx<M extends IDBTransactionMode>(tx: IDBPTransaction<LuckyDB, Stores, M>, eventId: string, roundId: string): Promise<Snapshot> {
  const ev = await tx.objectStore('events').get(eventId);
  const round = await tx.objectStore('rounds').get(roundId);
  if (!ev || !round || round.eventId !== eventId || round.status !== 'in_progress') return { reason: 'roundNotActive' };
  const rid = rosterEventIdOf(ev);
  const [roster, excl, rounds, draws] = await Promise.all([
    tx.objectStore('rosters').get(rid),
    tx.objectStore('exclusions').get(rid),
    tx.objectStore('rounds').index('eventId').getAll(eventId),
    tx.objectStore('draws').index('eventId').getAll(eventId),
  ]);
  const drawsArr = draws;
  if (drawsArr.some((d) => d.status === 'revealing')) return { reason: 'revealingExists' };
  if (getBlockingPendingDraws(drawsArr, rounds, roundId).length > 0) return { reason: 'pendingDecisions' };
  const rank = getNextRank(round, drawsArr);
  if (rank === null) return { reason: 'noSlot' };
  const settings = normalizeSettings(ev.settings);
  const eligible = getEligiblePool(roster?.employees ?? [], excl?.gids ?? [], drawsArr, roundId, settings);
  return { eligible, rank, round, draws: drawsArr, settings, isRehearsal: !!ev.isRehearsal };
}
