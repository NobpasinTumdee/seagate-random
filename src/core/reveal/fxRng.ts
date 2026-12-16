// Visual-effects RNG. Seeded and deterministic so a resumed reveal replays identically.
// It is NEVER used to choose a winner — that is done only by core/draw/rng.ts.

export type FxRng = () => number;

export function mulberry32(seed: number): FxRng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a 32-bit hash of a string, used to seed the fx RNG from a draw id. */
export function seedFromString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function fxInt(rng: FxRng, maxExclusive: number): number {
  return Math.floor(rng() * maxExclusive);
}

export function fxPick<T>(rng: FxRng, arr: readonly T[]): T {
  return arr[fxInt(rng, arr.length)]!;
}

export function fxShuffle<T>(rng: FxRng, arr: readonly T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = fxInt(rng, i + 1);
    const tmp = a[i]!;
    a[i] = a[j]!;
    a[j] = tmp;
  }
  return a;
}
