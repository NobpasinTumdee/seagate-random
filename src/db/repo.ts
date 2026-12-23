import type {
  DrawRecord,
  Employee,
  EligibilityDecision,
  EventSettings,
  ExclusionRecord,
  LuckyEvent,
  PacingRule,
  PrizePreset,
  PrizeSlot,
  RepeatPolicy,
  RevealPresetId,
  RosterImportSummary,
  RosterRecord,
  Round,
} from '../core/types';
import { defaultSettings, normalizeRound, normalizeSettings, roundPacing } from '../core/types';
import { ensurePacing } from '../core/reveal/pacing';
import { getEligiblePool } from '../core/draw/eligibility';
import { isRoundComplete } from '../core/round/roundEngine';
import { STORE_NAMES, type BackupFile, type BackupStores } from '../core/export/backup';
import { newId, nowIso, type DB } from './schema';

export class RepoError extends Error {
  constructor(public code: RepoErrorCode, detail?: string) {
    super(detail ? `${code}: ${detail}` : code);
  }
}

export type RepoErrorCode =
  | 'notFound'
  | 'roundInProgress'
  | 'notEnoughEligible'
  | 'invalidStatus'
  | 'roundNotActive'
  | 'emptyRound';

// ---------- meta ----------

export async function getMeta<T>(db: DB, key: string): Promise<T | undefined> {
  return (await db.get('meta', key))?.value as T | undefined;
}

export async function setMeta(db: DB, key: string, value: unknown): Promise<void> {
  await db.put('meta', { key, value });
}

// ---------- events ----------

export function rosterEventIdOf(ev: LuckyEvent): string {
  return ev.parentEventId ?? ev.id;
}

export async function createEvent(db: DB, name?: string, base?: EventSettings): Promise<LuckyEvent> {
  const settings = normalizeSettings(base ?? defaultSettings());
  if (name) settings.eventTitle = name;
  const ev: LuckyEvent = { id: newId(), name: settings.eventTitle, createdAt: nowIso(), isRehearsal: false, settings };
  const tx = db.transaction(['events', 'meta'], 'readwrite');
  await tx.objectStore('events').add(ev);
  await tx.objectStore('meta').put({ key: 'activeEventId', value: ev.id });
  await tx.objectStore('meta').put({ key: 'rehearsalMode', value: false });
  await tx.done;
  return ev;
}

export interface CurrentContext {
  realEvent: LuckyEvent;
  /** The event draws are written to (the rehearsal event while rehearsal mode is on). */
  event: LuckyEvent;
  rehearsal: boolean;
}

/** Resolve the active event, creating a default one on first run. */
export async function getCurrentContext(db: DB): Promise<CurrentContext> {
  const realId = await getMeta<string>(db, 'activeEventId');
  let realEvent = realId ? await db.get('events', realId) : undefined;
  if (!realEvent) realEvent = await createEvent(db);
  realEvent = { ...realEvent, settings: normalizeSettings(realEvent.settings) };
  const rehearsal = (await getMeta<boolean>(db, 'rehearsalMode')) === true;
  if (!rehearsal) return { realEvent, event: realEvent, rehearsal: false };
  const reh = await getOrCreateRehearsal(db, realEvent);
  return { realEvent, event: reh, rehearsal: true };
}

async function getOrCreateRehearsal(db: DB, real: LuckyEvent): Promise<LuckyEvent> {
  const all = await db.getAll('events');
  const found = all.find((e) => e.isRehearsal && e.parentEventId === real.id);
  if (found) return { ...found, settings: normalizeSettings(found.settings) };
  const ev: LuckyEvent = {
    id: newId(),
    name: real.name,
    createdAt: nowIso(),
    isRehearsal: true,
    parentEventId: real.id,
    settings: normalizeSettings(real.settings),
  };
  await db.add('events', ev);
  return ev;
}

export async function setRehearsalMode(db: DB, on: boolean): Promise<void> {
  await setMeta(db, 'rehearsalMode', on);
}

