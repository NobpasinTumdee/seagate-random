import type { DrawRecord, Employee, Prize, Round } from '../core/types';
import { defaultSettings, RNG_METHOD } from '../core/types';
import { ensurePacing } from '../core/reveal/pacing';

export function emp(i: number, over: Partial<Employee> = {}): Employee {
  return {
    Team: `Team ${i % 4}`,
    GID: String(100000 + i),
    Employee: `Person ${i}`,
    Job_Name: `Job ${i % 3}`,
    Level: `P${(i % 5) + 1}`,
    ...over,
  };
}

export function roster(n: number): Employee[] {
  return Array.from({ length: n }, (_, i) => emp(i));
}

export const cash1000: Prize = { type: 'cash', cashAmount: 1000 };

let seq = 0;
export function draw(over: Partial<DrawRecord> & { winner: Employee }): DrawRecord {
  seq++;
  return {
    id: `d${seq}`,
    eventId: 'e1',
    roundId: 'r1',
    rank: 1,
    prize: cash1000,
    status: 'confirmed',
    eligibilityDecision: 'remove',
    eligibleCount: 0,
    poolGids: [],
    pickedIndex: 0,
    poolHash: '',
    rngMethod: RNG_METHOD,
    drawnAt: new Date(2027, 0, 10, 12, 0, seq).toISOString(),
    isRehearsal: false,
    ...over,
  };
}

export function round(over: Partial<Round> = {}): Round {
  const n = over.slots?.length ?? 3;
  return {
    id: 'r1',
    eventId: 'e1',
    mode: 'batch',
    slots: Array.from({ length: n }, (_, i) => ({ rank: i + 1, prize: cash1000 })),
    revealSequence: Array.from({ length: n }, (_, i) => n - i),
    equalPrize: true,
    settingsSnapshot: defaultSettings(),
    pacing: ensurePacing(defaultSettings().defaultBatchPacing, n),
    status: 'in_progress',
    createdAt: '2027-01-10T12:00:00.000Z',
    ...over,
  };
}

/** Deterministic Uint32 feeder for crypto.getRandomValues mocks. */
export function feedValues(values: number[]): (arr: Uint32Array) => Uint32Array {
  let i = 0;
  return (arr: Uint32Array) => {
    arr[0] = values[Math.min(i, values.length - 1)]!;
    i++;
    return arr;
  };
}
