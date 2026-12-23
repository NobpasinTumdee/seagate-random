import confetti from 'canvas-confetti';

type Quality = 'high' | 'medium' | 'low';
const COLORS = ['#39FF88', '#6EBE49', '#FFC940', '#FFFFFF', '#B8860B'];
const GOLD = ['#FFC940', '#FFE08A', '#B8860B', '#FFF4CC'];

let instance: ReturnType<typeof confetti.create> | null = null;
let canvasEl: HTMLCanvasElement | null = null;
const timers = new Set<number>();

function fire(opts: confetti.Options) {
  if (!instance) {
    canvasEl = document.createElement('canvas');
    canvasEl.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:900';
    document.body.appendChild(canvasEl);
    instance = confetti.create(canvasEl, { resize: true, useWorker: true });
  }
  void instance(opts);
}

function later(ms: number, fn: () => void) {
  const id = window.setTimeout(() => {
    timers.delete(id);
    fn();
  }, ms);
  timers.add(id);
}

const scaleOf = (q: Quality) => (q === 'high' ? 1 : q === 'medium' ? 0.55 : 0.25);

/** Standard winner burst. */
export function winnerBurst(q: Quality, speed = 1) {
  const k = scaleOf(q);
  fire({ particleCount: Math.round(160 * k), spread: 100, startVelocity: 55, origin: { y: 0.6 }, colors: COLORS, ticks: 260 });
  later(250 / speed, () => {
    fire({ particleCount: Math.round(80 * k), angle: 60, spread: 70, origin: { x: 0, y: 0.75 }, colors: COLORS });
    fire({ particleCount: Math.round(80 * k), angle: 120, spread: 70, origin: { x: 1, y: 0.75 }, colors: COLORS });
  });
}

/** Grand finale: 6–8 s of fireworks and gold rain (at speed 1). */
export function grandShow(q: Quality, durationMs = 7000, speed = 1) {
  const k = scaleOf(q);
  winnerBurst(q, speed);
  const end = performance.now() + durationMs / speed;
  const step = q === 'low' ? 900 : q === 'medium' ? 500 : 300;
  const tick = () => {
    if (performance.now() > end) return;
    fire({
      particleCount: Math.round(70 * k),
      startVelocity: 35,
      spread: 360,
      ticks: 90,
      gravity: 0.9,
      origin: { x: 0.15 + Math.random() * 0.7, y: 0.15 + Math.random() * 0.35 },
      colors: Math.random() < 0.5 ? GOLD : COLORS,
      scalar: 1.1,
    });
    fire({ particleCount: Math.round(18 * k), angle: 270, spread: 160, startVelocity: 8, gravity: 0.6, ticks: 400, origin: { x: Math.random(), y: -0.05 }, colors: GOLD, shapes: ['circle'], scalar: 0.8 });
    later(step / speed, tick);
  };
  later(400 / speed, tick);
}

export function stopConfetti() {
  timers.forEach((id) => clearTimeout(id));
  timers.clear();
  instance?.reset();
}
