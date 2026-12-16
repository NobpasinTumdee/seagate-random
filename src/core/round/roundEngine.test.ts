import { describe, expect, it } from 'vitest';
import { canStartRound, confirmedWinners, findReplacedDrawId, findResumeState, getBlockingPendingDraws, getNextRank, getRoundProgress, isRoundComplete, remainingSlots } from './roundEngine';
import { draw, emp, round } from '../../test/fixtures';

describe('roundEngine', () => {
  const r = round(); // ranks 1..3, sequence [3,2,1]

  it('finds the next slot following revealSequence', () => {
    expect(getNextRank(r, [])).toBe(3);
    expect(getNextRank(r, [draw({ winner: emp(1), rank: 3 })])).toBe(2);
    expect(getNextRank({ ...r, revealSequence: [1, 2, 3] }, [])).toBe(1);
  });

  it('treats a revealing draw as taking the slot (resume, never redraw)', () => {
    const d = draw({ winner: emp(1), rank: 3, status: 'revealing' });
    expect(getNextRank(r, [d])).toBe(2);
    expect(findResumeState([r], [d])).toEqual({ activeRound: r, revealing: d });
  });

  it('re-opens a slot after forfeit and links the replacement', () => {
    const f = draw({ winner: emp(1), rank: 3, status: 'forfeited' });
    expect(getNextRank(r, [f])).toBe(3);
    expect(findReplacedDrawId([f], 'r1', 3)).toBe(f.id);
    const repl = draw({ winner: emp(2), rank: 3, replacesDrawId: f.id });
    expect(findReplacedDrawId([f, repl], 'r1', 3)).toBeUndefined();
  });

  it('voided draws do not occupy a slot', () => {
    expect(getNextRank(r, [draw({ winner: emp(1), rank: 3, status: 'voided' })])).toBe(3);
  });

  it('detects completion only when every slot is confirmed', () => {
    const ds = [draw({ winner: emp(1), rank: 3 }), draw({ winner: emp(2), rank: 2 })];
    expect(isRoundComplete(r, ds)).toBe(false);
    expect(remainingSlots(r, ds)).toBe(1);
    const all = [...ds, draw({ winner: emp(3), rank: 1, status: 'revealing' })];
    expect(isRoundComplete(r, all)).toBe(false);
    expect(getNextRank(r, all)).toBeNull();
    const done = [...ds, draw({ winner: emp(3), rank: 1 })];
    expect(isRoundComplete(r, done)).toBe(true);
    expect(confirmedWinners(done, 'r1').map((d) => d.rank)).toEqual([1, 2, 3]);
    expect(getRoundProgress(r, done, null)).toEqual({ total: 3, announced: 3, position: 3 });
  });

  it('returns no slot for non in-progress rounds', () => {
    expect(getNextRank({ ...r, status: 'completed' }, [])).toBeNull();
    expect(getNextRank({ ...r, status: 'cancelled' }, [])).toBeNull();
  });

  it('blocks starting when N > eligible', () => {
    expect(canStartRound(3, 3)).toBe(true);
    expect(canStartRound(4, 3)).toBe(false);
    expect(canStartRound(0, 3)).toBe(false);
  });

  it('pending decisions block except inside the current in-progress batch', () => {
    const p = draw({ winner: emp(1), eligibilityDecision: 'pending', roundId: 'r1' });
    expect(getBlockingPendingDraws([p], [r], 'r1')).toHaveLength(0);
    expect(getBlockingPendingDraws([p], [r], 'r2')).toHaveLength(1);
    expect(getBlockingPendingDraws([p], [{ ...r, status: 'completed' }], 'r1')).toHaveLength(1);
    expect(getBlockingPendingDraws([{ ...p, status: 'forfeited' }], [r], null)).toHaveLength(0);
  });
});
