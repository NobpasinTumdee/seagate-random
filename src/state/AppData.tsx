import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { openLuckyDb, requestPersistentStorage, type DB } from '../db/schema';
import { getCurrentContext, loadEventData, type CurrentContext, type EventData } from '../db/repo';
import { acquireStageLock, type LockState } from '../db/stageLock';
import { getEligiblePool } from '../core/draw/eligibility';
import type { Employee, Round } from '../core/types';

export interface AppDataValue {
  db: DB;
  ctx: CurrentContext;
  data: EventData;
  /** Eligible pool for the active round (or a new round when none is active). Derived from DB. */
  eligible: Employee[];
  activeRound: Round | undefined;
  refresh: () => Promise<void>;
  lock: LockState;
  persisted: boolean;
  stageBusy: boolean;
  setStageBusy: (b: boolean) => void;
}

const Ctx = createContext<AppDataValue | null>(null);

export function AppDataProvider({ children, fallback, errorView }: { children: ReactNode; fallback: ReactNode; errorView: (detail: string) => ReactNode }) {
  const [db, setDb] = useState<DB | null>(null);
  const [state, setState] = useState<{ ctx: CurrentContext; data: EventData } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lock, setLock] = useState<LockState>('pending');
  const [persisted, setPersisted] = useState(false);
  const [stageBusy, setStageBusy] = useState(false);
  const loading = useRef<Promise<void> | null>(null);

  useEffect(() => {
    let alive = true;
    openLuckyDb()
      .then(async (d) => {
        if (!alive) return;
        d.addEventListener('versionchange', () => d.close());
        setDb(d);
        setPersisted(await requestPersistentStorage());
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    const release = acquireStageLock((s) => alive && setLock(s));
    return () => {
      alive = false;
      release();
    };
  }, []);

  const refresh = useCallback(async () => {
    if (!db) return;
    const run = async () => {
      const ctx = await getCurrentContext(db);
      const data = await loadEventData(db, ctx.event);
      setState({ ctx, data });
    };
    // Serialize refreshes so a slow one never overwrites a newer result.
    const p = (loading.current ?? Promise.resolve()).then(run, run);
    loading.current = p.catch(() => undefined);
    await p;
  }, [db]);

  useEffect(() => {
    if (db) refresh().catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [db, refresh]);

  // Refresh when another tab writes (viewer tabs stay up to date).
  useEffect(() => {
    if (!db || typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel('luckydraw-data');
    ch.onmessage = () => void refresh();
    const notify = () => ch.postMessage('changed');
    window.addEventListener('luckydraw:changed', notify);
    return () => {
      window.removeEventListener('luckydraw:changed', notify);
      ch.close();
    };
  }, [db, refresh]);

  const value = useMemo<AppDataValue | null>(() => {
    if (!db || !state) return null;
    const activeRound = state.data.rounds.find((r) => r.status === 'in_progress');
    const eligible = getEligiblePool(state.data.roster, state.data.exclusions, state.data.draws, activeRound?.id ?? null, state.ctx.event.settings);
    return {
      db,
      ctx: state.ctx,
      data: state.data,
      eligible,
      activeRound,
      refresh: async () => {
        await refresh();
        window.dispatchEvent(new Event('luckydraw:changed'));
      },
      lock,
      persisted,
      stageBusy,
      setStageBusy,
    };
  }, [db, state, refresh, lock, persisted, stageBusy]);

  if (error) return <>{errorView(error)}</>;
  if (!value) return <>{fallback}</>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAppData(): AppDataValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAppData outside provider');
  return v;
}
