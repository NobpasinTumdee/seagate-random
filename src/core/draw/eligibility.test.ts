import { describe, expect, it } from 'vitest';
import { decisionForPolicy, getEligiblePool, rosterStatusMap } from './eligibility';
import { draw, emp, roster } from '../../test/fixtures';
import type { DrawStatus, EligibilityDecision } from '../types';

const R = roster(10);
const W = R[3]!;
const gids = (xs: { GID: string }[]) => xs.map((x) => x.GID);

describe('getEligiblePool', () => {
  it('returns the whole roster sorted by GID with no draws', () => {
    const shuffled = [...R].reverse();
    const pool = getEligiblePool(shuffled, [], [], null, { forfeitedCanWinAgain: false });
    expect(gids(pool)).toEqual(gids(R));
  });

  it('sorts numerically and keeps leading-zero GIDs distinct', () => {
    const r = [emp(1, { GID: '100' }), emp(2, { GID: '20' }), emp(3, { GID: '020' }), emp(4, { GID: '3' })];
    const pool = getEligiblePool(r, [], [], null, { forfeitedCanWinAgain: false });
    expect(gids(pool)).toEqual(['3', '020', '20', '100']);
  });

  it('removes exclusions', () => {
    const pool = getEligiblePool(R, [R[0]!.GID, 'unknown'], [], null, { forfeitedCanWinAgain: false });
    expect(pool).toHaveLength(9);
    expect(gids(pool)).not.toContain(R[0]!.GID);
  });

  // Full matrix: status × decision × forfeitedCanWinAgain × same-round
  const statuses: DrawStatus[] = ['revealing', 'confirmed', 'forfeited', 'voided'];
  const decisions: EligibilityDecision[] = ['pending', 'keep', 'remove'];
  for (const status of statuses)
    for (const decision of decisions)
      for (const fcwa of [false, true])
        for (const sameRound of [false, true]) {
          let expectedBlocked: boolean;
          if (status === 'voided') expectedBlocked = false;
          else if (sameRound) expectedBlocked = true;
          else if (status === 'forfeited') expectedBlocked = !fcwa;
          else expectedBlocked = decision !== 'keep';
          it(`status=${status} decision=${decision} forfeitedCanWinAgain=${fcwa} sameRound=${sameRound} → ${expectedBlocked ? 'blocked' : 'eligible'}`, () => {
            const d = draw({ winner: W, status, eligibilityDecision: decision, roundId: 'rA' });
            const pool = getEligiblePool(R, [], [d], sameRound ? 'rA' : 'rB', { forfeitedCanWinAgain: fcwa });
            expect(gids(pool).includes(W.GID)).toBe(!expectedBlocked);
          });
        }

  it('repeatPolicy maps to decisions', () => {
    expect(decisionForPolicy('exclude')).toBe('remove');
    expect(decisionForPolicy('include')).toBe('keep');
    expect(decisionForPolicy('ask')).toBe('pending');
  });

  it('include policy: winner stays eligible in later rounds but never twice in one round', () => {
    const d = draw({ winner: W, eligibilityDecision: decisionForPolicy('include'), roundId: 'r1' });
    expect(gids(getEligiblePool(R, [], [d], 'r2', { forfeitedCanWinAgain: false }))).toContain(W.GID);
    expect(gids(getEligiblePool(R, [], [d], 'r1', { forfeitedCanWinAgain: false }))).not.toContain(W.GID);
  });

  it('exclude policy: winner removed for the whole event', () => {
    const d = draw({ winner: W, eligibilityDecision: decisionForPolicy('exclude') });
    expect(gids(getEligiblePool(R, [], [d], 'r9', { forfeitedCanWinAgain: false }))).not.toContain(W.GID);
  });

  it('ask policy: pending counts as ineligible until answered', () => {
    const d = draw({ winner: W, eligibilityDecision: 'pending' });
    expect(gids(getEligiblePool(R, [], [d], 'r9', { forfeitedCanWinAgain: false }))).not.toContain(W.GID);
    const kept = { ...d, eligibilityDecision: 'keep' as const };
    expect(gids(getEligiblePool(R, [], [kept], 'r9', { forfeitedCanWinAgain: false }))).toContain(W.GID);
  });

  it('voided winners regain eligibility', () => {
    const d = draw({ winner: W, status: 'voided', eligibilityDecision: 'remove' });
    expect(gids(getEligiblePool(R, [], [d], 'r1', { forfeitedCanWinAgain: false }))).toContain(W.GID);
  });

  it('ignores duplicate roster rows', () => {
    const pool = getEligiblePool([...R, R[0]!], [], [], null, { forfeitedCanWinAgain: false });
    expect(pool).toHaveLength(10);
  });

  it('rosterStatusMap reports statuses', () => {
    const m = rosterStatusMap(R, new Set([R[0]!.GID]), [draw({ winner: R[1]! }), draw({ winner: R[2]!, status: 'forfeited' })], { forfeitedCanWinAgain: false });
    expect(m.get(R[0]!.GID)?.status).toBe('excluded');
    expect(m.get(R[1]!.GID)?.status).toBe('won');
    expect(m.get(R[2]!.GID)?.status).toBe('forfeited');
    expect(m.get(R[5]!.GID)).toEqual({ status: 'eligible', eligible: true });
  });
});
