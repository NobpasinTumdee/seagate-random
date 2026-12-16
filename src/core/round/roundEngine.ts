import type { DrawRecord, PrizeSlot, Round } from '../types';

const ACTIVE: ReadonlySet<DrawRecord['status']> = new Set(['revealing', 'confirmed']);

/** Next rank to draw: first rank in revealSequence without a revealing/confirmed draw. Null when none. */
export function getNextRank(round: Round, drawsOfRound: readonly DrawRecord[]): number | null {
  if (round.status !== 'in_progress') return null;
  const taken = new Set(drawsOfRound.filter((d) => d.roundId === round.id && ACTIVE.has(d.status)).map((d) => d.rank));
  for (const r of round.revealSequence) if (!taken.has(r)) return r;
  return null;
}

export function getSlot(round: Round, rank: number): PrizeSlot | undefined {
  return round.slots.find((s) => s.rank === rank);
}

export function getRevealingDraw(draws: readonly DrawRecord[]): DrawRecord | undefined {
  return draws.find((d) => d.status === 'revealing');
}

/** A round is complete when every slot has a confirmed draw. */
export function isRoundComplete(round: Round, drawsOfRound: readonly DrawRecord[]): boolean {
  const confirmed = new Set(drawsOfRound.filter((d) => d.roundId === round.id && d.status === 'confirmed').map((d) => d.rank));
  return round.slots.every((s) => confirmed.has(s.rank));
}

/** Most recent forfeited draw for this rank that has not been replaced yet. */
export function findReplacedDrawId(drawsOfRound: readonly DrawRecord[], roundId: string, rank: number): string | undefined {
  const replaced = new Set(drawsOfRound.map((d) => d.replacesDrawId).filter((x): x is string => !!x));
  const candidates = drawsOfRound
    .filter((d) => d.roundId === roundId && d.rank === rank && d.status === 'forfeited' && !replaced.has(d.id))
    .sort((a, b) => b.drawnAt.localeCompare(a.drawnAt));
  return candidates[0]?.id;
}

export interface RoundProgress {
  total: number;
  announced: number;
  /** 1-based position of `rank` within revealSequence. */
  position: number;
}

export function getRoundProgress(round: Round, drawsOfRound: readonly DrawRecord[], rank: number | null): RoundProgress {
  const confirmed = new Set(drawsOfRound.filter((d) => d.roundId === round.id && d.status === 'confirmed').map((d) => d.rank));
  const position = rank === null ? round.revealSequence.length : round.revealSequence.indexOf(rank) + 1;
  return { total: round.slots.length, announced: confirmed.size, position };
}

export function canStartRound(slotCount: number, eligibleCount: number): boolean {
  return slotCount >= 1 && slotCount <= eligibleCount;
}

/** Remaining slots that still need a winner must not exceed the eligible pool. */
export function remainingSlots(round: Round, drawsOfRound: readonly DrawRecord[]): number {
  const taken = new Set(drawsOfRound.filter((d) => d.roundId === round.id && ACTIVE.has(d.status)).map((d) => d.rank));
  return round.slots.filter((s) => !taken.has(s.rank)).length;
}

export interface ResumeState {
  activeRound?: Round;
  revealing?: DrawRecord;
}

/** Derive what the stage should resume into, purely from stored data. */
export function findResumeState(rounds: readonly Round[], draws: readonly DrawRecord[]): ResumeState {
  const activeRound = rounds.find((r) => r.status === 'in_progress');
  const revealing = draws.find((d) => d.status === 'revealing');
  return { activeRound, revealing };
}

/**
 * Confirmed draws with an unanswered 'ask' decision that block a new draw.
 * Draws of `currentRoundId` are skipped while that round is still in progress
 * (a batch asks at the end of the round).
 */
export function getBlockingPendingDraws(
  draws: readonly DrawRecord[],
  rounds: readonly Round[],
  currentRoundId: string | null,
): DrawRecord[] {
  const inProgress = new Set(rounds.filter((r) => r.status === 'in_progress').map((r) => r.id));
  return draws.filter(
    (d) =>
      d.status === 'confirmed' &&
      d.eligibilityDecision === 'pending' &&
      !(d.roundId === currentRoundId && inProgress.has(d.roundId)),
  );
}

export function drawsOfRound(draws: readonly DrawRecord[], roundId: string): DrawRecord[] {
  return draws.filter((d) => d.roundId === roundId);
}

/** Confirmed winners of a round ordered by rank. */
export function confirmedWinners(draws: readonly DrawRecord[], roundId: string): DrawRecord[] {
  return draws.filter((d) => d.roundId === roundId && d.status === 'confirmed').sort((a, b) => a.rank - b.rank);
}
