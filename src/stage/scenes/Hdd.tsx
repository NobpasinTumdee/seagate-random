import { useId, type ReactNode } from 'react';

// Shared top-down hard-disk drawing: metallic platter (rotatable), spindle hub and the
// head-stack actuator arm whose read/write head sits over the top of the platter (angle 0).
// Pure presentation — all motion values come from the caller.

export const HDD = {
  w: 480,
  h: 420,
  cx: 200,
  cy: 210,
  r: 186,
  /** Radius where the head reads (directly above the hub). */
  headR: 150,
  pivot: { x: 414, y: 104 },
};

const HEAD = { x: HDD.cx, y: HDD.cy - HDD.headR };
const ARM_LEN = Math.hypot(HEAD.x - HDD.pivot.x, HEAD.y - HDD.pivot.y);
const ARM_DEG = (Math.atan2(HEAD.y - HDD.pivot.y, HEAD.x - HDD.pivot.x) * 180) / Math.PI;

export function polar(cx: number, cy: number, r: number, deg: number) {
  const a = ((deg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}

/** Annular sector (data zone on the platter) from angle a0 to a1, radius r0..r1. */
export function zonePath(r0: number, r1: number, a0: number, a1: number): string {
  const { cx, cy } = HDD;
  if (a1 - a0 >= 359.999) {
    return `M ${cx} ${cy - r1} A ${r1} ${r1} 0 1 1 ${cx - 0.01} ${cy - r1} Z M ${cx} ${cy - r0} A ${r0} ${r0} 0 1 0 ${cx + 0.01} ${cy - r0} Z`;
  }
  const o0 = polar(cx, cy, r1, a0);
  const o1 = polar(cx, cy, r1, a1);
  const i1 = polar(cx, cy, r0, a1);
  const i0 = polar(cx, cy, r0, a0);
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M ${o0.x} ${o0.y} A ${r1} ${r1} 0 ${large} 1 ${o1.x} ${o1.y} L ${i1.x} ${i1.y} A ${r0} ${r0} 0 ${large} 0 ${i0.x} ${i0.y} Z`;
}

export function HddSvg({
  rotation,
  seek = 0,
  headLit = false,
  showCase = false,
  className,
  children,
  blur = 0,
}: {
  /** Platter rotation in degrees. */
  rotation: number;
  /** Arm swing around its pivot, degrees (0 = head over the reading point). */
  seek?: number;
  headLit?: boolean;
  showCase?: boolean;
  className?: string;
  /** Extra content drawn ON the platter (rotates with it), e.g. team zones. */
  children?: ReactNode;
  /** Motion blur 0..1 drawn as a sheen while spinning fast. */
  blur?: number;
}) {
  const id = useId().replace(/:/g, '');
  const { w, h, cx, cy, r } = HDD;
  const tracks = [70, 88, 106, 124, 142, 160, 178];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={className} role="img" aria-hidden>
      <defs>
        <radialGradient id={`pl${id}`} cx="45%" cy="40%" r="70%">
          <stop offset="0%" stopColor="#b9c4be" />
          <stop offset="30%" stopColor="#7d8a84" />
          <stop offset="65%" stopColor="#47524d" />
          <stop offset="100%" stopColor="#1d2421" />
        </radialGradient>
        <linearGradient id={`sh${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fff" stopOpacity="0" />
          <stop offset="45%" stopColor="#fff" stopOpacity="0.22" />
          <stop offset="55%" stopColor="#fff" stopOpacity="0.05" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`arm${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#d9dfdc" />
          <stop offset="50%" stopColor="#8d9893" />
          <stop offset="100%" stopColor="#4d5652" />
        </linearGradient>
        <radialGradient id={`hub${id}`}>
          <stop offset="0%" stopColor="#f4f7f5" />
          <stop offset="70%" stopColor="#9aa59f" />
          <stop offset="100%" stopColor="#3a423e" />
        </radialGradient>
        <filter id={`glow${id}`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="4" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {showCase ? (
        <g>
          <rect x={4} y={4} width={w - 8} height={h - 8} rx={22} fill="#1a201d" stroke="#39FF88" strokeOpacity={0.35} strokeWidth={2} />
          <rect x={14} y={14} width={w - 28} height={h - 28} rx={16} fill="#232b27" />
          {[
            [24, 24],
            [w - 24, 24],
            [24, h - 24],
            [w - 24, h - 24],
          ].map(([x, y]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r={6} fill="#5c6662" stroke="#11160f" />
          ))}
          <text x={w - 30} y={h - 34} textAnchor="end" fontSize={13} fill="#39FF88" opacity={0.6} fontFamily="Share Tech Mono, monospace">
            7200 RPM · SATA 6Gb/s
          </text>
        </g>
      ) : null}

      {/* platter shadow */}
      <circle cx={cx + 4} cy={cy + 6} r={r + 4} fill="#000" opacity={0.45} />

      {/* rotating platter */}
      <g transform={`rotate(${rotation} ${cx} ${cy})`}>
        <circle cx={cx} cy={cy} r={r} fill={`url(#pl${id})`} stroke="#1b221e" strokeWidth={2} />
        {tracks.map((tr) => (
          <circle key={tr} cx={cx} cy={cy} r={tr} fill="none" stroke="#0b1410" strokeOpacity={0.18} strokeWidth={1} />
        ))}
        {/* a few sector marks so the spin is visible even without zones */}
        {Array.from({ length: 12 }, (_, i) => {
          const a = polar(cx, cy, 182, i * 30);
          const b = polar(cx, cy, 170, i * 30);
          return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#0b1410" strokeOpacity={0.35} strokeWidth={2} />;
        })}
        {children}
      </g>

      {/* static light reflection on the platter */}
      <circle cx={cx} cy={cy} r={r} fill={`url(#sh${id})`} pointerEvents="none" />
      {blur > 0 ? <circle cx={cx} cy={cy} r={r * 0.62} fill="none" stroke="#fff" strokeOpacity={0.08 * blur} strokeWidth={r * 0.7} strokeDasharray="1 9" pointerEvents="none" /> : null}

      {/* spindle hub + clamp */}
      <g transform={`rotate(${rotation} ${cx} ${cy})`}>
        <circle cx={cx} cy={cy} r={48} fill={`url(#hub${id})`} stroke="#222" strokeWidth={2} />
        <circle cx={cx} cy={cy} r={30} fill="none" stroke="#2e3632" strokeWidth={2} />
        {Array.from({ length: 6 }, (_, i) => {
          const p = polar(cx, cy, 39, i * 60);
          return <circle key={i} cx={p.x} cy={p.y} r={3.4} fill="#2b322e" />;
        })}
        <circle cx={cx} cy={cy} r={9} fill="#39FF88" opacity={0.85} />
      </g>

      {/* head-stack actuator: voice-coil block, pivot, tapered arm, slider + head */}
      <g transform={`rotate(${seek} ${HDD.pivot.x} ${HDD.pivot.y})`}>
        <g transform={`translate(${HDD.pivot.x} ${HDD.pivot.y}) rotate(${ARM_DEG})`}>
          <path d="M -22 -24 L -48 -32 L -48 32 L -22 24 Z" fill="#3c4541" stroke="#1a1f1c" strokeWidth={2} />
          <path d={`M 0 -16 L ${ARM_LEN - 22} -6 L ${ARM_LEN - 22} 6 L 0 16 Z`} fill={`url(#arm${id})`} stroke="#1a1f1c" strokeWidth={1.5} />
          <line x1={20} y1={0} x2={ARM_LEN - 40} y2={0} stroke="#ffb02e" strokeWidth={1.5} strokeOpacity={0.8} />
          <rect x={ARM_LEN - 24} y={-9} width={30} height={18} rx={3} fill="#c9d1cd" stroke="#1a1f1c" strokeWidth={1.5} />
          <circle cx={ARM_LEN} cy={0} r={headLit ? 7 : 4.5} fill={headLit ? '#39FF88' : '#ff5a3c'} filter={`url(#glow${id})`} />
        </g>
        <circle cx={HDD.pivot.x} cy={HDD.pivot.y} r={24} fill="#7c8782" stroke="#1a1f1c" strokeWidth={2} />
        <circle cx={HDD.pivot.x} cy={HDD.pivot.y} r={9} fill="#2b322e" />
      </g>
    </svg>
  );
}
