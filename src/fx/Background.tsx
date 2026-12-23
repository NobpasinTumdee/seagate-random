import { useEffect, useRef } from 'react';
import { stepParticle, type Particle } from './motion';
import { startFrameLoop } from './useFrameLoop';
import s from './fx.module.css';

type Quality = 'high' | 'medium' | 'low';

const COUNTS: Record<Quality, number> = { high: 90, medium: 50, low: 0 };

/**
 * One full-screen canvas: particle network + moving perspective grid.
 * All motion is per second and relative to the screen height. Paused while the tab is hidden
 * (see startFrameLoop); DPR capped at 2 (1 on low).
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
    // Positions and speeds in screen heights (see motion.ts).
    const pts: (Particle & { r: number })[] = Array.from({ length: n }, () => ({
      x: (Math.random() * w) / h,
      y: Math.random() * 0.75,
      vx: (Math.random() - 0.5) * 0.014,
      vy: (Math.random() - 0.5) * 0.014,
      r: 0.8 + Math.random() * 1.6,
    }));

    let gridOffset = 0;

    const stop = startFrameLoop((dt) => {
      const linkDist = h * 0.12;
      const boost = 1 + intensityRef.current * 3;
      ctx.clearRect(0, 0, w, h);

      // Perspective grid floor
      const horizon = h * 0.62;
      gridOffset = (gridOffset + dt * 20 * boost) % 40;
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
          stepParticle(p, dt * boost, w / h, 0.8);
        }
        for (let i = 0; i < n; i++) {
          const a = pts[i]!;
          for (let j = i + 1; j < n; j++) {
            const b = pts[j]!;
            const dx = (a.x - b.x) * h;
            const dy = (a.y - b.y) * h;
            const d2 = dx * dx + dy * dy;
            if (d2 < linkDist * linkDist) {
              const alpha = (1 - Math.sqrt(d2) / linkDist) * 0.22;
              ctx.strokeStyle = `rgba(57,255,136,${alpha})`;
              ctx.beginPath();
              ctx.moveTo(a.x * h, a.y * h);
              ctx.lineTo(b.x * h, b.y * h);
              ctx.stroke();
            }
          }
        }
        ctx.fillStyle = 'rgba(110,255,160,0.8)';
        for (const p of pts) {
          ctx.beginPath();
          ctx.arc(p.x * h, p.y * h, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    });
    return () => {
      stop();
      window.removeEventListener('resize', resize);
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
