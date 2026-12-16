// Winner-selection RNG. Math.random is forbidden in this folder (enforced by ESLint).

/**
 * Uniform integer in [0, maxExclusive) from crypto.getRandomValues,
 * using rejection sampling to remove modulo bias.
 */
export function secureRandomInt(maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0 || maxExclusive > 2 ** 32) {
    throw new RangeError('invalid maxExclusive');
  }
  const RANGE = 2 ** 32;
  const limit = RANGE - (RANGE % maxExclusive);
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    const v = buf[0]!;
    if (v < limit) return v % maxExclusive;
  }
}

/** SHA-256 hex digest of the pool (GIDs joined by "\n"). */
export async function hashPool(poolGids: readonly string[]): Promise<string> {
  const bytes = new TextEncoder().encode(poolGids.join('\n'));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Chi-square statistic of observed counts against a uniform expectation. */
export function chiSquareUniform(counts: readonly number[]): number {
  const total = counts.reduce((a, b) => a + b, 0);
  const expected = total / counts.length;
  let chi = 0;
  for (const c of counts) chi += ((c - expected) ** 2) / expected;
  return chi;
}

/**
 * Approximate upper critical value of chi-square (Wilson–Hilferty) for the given
 * degrees of freedom. z = 3.09 ≈ p 0.001, z = 2.326 ≈ p 0.01.
 */
export function chiSquareCritical(df: number, z = 3.09): number {
  const a = 2 / (9 * df);
  return df * (1 - a + z * Math.sqrt(a)) ** 3;
}
