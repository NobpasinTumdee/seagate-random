import { describe, expect, it } from 'vitest';
import { acquireStageLock, type LockEnv } from './stageLock';

/** Minimal in-memory Web Locks implementation (exclusive). */
function fakeLocks(): LockEnv['locks'] {
  let held = false;
  const waiters: (() => void)[] = [];
  return {
    async request(_name, opts, cb) {
      if (held && opts.ifAvailable) return cb(null);
      if (held) await new Promise<void>((r) => waiters.push(r));
      held = true;
      try {
        await cb({});
      } finally {
        held = false;
        waiters.shift()?.();
      }
    },
  };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('acquireStageLock', () => {
  it('first tab owns, second is viewer and gets promoted when the first releases', async () => {
    const env: LockEnv = { locks: fakeLocks() };
    const a: string[] = [];
    const b: string[] = [];
    const relA = acquireStageLock((s) => a.push(s), env);
    await tick();
    acquireStageLock((s) => b.push(s), env);
    await tick();
    expect(a).toEqual(['owner']);
    expect(b).toEqual(['viewer']);
    relA();
    await tick();
    await tick();
    expect(b).toEqual(['viewer', 'owner']);
  });

  it('owns when no lock API exists', () => {
    const states: string[] = [];
    acquireStageLock((s) => states.push(s), {});
    expect(states).toEqual(['owner']);
  });
});
