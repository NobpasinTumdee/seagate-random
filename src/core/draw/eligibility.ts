import { compareGid, type DrawRecord, type Employee, type EventSettings } from '../types';

export type EligibilitySettings = Pick<EventSettings, 'forfeitedCanWinAgain'>;

/**
 * Pure. Returns the eligible pool sorted by GID (numeric-aware, total order).
 *
 * blocked =
 *  1) every excluded GID
 *  2) draws in the current round with status revealing/confirmed/forfeited (never twice in one round)
 *  3) draws in this event with status revealing/confirmed whose decision is not 'keep'
 *     (so 'pending' counts as ineligible until answered)
 *  4) forfeited draws when forfeitedCanWinAgain = false
 *  voided draws never block.
 */
export function getEligiblePool(
  roster: readonly Employee[],
  exclusions: Iterable<string>,
  drawsOfEvent: readonly DrawRecord[],
  currentRoundId: string | null,
  settings: EligibilitySettings,
): Employee[] {
  const blocked = getBlockedGids(exclusions, drawsOfEvent, currentRoundId, settings);
  const seen = new Set<string>();
  const out: Employee[] = [];
  for (const e of roster) {
    if (blocked.has(e.GID) || seen.has(e.GID)) continue;
    seen.add(e.GID);
    out.push(e);
  }
  out.sort((a, b) => compareGid(a.GID, b.GID));
  return out;
}

export function getBlockedGids(
  exclusions: Iterable<string>,
  drawsOfEvent: readonly DrawRecord[],
  currentRoundId: string | null,
  settings: EligibilitySettings,
): Set<string> {
  const blocked = new Set<string>(exclusions);
  for (const d of drawsOfEvent) {
    const gid = d.winner.GID;
    if (d.status === 'voided') continue;
    if (currentRoundId !== null && d.roundId === currentRoundId) {
      blocked.add(gid);
      continue;
    }
    if (d.status === 'revealing' || d.status === 'confirmed') {
      if (d.eligibilityDecision !== 'keep') blocked.add(gid);
    } else if (d.status === 'forfeited') {
      if (!settings.forfeitedCanWinAgain) blocked.add(gid);
    }
  }
  return blocked;
}

export function decisionForPolicy(policy: EventSettings['repeatPolicy']): DrawRecord['eligibilityDecision'] {
  if (policy === 'exclude') return 'remove';
  if (policy === 'include') return 'keep';
  return 'pending';
}

export type RosterStatus = 'eligible' | 'excluded' | 'won' | 'forfeited';

/** Display status for the roster page (not used for selection). */
export function rosterStatusMap(
  roster: readonly Employee[],
  exclusions: ReadonlySet<string>,
  drawsOfEvent: readonly DrawRecord[],
  settings: EligibilitySettings,
): Map<string, { status: RosterStatus; eligible: boolean }> {
  const blocked = getBlockedGids(exclusions, drawsOfEvent, null, settings);
  const won = new Set<string>();
  const forfeited = new Set<string>();
  for (const d of drawsOfEvent) {
    if (d.status === 'confirmed' || d.status === 'revealing') won.add(d.winner.GID);
    else if (d.status === 'forfeited') forfeited.add(d.winner.GID);
  }
  const m = new Map<string, { status: RosterStatus; eligible: boolean }>();
  for (const e of roster) {
    const status: RosterStatus = exclusions.has(e.GID)
      ? 'excluded'
      : won.has(e.GID)
        ? 'won'
        : forfeited.has(e.GID)
          ? 'forfeited'
          : 'eligible';
    m.set(e.GID, { status, eligible: !blocked.has(e.GID) });
  }
  return m;
}
