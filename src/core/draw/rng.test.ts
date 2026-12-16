import { afterEach, describe, expect, it, vi } from 'vitest';
import { chiSquareCritical, chiSquareUniform, hashPool, secureRandomInt } from './rng';

afterEach(() => vi.restoreAllMocks());

describe('secureRandomInt', () => {
  it('returns values within range', () => {
    for (const n of [1, 2, 3, 7, 10, 523, 5000, 2 ** 32]) {
      for (let i = 0; i < 200; i++) {
        const v = secureRandomInt(n);
        expect(Number.isInteger(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThan(n);
      }
    }
  });

  it('throws on invalid input', () => {
    for (const bad of [0, -1, 1.5, NaN, Infinity, 2 ** 32 + 1]) {
      expect(() => secureRandomInt(bad)).toThrow(RangeError);
    }
  });

  it('rejects values at/above the bias limit and retries', () => {
    // n = 3: limit = 2^32 - (2^32 % 3) = 4294967295 → 4294967295 must be rejected.
    const values = [4294967295, 4294967295, 7];
    let i = 0;
    const spy = vi.spyOn(crypto, 'getRandomValues').mockImplementation(((arr: Uint32Array) => {
      arr[0] = values[i++]!;
      return arr;
    }) as typeof crypto.getRandomValues);
    expect(secureRandomInt(3)).toBe(7 % 3);
    expect(spy).toHaveBeenCalledTimes(3);
  });

  it('is uniform for n=10 over 100,000 draws (chi-square)', () => {
    const n = 10;
    const counts = new Array<number>(n).fill(0);
    for (let i = 0; i < 100_000; i++) counts[secureRandomInt(n)]!++;
    const chi = chiSquareUniform(counts);
    // df = 9; p=0.001 critical ≈ 27.9
    expect(chi).toBeLessThan(chiSquareCritical(n - 1));
    expect(chiSquareCritical(9)).toBeGreaterThan(27);
    expect(chiSquareCritical(9)).toBeLessThan(29);
  });
});

describe('hashPool', () => {
  it('produces a stable sha-256 hex', async () => {
    const h = await hashPool(['001', '002']);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashPool(['001', '002'])).toBe(h);
    expect(await hashPool(['002', '001'])).not.toBe(h);
    // sha256("") known vector
    expect(await hashPool([])).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });
});
