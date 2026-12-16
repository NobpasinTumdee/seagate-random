// Single-stage guarantee across tabs: Web Locks, with a BroadcastChannel fallback.

export type LockState = 'pending' | 'owner' | 'viewer';

export interface LockEnv {
  locks?: {
    request: (name: string, opts: { ifAvailable: boolean }, cb: (lock: unknown) => Promise<void>) => Promise<unknown>;
  };
  BroadcastChannel?: typeof BroadcastChannel;
}

export const LOCK_NAME = 'luckydraw-stage';

/**
 * Try to become the stage owner. Calls onState with 'owner' or 'viewer'.
 * A viewer keeps waiting and is promoted if the owner tab closes.
 * Returns a release function.
 */
export function acquireStageLock(onState: (s: LockState) => void, env: LockEnv = globalThis as unknown as LockEnv): () => void {
  let released = false;
  let releaseHeld: (() => void) | null = null;

  if (env.locks?.request) {
    const hold = () =>
      new Promise<void>((resolve) => {
        releaseHeld = resolve;
      });
    void env.locks
      .request(LOCK_NAME, { ifAvailable: true }, async (lock) => {
        if (released) return;
        if (lock) {
          onState('owner');
          await hold();
          return;
        }
        onState('viewer');
        // Wait (without ifAvailable) to be promoted once the owner tab closes.
        void env.locks!.request(LOCK_NAME, { ifAvailable: false }, async () => {
          if (released) return;
          onState('owner');
          await hold();
        });
      })
      .catch(() => onState('owner'));
    return () => {
      released = true;
      releaseHeld?.();
    };
  }

  const BC = env.BroadcastChannel;
  if (!BC) {
    onState('owner');
    return () => undefined;
  }
  // Fallback: claim ownership unless another tab answers within 300 ms.
  const ch = new BC(LOCK_NAME);
  const myId = Math.random().toString(36).slice(2);
  let state: LockState = 'pending';
  ch.onmessage = (e: MessageEvent) => {
    const msg = e.data as { type: string; id: string };
    if (msg.type === 'who' && state === 'owner') ch.postMessage({ type: 'owner', id: myId });
    if (msg.type === 'owner' && msg.id !== myId && state !== 'owner') {
      state = 'viewer';
      onState('viewer');
    }
    if (msg.type === 'bye' && state === 'viewer') {
      state = 'pending';
      ch.postMessage({ type: 'who', id: myId });
      setTimeout(claim, 300 + Math.random() * 200);
    }
  };
  const claim = () => {
    if (released || state !== 'pending') return;
    state = 'owner';
    onState('owner');
  };
  ch.postMessage({ type: 'who', id: myId });
  setTimeout(claim, 300);
  const onUnload = () => {
    if (state === 'owner') ch.postMessage({ type: 'bye', id: myId });
  };
  globalThis.addEventListener?.('pagehide', onUnload);
  return () => {
    released = true;
    onUnload();
    globalThis.removeEventListener?.('pagehide', onUnload);
    ch.close();
  };
}