export async function listEvents(db: DB): Promise<LuckyEvent[]> {
  return (await db.getAll('events')).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Update settings of an event and keep its rehearsal events in sync (one transaction). */
export async function updateEventSettings(db: DB, eventId: string, settings: EventSettings): Promise<LuckyEvent> {
  const tx = db.transaction('events', 'readwrite');
  const ev = await tx.store.get(eventId);
  if (!ev) throw new RepoError('notFound', 'event');
  const norm = normalizeSettings(settings);
  const next: LuckyEvent = { ...ev, name: norm.eventTitle, settings: norm };
  await tx.store.put(next);
  for (const child of await tx.store.getAll()) {
    if (child.parentEventId === eventId) await tx.store.put({ ...child, name: norm.eventTitle, settings: norm });
  }
  await tx.done;
  return next;
}

/**
 * Change the repeat policy on the real event (and its rehearsal events); optionally re-apply it
 * to earlier winners of `drawsEventId` (exclude → remove, include → keep). One transaction.
 */
export async function changeRepeatPolicy(db: DB, realEventId: string, drawsEventId: string, policy: RepeatPolicy, applyToPrevious: boolean): Promise<void> {
  const tx = db.transaction(['events', 'draws'], 'readwrite');
  const events = tx.objectStore('events');
  const ev = await events.get(realEventId);
  if (!ev) throw new RepoError('notFound', 'event');
  for (const e of await events.getAll()) {
    if (e.id === realEventId || e.parentEventId === realEventId) {
      await events.put({ ...e, settings: { ...normalizeSettings(e.settings), repeatPolicy: policy } });
    }
  }
  if (applyToPrevious && policy !== 'ask') {
    const decision: EligibilityDecision = policy === 'exclude' ? 'remove' : 'keep';
    const draws = await tx.objectStore('draws').index('eventId').getAll(drawsEventId);
    const at = nowIso();
    for (const d of draws) {
      if ((d.status === 'confirmed' || d.status === 'revealing') && d.eligibilityDecision !== decision) {
        await tx.objectStore('draws').put({ ...d, eligibilityDecision: decision, statusChangedAt: at });
      }
    }
  }
  await tx.done;
}

// ---------- roster & exclusions ----------

export async function saveRoster(db: DB, eventId: string, employees: Employee[], sourceFileName: string, report: RosterImportSummary): Promise<void> {
  const rec: RosterRecord = { eventId, employees, importedAt: nowIso(), sourceFileName, report };
  await db.put('rosters', rec);
}

export async function getRoster(db: DB, eventId: string): Promise<RosterRecord | undefined> {
  return db.get('rosters', eventId);
}

export async function saveExclusions(db: DB, eventId: string, gids: string[], source: string | null, mode: 'merge' | 'replace' = 'replace'): Promise<ExclusionRecord> {
  const tx = db.transaction('exclusions', 'readwrite');
  const prev = await tx.store.get(eventId);
  const sources = mode === 'replace' ? [] : (prev?.sources ?? []);
  const rec: ExclusionRecord = {
    eventId,
    gids: [...new Set(gids)],
    updatedAt: nowIso(),
    sources: source ? [...sources, source] : sources,
  };
  await tx.store.put(rec);
  await tx.done;
  return rec;
}

export async function toggleExclusion(db: DB, eventId: string, gid: string, excluded: boolean): Promise<void> {
  const tx = db.transaction('exclusions', 'readwrite');
  const prev = await tx.store.get(eventId);
  const set = new Set(prev?.gids ?? []);
  if (excluded) set.add(gid);
  else set.delete(gid);
  await tx.store.put({ eventId, gids: [...set], updatedAt: nowIso(), sources: prev?.sources ?? [] });
  await tx.done;
}

export async function getExclusions(db: DB, eventId: string): Promise<ExclusionRecord | undefined> {
  return db.get('exclusions', eventId);
}

// ---------- rounds & draws ----------

export async function listRounds(db: DB, eventId: string): Promise<Round[]> {
  return (await db.getAllFromIndex('rounds', 'eventId', eventId)).map(normalizeRound).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function listDraws(db: DB, eventId: string): Promise<DrawRecord[]> {
  return (await db.getAllFromIndex('draws', 'eventId', eventId)).sort((a, b) => a.drawnAt.localeCompare(b.drawnAt));
}

export interface EventData {
  event: LuckyEvent;
  roster: Employee[];
  rosterRecord?: RosterRecord;
  exclusions: string[];
  rounds: Round[];
  draws: DrawRecord[];
}

export async function loadEventData(db: DB, event: LuckyEvent): Promise<EventData> {
  const rid = rosterEventIdOf(event);
  const tx = db.transaction(['rosters', 'exclusions', 'rounds', 'draws'], 'readonly');
  const [rosterRecord, excl, rounds, draws] = await Promise.all([
    tx.objectStore('rosters').get(rid),
    tx.objectStore('exclusions').get(rid),
    tx.objectStore('rounds').index('eventId').getAll(event.id),
    tx.objectStore('draws').index('eventId').getAll(event.id),
  ]);
  await tx.done;
  rounds.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  draws.sort((a, b) => a.drawnAt.localeCompare(b.drawnAt));
  return { event, roster: rosterRecord?.employees ?? [], rosterRecord, exclusions: excl?.gids ?? [], rounds: rounds.map(normalizeRound), draws };
}

export interface NewRoundInput {
  mode: Round['mode'];
  title?: string;
  slots: PrizeSlot[];
  revealSequence: number[];
  equalPrize: boolean;
  /** Pacing by rank chosen in the Prepare dialog (default: the event's starting rules). */
  pacing?: PacingRule[];
  /** Shorthand: play the whole round with this preset instead of the event's default. */
  revealPreset?: RevealPresetId;
}

/**
 * Create a round. Atomically verifies that no other round is in progress and that
 * the eligible pool is at least the number of slots.
 */
export async function createRound(db: DB, eventId: string, input: NewRoundInput): Promise<Round> {
  if (input.slots.length === 0) throw new RepoError('emptyRound');
  const tx = db.transaction(['events', 'rosters', 'exclusions', 'rounds', 'draws'], 'readwrite');
  const ev = await tx.objectStore('events').get(eventId);
  if (!ev) throw new RepoError('notFound', 'event');
  const rid = rosterEventIdOf(ev);
  const [roster, excl, rounds, draws] = await Promise.all([
    tx.objectStore('rosters').get(rid),
    tx.objectStore('exclusions').get(rid),
    tx.objectStore('rounds').index('eventId').getAll(eventId),
    tx.objectStore('draws').index('eventId').getAll(eventId),
  ]);
  if (rounds.some((r) => r.status === 'in_progress')) {
    abortTx(tx);
    throw new RepoError('roundInProgress');
  }
  const settings = normalizeSettings(ev.settings);
  const eligible = getEligiblePool(roster?.employees ?? [], excl?.gids ?? [], draws, null, settings);
  if (input.slots.length > eligible.length) {
    abortTx(tx);
    throw new RepoError('notEnoughEligible', `${input.slots.length}>${eligible.length}`);
  }
  const settingsSnapshot = input.revealPreset
    ? { ...settings, ...(input.mode === 'single' ? { singlePreset: input.revealPreset } : { batchPreset: input.revealPreset }) }
    : settings;
  const rules = input.pacing ?? (input.revealPreset ? [{ fromRank: 1, toRank: null, preset: input.revealPreset, speedMultiplier: 1, advance: 'inherit' as const }] : roundPacing(input.mode, settings));
  const round: Round = {
    id: newId(),
    eventId,
    mode: input.mode,
    ...(input.title?.trim() ? { title: input.title.trim() } : {}),
    slots: input.slots,
    revealSequence: input.revealSequence,
    equalPrize: input.equalPrize,
    settingsSnapshot,
    pacing: ensurePacing(rules, input.slots.length),
    status: 'in_progress',
    createdAt: nowIso(),
  };
  await tx.objectStore('rounds').add(round);
  await tx.done;
  return round;
}

/** Cancel a round: round → cancelled, all its draws → voided (people regain eligibility). One transaction. */
export async function cancelRound(db: DB, roundId: string, reason: string): Promise<void> {
  const tx = db.transaction(['rounds', 'draws'], 'readwrite');
  const round = await tx.objectStore('rounds').get(roundId);
  if (!round) throw new RepoError('notFound', 'round');
  if (round.status === 'cancelled') {
    await tx.done;
    return;
  }
  const at = nowIso();
  await tx.objectStore('rounds').put({ ...round, status: 'cancelled', cancelReason: reason, completedAt: at });
  const draws = await tx.objectStore('draws').index('roundId').getAll(roundId);
  for (const d of draws) {
    if (d.status === 'voided') continue;
    await tx.objectStore('draws').put({
      ...d,
      status: 'voided',
      statusChangedAt: at,
      statusReason: d.status === 'forfeited' && d.statusReason ? `${reason} (${d.statusReason})` : reason,
    });
  }
  await tx.done;
}

/**
 * Mark a revealing draw as confirmed (final scene reached). Completes the round when
 * every slot has a confirmed draw. Idempotent.
 */
export async function confirmDraw(db: DB, drawId: string): Promise<{ draw: DrawRecord; roundCompleted: boolean }> {
  const tx = db.transaction(['rounds', 'draws'], 'readwrite');
  const draw = await tx.objectStore('draws').get(drawId);
  if (!draw) throw new RepoError('notFound', 'draw');
  let next = draw;
  if (draw.status === 'revealing') {
    next = { ...draw, status: 'confirmed', revealedAt: nowIso() };
    await tx.objectStore('draws').put(next);
  }
  let roundCompleted = false;
  const round = await tx.objectStore('rounds').get(draw.roundId);
  if (round && round.status === 'in_progress') {
    const ds = await tx.objectStore('draws').index('roundId').getAll(round.id);
    const merged = ds.map((d) => (d.id === next.id ? next : d));
    if (isRoundComplete(round, merged)) {
      await tx.objectStore('rounds').put({ ...round, status: 'completed', completedAt: nowIso() });
      roundCompleted = true;
    }
  } else if (round?.status === 'completed') {
    roundCompleted = true;
  }
  await tx.done;
  return { draw: next, roundCompleted };
}

/** Forfeit a confirmed winner. The slot becomes open again if its round is (re)opened. */
export async function forfeitDraw(db: DB, drawId: string, reason: string): Promise<DrawRecord> {
  const tx = db.transaction('draws', 'readwrite');
  const d = await tx.store.get(drawId);
  if (!d) throw new RepoError('notFound', 'draw');
  if (d.status !== 'confirmed') {
    abortTx(tx);
    throw new RepoError('invalidStatus', d.status);
  }
  const next: DrawRecord = { ...d, status: 'forfeited', statusChangedAt: nowIso(), statusReason: reason };
  await tx.store.put(next);
  await tx.done;
  return next;
}

/** Re-open a completed round so a forfeited slot can be redrawn. Fails if another round is in progress. */
export async function reopenRound(db: DB, roundId: string): Promise<Round> {
  const tx = db.transaction('rounds', 'readwrite');
  const round = await tx.store.get(roundId);
  if (!round) throw new RepoError('notFound', 'round');
  if (round.status === 'in_progress') {
    await tx.done;
    return round;
  }
  if (round.status === 'cancelled') {
    abortTx(tx);
    throw new RepoError('invalidStatus', 'cancelled');
  }
  const others = await tx.store.index('eventId').getAll(round.eventId);
  if (others.some((r) => r.id !== round.id && r.status === 'in_progress')) {
    abortTx(tx);
    throw new RepoError('roundInProgress');
  }
  const next: Round = { ...round, status: 'in_progress' };
  delete next.completedAt;
  await tx.store.put(next);
  await tx.done;
  return next;
}

/** Complete a round whose remaining slots cannot be drawn (used after a forfeit without redraw). */
export async function completeRoundIfDone(db: DB, roundId: string): Promise<boolean> {
  const tx = db.transaction(['rounds', 'draws'], 'readwrite');
  const round = await tx.objectStore('rounds').get(roundId);
  if (!round || round.status !== 'in_progress') {
    await tx.done;
    return false;
  }
  const ds = await tx.objectStore('draws').index('roundId').getAll(roundId);
  if (isRoundComplete(round, ds)) {
    await tx.objectStore('rounds').put({ ...round, status: 'completed', completedAt: nowIso() });
    await tx.done;
    return true;
  }
  await tx.done;
  return false;
}

export async function setDecisions(db: DB, updates: { drawId: string; decision: EligibilityDecision }[]): Promise<void> {
  const tx = db.transaction('draws', 'readwrite');
  const at = nowIso();
  for (const u of updates) {
    const d = await tx.store.get(u.drawId);
    if (!d) continue;
    await tx.store.put({ ...d, eligibilityDecision: u.decision, statusChangedAt: at });
  }
  await tx.done;
}

// ---------- prize presets ----------

export async function listPresets(db: DB): Promise<PrizePreset[]> {
  return (await db.getAll('prizePresets')).sort((a, b) => a.name.localeCompare(b.name));
}

export async function savePreset(db: DB, preset: Omit<PrizePreset, 'id' | 'createdAt'>): Promise<PrizePreset> {
  const rec: PrizePreset = { ...preset, id: newId(), createdAt: nowIso() };
  await db.put('prizePresets', rec);
  return rec;
}

export async function deletePreset(db: DB, id: string): Promise<void> {
  await db.delete('prizePresets', id);
}

// ---------- clearing ----------

async function deleteRoundsAndDraws(db: DB, eventIds: string[]): Promise<void> {
  const tx = db.transaction(['rounds', 'draws'], 'readwrite');
  for (const id of eventIds) {
    for (const k of await tx.objectStore('draws').index('eventId').getAllKeys(id)) await tx.objectStore('draws').delete(k);
    for (const k of await tx.objectStore('rounds').index('eventId').getAllKeys(id)) await tx.objectStore('rounds').delete(k);
  }
  await tx.done;
}

/** Delete all rehearsal rounds/draws (never touches real events). */
export async function clearRehearsalData(db: DB): Promise<void> {
  const ids = (await db.getAll('events')).filter((e) => e.isRehearsal).map((e) => e.id);
  await deleteRoundsAndDraws(db, ids);
}

/** Delete every round and draw of an event (the event, roster and exclusions are kept). */
export async function clearEventHistory(db: DB, eventId: string): Promise<void> {
  await deleteRoundsAndDraws(db, [eventId]);
}

// ---------- backup ----------

export async function dumpAll(db: DB): Promise<BackupStores> {
  const tx = db.transaction([...STORE_NAMES], 'readonly');
  const [events, rosters, exclusions, rounds, draws, prizePresets, meta] = await Promise.all([
    tx.objectStore('events').getAll(),
    tx.objectStore('rosters').getAll(),
    tx.objectStore('exclusions').getAll(),
    tx.objectStore('rounds').getAll(),
    tx.objectStore('draws').getAll(),
    tx.objectStore('prizePresets').getAll(),
    tx.objectStore('meta').getAll(),
  ]);
  await tx.done;
  return { events, rosters, exclusions, rounds, draws, prizePresets, meta };
}

/** Replace the whole database with a validated backup in one transaction. */
export async function restoreAll(db: DB, backup: BackupFile): Promise<void> {
  const tx = db.transaction([...STORE_NAMES], 'readwrite');
  const s = backup.stores;
  await Promise.all(STORE_NAMES.map((n) => tx.objectStore(n).clear()));
  for (const v of s.events) await tx.objectStore('events').put(v);
  for (const v of s.rosters) await tx.objectStore('rosters').put(v);
  for (const v of s.exclusions) await tx.objectStore('exclusions').put(v);
  for (const v of s.rounds) await tx.objectStore('rounds').put(v);
  for (const v of s.draws) await tx.objectStore('draws').put(v);
  for (const v of s.prizePresets) await tx.objectStore('prizePresets').put(v);
  for (const v of s.meta) await tx.objectStore('meta').put(v);
  await tx.done;
}

/** Abort without leaving an unhandled rejection on tx.done. */
function abortTx(tx: { done: Promise<void>; abort(): void }): void {
  tx.done.catch(() => undefined);
  try {
    tx.abort();
  } catch {
    // already finished
  }
}
