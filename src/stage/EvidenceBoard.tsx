import { useEffect, useRef, useState } from 'react';
import type { Employee, Prize } from '../core/types';
import type { Evidence } from '../core/reveal/revealPlan';
import { maskGid } from '../core/reveal/revealPlan';
import { useT } from '../i18n';
import s from './stage.module.css';

function useTweenNumber(target: number, ms = 700): number {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const loop = (now: number) => {
      const k = Math.min(1, (now - start) / ms);
      const val = Math.round(a + (target - a) * (1 - Math.pow(1 - k, 3)));
      setV(val);
      if (k < 1) raf = requestAnimationFrame(loop);
      else from.current = target;
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      from.current = target;
    };
  }, [target, ms]);
  return v;
}

export function EvidenceBoard({ winner, prize, evidence, candidates }: { winner: Employee; prize: Prize; evidence: Evidence; candidates: number }) {
  const { t, prize: label, num } = useT();
  const count = useTweenNumber(candidates);
  const mask = maskGid(winner.GID, evidence.gid);
  const row = (k: string, value: string | null) => (
    <div className={s.evRow}>
      <span className={s.evKey}>{k}</span>
      <span className={value === null ? s.evUnknown : s.evVal}>{value === null ? '?' : value || t('common.dash')}</span>
    </div>
  );
  return (
    <aside className={s.evidence}>
      <div className={s.evTitle}>{t('evidence.title')}</div>
      {row(t('evidence.prize'), label(prize))}
      {row(t('evidence.team'), evidence.team ? winner.Team : null)}
      {row(t('evidence.level'), evidence.level ? winner.Level : null)}
      {row(t('evidence.job'), evidence.job ? winner.Job_Name : null)}
      <div className={s.evRow}>
        <span className={s.evKey}>{t('evidence.gid')}</span>
        <span className={s.evGid}>
          {mask.map((c, i) => (
            <span key={i} className={c === '_' ? s.evGidHidden : s.evGidShown}>
              {c}
            </span>
          ))}
        </span>
      </div>
      <div className={s.evCounter}>
        <div className={s.evKey}>{t('evidence.remaining')}</div>
        <div className={s.evCount}>{t('evidence.remainingCount', { count: num(count) })}</div>
      </div>
    </aside>
  );
}
