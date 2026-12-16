import { useEffect, useRef } from 'react';
import s from './fx.module.css';

type Quality = 'high' | 'medium' | 'low';

const COUNTS: Record<Quality, number> = { high: 90, medium: 50, low: 0 };

/**
 * One full-screen canvas: particle network + moving perspective grid.
 * Stops its rAF while the tab is hidden; DPR capped at 2 (1 on low).
 */
export function Background({ quality, intensity = 0 }: { quality: Quality; intensity?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const intensityRef = useRef(intensity);
  intensityRef.current = intensity;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(quality === 'low' ? 1 : 2, window.devicePixelRatio || 1);
    let w = 0;
    let h = 0;
    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const n = COUNTS[quality];
    const pts = Array.from({ length: n }, () => ({
      x: Math.random() * w,
      y: Math.random() * h * 0.75,
      vx: (Math.random() - 0.5) * 0.25,
      vy: (Math.random() - 0.5) * 0.25,
      r: 0.8 + Math.random() * 1.6,
    }));

    let raf = 0;
    let last = performance.now();
    let gridOffset = 0;
    const linkDist = 130;

    const frame = (now: number) => {
      const dt = Math.min(50, now - last);
      last = now;
      const boost = 1 + intensityRef.current * 3;
      ctx.clearRect(0, 0, w, h);

      // Perspective grid floor
      const horizon = h * 0.62;
      gridOffset = (gridOffset + dt * 0.02 * boost) % 40;
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(57,255,136,0.10)';
      ctx.beginPath();
      const vpX = w / 2;
      for (let i = -24; i <= 24; i++) {
        const x = vpX + i * (w / 16);
        ctx.moveTo(vpX + i * 6, horizon);
        ctx.lineTo(x * 1 + (x - vpX) * 1.6, h);
      }
      for (let k = 0; k < 18; k++) {
        const z = (k * 40 + gridOffset) / 720;
        const y = horizon + (h - horizon) * z * z;
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();

      // Particle network
      if (n > 0) {
        for (const p of pts) {
          p.x += p.vx * dt * 0.06 * boost;
          p.y += p.vy * dt * 0.06 * boost;
          if (p.x < 0 || p.x > w) p.vx *= -1;
          if (p.y < 0 || p.y > h * 0.8) p.vy *= -1;
        }
        for (let i = 0; i < n; i++) {
          const a = pts[i]!;
          for (let j = i + 1; j < n; j++) {
            const b = pts[j]!;
            const dx = a.x - b.x;
            const dy = a.y - b.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < linkDist * linkDist) {
              const alpha = (1 - Math.sqrt(d2) / linkDist) * 0.22;
              ctx.strokeStyle = `rgba(57,255,136,${alpha})`;
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
            }
          }
        }
        ctx.fillStyle = 'rgba(110,255,160,0.8)';
        for (const p of pts) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      raf = requestAnimationFrame(frame);
    };

    const start = () => {
      cancelAnimationFrame(raf);
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const onVis = () => {
      if (document.hidden) cancelAnimationFrame(raf);
      else start();
    };
    document.addEventListener('visibilitychange', onVis);
    start();
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [quality]);

  return (
    <div className={s.bg} aria-hidden>
      <canvas ref={ref} className={s.canvas} />
      <div className={s.hex} />
      {quality !== 'low' ? <div className={s.scan} /> : null}
      <div className={s.vignette} />
    </div>
  );
}
