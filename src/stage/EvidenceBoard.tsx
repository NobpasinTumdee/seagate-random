import { useRef, useState } from 'react';
import type { Employee, Prize } from '../core/types';
import type { Evidence } from '../core/reveal/revealPlan';
import { maskGid } from '../core/reveal/revealPlan';
import { useT } from '../i18n';
import { progress } from '../fx/motion';
import { useFrameLoop } from '../fx/useFrameLoop';
import s from './stage.module.css';

function useTweenNumber(target: number, ms = 700): number {
  const [v, setV] = useState(target);
  const tween = useRef({ from: target, to: target, start: 0 });
  if (tween.current.to !== target) tween.current = { from: v, to: target, start: performance.now() };
  useFrameLoop((_dt, now) => {
    const { from, start } = tween.current;
    const k = progress(now, start, ms);
    setV(k >= 1 ? target : Math.round(from + (target - from) * (1 - Math.pow(1 - k, 3))));
  }, v !== target);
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
