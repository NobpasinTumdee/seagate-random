import { useMemo, useRef, useState } from 'react';
import type { Employee } from '../../core/types';
import type { TeamSegment } from '../../core/reveal/revealPlan';
import { audio } from '../../audio/AudioEngine';
import { useT } from '../../i18n';
import { FitText } from '../../components/FitText';
import { clamp01, easeOutCubic, randomGlyph, useSceneClock, type Cue } from '../useSceneClock';
import s from '../stage.module.css';

const SEG_COLORS = ['#0f3d22', '#1b5e34', '#123a2a', '#2a7a3e', '#0d2f1e', '#22603a'];

function polar(cx: number, cy: number, r: number, deg: number) {
  const a = ((deg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}

function arcPath(cx: number, cy: number, r: number, a0: number, a1: number): string {
  if (a1 - a0 >= 359.999) return `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`;
  const p0 = polar(cx, cy, r, a0);
  const p1 = polar(cx, cy, r, a1);
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${p0.x} ${p0.y} A ${r} ${r} 0 ${large} 1 ${p1.x} ${p1.y} Z`;
}

/** Team roulette: segment size ∝ candidates per team; ticks computed from the wheel angle. */
export function TeamScene({ winner, segments, stopFraction, spins, display, reelTeams, durationMs, onReveal }: {
  winner: Employee;
  segments: TeamSegment[];
  stopFraction: number;
  spins: number;
  display: 'wheel' | 'reel';
  reelTeams: string[];
  durationMs: number;
  onReveal: () => void;
}) {
  const { t } = useT();
  const spinMs = Math.max(1500, durationMs - 2200);
  const total = segments.reduce((a, b) => a + b.count, 0) || 1;
  const arcs = useMemo(() => {
    let a = 0;
    return segments.map((sg) => {
      const w = (360 * sg.count) / total;
      const r = { ...sg, a0: a, a1: a + w };
      a += w;
      return r;
    });
  }, [segments, total]);
  const win = arcs.find((x) => x.team === winner.Team) ?? arcs[0]!;
  const targetTheta = win.a0 + stopFraction * (win.a1 - win.a0);
  const finalR = spins * 360 + (360 - targetTheta);

  // Reel mode (> 16 teams)
  const itemH = 110;
  const strip = useMemo(() => {
    const reps = 6;
    const out: string[] = [];
    for (let i = 0; i < reps; i++) out.push(...reelTeams);
    return out;
  }, [reelTeams]);
  const finalIdx = reelTeams.length * 5 + Math.max(0, reelTeams.indexOf(winner.Team));

  const lastSeg = useRef(-1);
  const revealed = useRef(false);
  const cues = useMemo<Cue[]>(() => [{ at: spinMs, fn: () => audio.play('impact') }, { at: spinMs + 150, fn: () => audio.play('sparkle', { gain: 0.6 }) }], [spinMs]);
  const ms = useSceneClock(cues, (e) => {
    const k = easeOutCubic(e / spinMs);
    let segIdx: number;
    if (display === 'wheel') {
      const R = finalR * k;
      const theta = (((-R % 360) + 360) % 360);
      segIdx = arcs.findIndex((x) => theta >= x.a0 && theta < x.a1);
    } else {
      segIdx = Math.floor(finalIdx * k);
    }
    if (segIdx !== lastSeg.current && e < spinMs) {
      lastSeg.current = segIdx;
      audio.play('tick', { pitch: 0.9 + Math.random() * 0.2 });
    }
    if (e >= spinMs && !revealed.current) {
      revealed.current = true;
      onReveal();
    }
  });
  const k = easeOutCubic(ms / spinMs);
  const stopped = ms >= spinMs;

  return (
    <div className={s.sceneCenter}>
      <div className={s.kicker}>{t('reveal.teamTitle')}</div>
      {display === 'wheel' ? (
        <div className={s.wheelWrap}>
          <div className={s.wheelPointer} />
          <svg viewBox="0 0 400 400" className={s.wheel} style={{ transform: `rotate(${finalR * k}deg)` }}>
            {arcs.map((a, i) => {
              const mid = (a.a0 + a.a1) / 2;
              const lp = polar(200, 200, 125, mid);
              const width = a.a1 - a.a0;
              return (
                <g key={a.team + i}>
                  <path d={arcPath(200, 200, 190, a.a0, a.a1)} fill={stopped && a === win ? '#39FF88' : SEG_COLORS[i % SEG_COLORS.length]} stroke="#39FF88" strokeOpacity={0.5} strokeWidth={1} />
                  {width > 9 ? (
                    <text
                      x={lp.x}
                      y={lp.y}
                      fill={stopped && a === win ? '#031' : '#E8FFF0'}
                      fontSize={width > 30 ? 15 : 11}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      transform={`rotate(${mid - 90} ${lp.x} ${lp.y})`}
                    >
                      {(a.team || '–').length > 16 ? `${(a.team || '–').slice(0, 15)}…` : a.team || '–'}
                    </text>
                  ) : null}
                </g>
              );
            })}
            <circle cx={200} cy={200} r={34} fill="#030605" stroke="#39FF88" strokeWidth={3} />
          </svg>
        </div>
      ) : (
        <div className={s.reelWindow} style={{ height: itemH * 3 }}>
          <div className={s.reelStrip} style={{ transform: `translateY(${-(finalIdx * k - 1) * itemH}px)` }}>
            {strip.map((name, i) => (
              <div key={i} className={`${s.reelItem} ${stopped && i === finalIdx ? s.reelItemWin : ''}`} style={{ height: itemH }}>
                <FitText>{name || '–'}</FitText>
              </div>
            ))}
          </div>
          <div className={s.reelMarker} style={{ top: itemH, height: itemH }} />
        </div>
      )}
      <div className={s.cheer} style={{ opacity: stopped ? 1 : 0, transform: `scale(${stopped ? 1 : 0.6})` }}>
        <FitText>{t('reveal.teamCheer', { team: winner.Team || '–' })}</FitText>
      </div>
    </div>
  );
}

/** Airport split-flap board flipping into the winner's Level. */
export function LevelScene({ winner, options, durationMs, onReveal }: { winner: Employee; options: string[]; durationMs: number; onReveal: () => void }) {
  const { t } = useT();
  const target = (winner.Level || '–').toUpperCase();
  const len = Math.max(target.length, ...options.map((o) => o.length), 2);
  const padded = target.padEnd(len, ' ');
  const lockStart = durationMs * 0.25;
  const gap = Math.min(450, (durationMs * 0.45) / len);
  const lockAt = (i: number) => lockStart + i * gap;
  const allLocked = lockAt(len - 1);
  const lastFlip = useRef(0);
  const revealed = useRef(false);
  const cues = useMemo<Cue[]>(() => Array.from({ length: len }, (_, i) => ({ at: lockAt(i), fn: () => audio.play('lock', { gain: 0.5 }) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [len, lockStart, gap]);
  const ms = useSceneClock(cues, (e) => {
    if (e < allLocked && e - lastFlip.current > 65) {
      lastFlip.current = e;
      audio.play('flip', { gain: 0.6 });
    }
    if (e >= allLocked + 200 && !revealed.current) {
      revealed.current = true;
      onReveal();
    }
  });
  const pool = options.length ? options.map((o) => o.toUpperCase()) : [target];
  return (
    <div className={s.sceneCenter}>
      <div className={s.kicker}>{t('reveal.levelTitle')}</div>
      <div className={s.flapBoard}>
        {padded.split('').map((ch, i) => {
          const locked = ms >= lockAt(i);
          const shown = locked ? ch : ms < 200 ? ' ' : (pool[Math.floor(ms / 70 + i) % pool.length]!.padEnd(len, ' ')[i] ?? randomGlyph());
          return (
            <div key={i} className={`${s.flap} ${locked ? s.flapLocked : ''}`}>
              <span key={locked ? 'l' : Math.floor(ms / 70)} className={s.flapChar}>
                {shown === ' ' ? ' ' : shown}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Hacker-style decrypt into Job_Name, revealing one character at a time. */
export function DecryptText({ text, ms, startMs, endMs, className }: { text: string; ms: number; startMs: number; endMs: number; className?: string }) {
  const chars = Array.from(text || '–');
  const k = clamp01((ms - startMs) / (endMs - startMs));
  const n = Math.floor(k * chars.length);
  return (
    <span className={className}>
      {chars.map((c, i) => (
        <span key={i} className={i < n ? s.decOk : s.decRand}>
          {i < n || c === ' ' ? c : randomGlyph()}
        </span>
      ))}
    </span>
  );
}

export function JobScene({ winner, durationMs, onReveal }: { winner: Employee; durationMs: number; onReveal: () => void }) {
  const { t } = useT();
  const start = 400;
  const end = durationMs * 0.72;
  const chars = Array.from(winner.Job_Name || '–').length;
  const lastN = useRef(-1);
  const revealed = useRef(false);
  const ms = useSceneClock([{ at: 0, fn: () => audio.play('glitch', { gain: 0.5 }) }], (e) => {
    const n = Math.floor(clamp01((e - start) / (end - start)) * chars);
    if (n !== lastN.current) {
      lastN.current = n;
      audio.play('tick', { pitch: 1.4 });
    }
    if (e >= end + 200 && !revealed.current) {
      revealed.current = true;
      audio.play('lock', { gain: 0.6 });
      onReveal();
    }
  });
  return (
    <div className={s.sceneCenter}>
      <div className={s.kicker}>{t('reveal.jobTitle')}</div>
      <div className={s.decryptBox}>
        <FitText>
          <DecryptText text={winner.Job_Name} ms={ms} startMs={start} endMs={end} />
        </FitText>
      </div>
    </div>
  );
}

/** GID digit wheels locking one by one; the last digit of the chunk slows down and near-misses. */
export function GidScene({ winner, positions, revealedBefore, onReveal }: { winner: Employee; positions: number[]; revealedBefore: boolean[]; durationMs: number; onReveal: () => void }) {
  const { t } = useT();
  const digits = winner.GID.split('');
  const n = positions.length;
  const base = 900;
  const lockTimes = positions.map((_, j) => (j < n - 1 ? base + j * 1100 : base + (n - 1) * 1100 + 1500));
  const lastLock = lockTimes[n - 1]!;
  const slowStart = lastLock - 1500;
  const [flash, setFlash] = useState(0);
  const revealed = useRef(false);
  const cues = useMemo<Cue[]>(() => {
    const list: Cue[] = lockTimes.map((at) => ({
      at,
      fn: () => {
        audio.play('lock');
        setFlash((f) => f + 1);
      },
    }));
    list.push({ at: slowStart, fn: () => audio.play('drumroll', { duration: 1.45 }) });
    list.push({ at: 0, fn: () => audio.play('whoosh', { gain: 0.5 }) });
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastLock]);
  const ms = useSceneClock(cues, (e) => {
    if (e >= lastLock + 100 && !revealed.current) {
      revealed.current = true;
      onReveal();
    }
  });

  return (
    <div className={s.sceneCenter}>
      <div className={s.kicker}>{t('reveal.gidTitle')}</div>
      <div key={flash} className={`${s.gidRow} ${flash ? s.shake : ''}`}>
        {digits.map((d, i) => {
          const j = positions.indexOf(i);
          const wasShown = revealedBefore[i];
          let shown = '•';
          let cls = s.gidHidden;
          if (wasShown) {
            shown = d;
            cls = s.gidLocked;
          } else if (j >= 0) {
            const lockAt = lockTimes[j]!;
            const isLast = j === n - 1;
            if (ms >= lockAt) {
              shown = d;
              cls = `${s.gidLocked} ${s.gidJustLocked}`;
            } else if (isLast && ms >= slowStart) {
              // slow-mo: the interval between number changes grows; overshoot by one, then settle
              const k = (ms - slowStart) / 1500;
              if (k > 0.83) shown = String((Number(d) + 1) % 10);
              else {
                const steps = Math.floor(12 * (1 - Math.pow(1 - k / 0.83, 2)));
                shown = String((Number(d) + 1 + (12 - steps)) % 10);
              }
              cls = `${s.gidSpin} ${s.gidSlow}`;
            } else {
              shown = String(Math.floor(ms / 45 + i * 3) % 10);
              cls = s.gidSpin;
            }
          }
          return (
            <span key={i} className={`${s.gidDigit} ${cls}`}>
              {shown}
            </span>
          );
        })}
      </div>
      {flash ? <div key={`f${flash}`} className={s.flash80} /> : null}
    </div>
  );
}
