import type { DrawRecord } from '../types';
import { hashPool } from './rng';

export interface VerifyResult {
  hashOk: boolean;
  indexOk: boolean;
  countOk: boolean;
  ok: boolean;
  computedHash: string;
}

/** Audit check: recompute the pool hash and confirm poolGids[pickedIndex] is the recorded winner. */
export async function verifyDraw(d: DrawRecord): Promise<VerifyResult> {
  const computedHash = await hashPool(d.poolGids);
  const hashOk = computedHash === d.poolHash;
  const indexOk = d.poolGids[d.pickedIndex] === d.winner.GID;
  const countOk = d.poolGids.length === d.eligibleCount;
  return { hashOk, indexOk, countOk, ok: hashOk && indexOk && countOk, computedHash };
}
