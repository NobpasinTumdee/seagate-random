import { useRef, useState } from 'react';
import { getActiveLoopCount, useFrameLoop } from '../fx/useFrameLoop';
import { useT } from '../i18n';
import { getSimulatedHz } from './simulateHz';
import s from './debug.module.css';

interface Sample {
  t: number;
  top: number;
}

/**
 * ?debug=1: real FPS, running loops and the name-stream speed. The speed is measured from where the
 * first column really is on screen, not from the number the animation code thinks it uses.
 */
export function DebugOverlay() {
  const { t } = useT();
  const [info, setInfo] = useState({ fps: 0, loops: 0, speed: null as number | null });
  const frames = useRef<number[]>([]);
  const samples = useRef<Sample[]>([]);
  const lastShown = useRef(0);

  useFrameLoop((_dt, now) => {
    const f = frames.current;
    f.push(now);
    while (f.length && now - f[0]! > 1000) f.shift();

    const col = document.querySelector('[data-stream-col="0"]');
    const list = samples.current;
    const prev = list[list.length - 1];
    if (!col) list.length = 0;
    else {
      const top = col.getBoundingClientRect().top;
      const t0 = performance.now();
      // Restart the window when the stream wraps, or after a pause (hidden tab).
      if (prev && (top < prev.top || t0 - prev.t > 500)) list.length = 0;
      list.push({ t: t0, top });
      while (list.length > 2 && t0 - list[0]!.t > 2000) list.shift();
    }

    if (now - lastShown.current < 500) return;
    lastShown.current = now;
    const a = list[0];
    const b = list[list.length - 1];
    const speed = a && b && b.t - a.t > 300 ? (b.top - a.top) / window.innerHeight / ((b.t - a.t) / 1000) : null;
    const span = f.length > 1 ? f[f.length - 1]! - f[0]! : 0;
    setInfo({ fps: span ? ((f.length - 1) * 1000) / span : 0, loops: getActiveLoopCount(), speed });
  });

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hz = getSimulatedHz();
  return (
    <div className={`${s.overlay} no-print`} data-debug-overlay>
      <div>{t('debug.fps', { fps: info.fps.toFixed(0) })}</div>
      <div>{t('debug.loops', { count: info.loops })}</div>
      <div data-debug-speed={info.speed ?? ''}>{t('debug.speed', { speed: info.speed === null ? '–' : info.speed.toFixed(4) })}</div>
      <div>{t('debug.screen', { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio })}</div>
      <div className={reduced ? s.warn : ''}>{t(reduced ? 'debug.reducedOn' : 'debug.reducedOff')}</div>
      {hz !== null ? <div className={s.sim}>{t('debug.simulated', { hz })}</div> : null}
    </div>
  );
}
