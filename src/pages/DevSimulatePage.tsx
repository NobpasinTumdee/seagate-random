import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useT } from '../i18n';
import { useAppData } from '../state/AppData';
import { Button, Field } from '../components/Button';
import { chiSquareCritical, chiSquareUniform, secureRandomInt } from '../core/draw/rng';
import { isDebug } from './Shell';
import s from './pages.module.css';

interface SimResult {
  counts: number[];
  iterations: number;
  chi: number;
  critical: number;
  excludedHits: number;
}

/** Fairness simulation: same RNG as real draws, never writes to the DB. */
export function DevSimulatePage() {
  const { t, num } = useT();
  const loc = useLocation();
  const { eligible, data } = useAppData();
  const [iterations, setIterations] = useState(100_000);
  const [progress, setProgress] = useState<number | null>(null);
  const [res, setRes] = useState<SimResult | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const cancel = useRef(false);

  useEffect(() => {
    if (isDebug(loc.search)) sessionStorage.setItem('luckydraw.debug', '1');
    return () => {
      cancel.current = true;
    };
  }, [loc.search]);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !res) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const w = (c.width = c.clientWidth * 2);
    const h = (c.height = c.clientHeight * 2);
    ctx.clearRect(0, 0, w, h);
    const max = Math.max(...res.counts);
    const exp = res.iterations / res.counts.length;
    const bw = w / res.counts.length;
    ctx.fillStyle = '#39FF88';
    res.counts.forEach((v, i) => {
      const bh = (v / max) * (h - 20);
      ctx.fillRect(i * bw, h - bh, Math.max(1, bw - (bw > 3 ? 1 : 0)), bh);
    });
    const ey = h - (exp / max) * (h - 20);
    ctx.strokeStyle = '#FFC940';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, ey);
    ctx.lineTo(w, ey);
    ctx.stroke();
  }, [res]);

  if (!isDebug(loc.search)) return <div className="panel muted">{t('sim.debugOnly')}</div>;

  const run = () => {
    const n = eligible.length;
    if (n === 0) return;
    const exclSet = new Set(data.exclusions);
    const counts = new Array<number>(n).fill(0);
    let done = 0;
    cancel.current = false;
    setRes(null);
    const chunk = 20_000;
    const step = () => {
      if (cancel.current) return;
      const end = Math.min(iterations, done + chunk);
      for (; done < end; done++) counts[secureRandomInt(n)]!++;
      setProgress(Math.round((done / iterations) * 100));
      if (done < iterations) setTimeout(step, 0);
      else {
        const excludedHits = counts.reduce((a, c, i) => a + (exclSet.has(eligible[i]!.GID) ? c : 0), 0);
        setRes({ counts, iterations, chi: chiSquareUniform(counts), critical: n > 1 ? chiSquareCritical(n - 1) : Infinity, excludedHits });
        setProgress(null);
      }
    };
    step();
  };

  const top = res
    ? res.counts
        .map((c, i) => ({ c, e: eligible[i]! }))
        .sort((a, b) => b.c - a.c)
        .slice(0, 10)
    : [];

  return (
    <>
      <h1 className={s.h1}>{t('sim.title')}</h1>
      <p className="muted">{t('sim.desc')}</p>
      <div className="row">
        <span>{t('sim.pool', { count: num(eligible.length) })}</span>
        <Field label={t('sim.iterations')}>
          <input type="number" min={1000} step={1000} value={iterations} onChange={(e) => setIterations(Math.max(1000, Number(e.target.value) || 100_000))} />
        </Field>
        <Button variant="primary" onClick={run} disabled={progress !== null || eligible.length === 0}>
          {progress !== null ? t('sim.running', { pct: progress }) : t('sim.run')}
        </Button>
      </div>
      {res ? (
        <>
          <div className={s.stats}>
            <div className={s.stat}>
              <div className={s.statLabel}>{t('sim.expected')}</div>
              <div className={s.statValue}>{num(Math.round((res.iterations / res.counts.length) * 100) / 100)}</div>
            </div>
            <div className={s.stat}>
              <div className={s.statLabel}>{t('sim.min')}</div>
              <div className={s.statValue}>{num(Math.min(...res.counts))}</div>
            </div>
            <div className={s.stat}>
              <div className={s.statLabel}>{t('sim.max')}</div>
              <div className={s.statValue}>{num(Math.max(...res.counts))}</div>
            </div>
            <div className={s.stat}>
              <div className={s.statLabel}>{t('sim.chi')}</div>
              <div className={s.statValue}>{num(Math.round(res.chi * 100) / 100)}</div>
            </div>
            <div className={s.stat}>
              <div className={s.statLabel}>{t('sim.critical')}</div>
              <div className={s.statValue}>{num(Math.round(res.critical * 100) / 100)}</div>
            </div>
          </div>
          <div className={res.chi < res.critical ? '' : 'danger'} style={{ color: res.chi < res.critical ? 'var(--green-neon)' : undefined }}>
            {res.chi < res.critical ? t('sim.pass') : t('sim.fail')}
          </div>
          <div>{t('sim.excludedHits', { count: res.excludedHits })}</div>
          <div className="muted">{t('sim.histogram')}</div>
          <canvas ref={canvas} className={s.histo} />
          <div className="muted">{t('sim.top')}</div>
          <table>
            <tbody>
              {top.map((x) => (
                <tr key={x.e.GID}>
                  <td className="mono">{x.e.GID}</td>
                  <td>{x.e.Employee}</td>
                  <td>{num(x.c)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : (
        <canvas ref={canvas} className={s.histo} style={{ display: 'none' }} />
      )}
    </>
  );
}
