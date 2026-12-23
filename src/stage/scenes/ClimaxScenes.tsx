import { useEffect, useMemo, useRef } from 'react';
import type { Employee } from '../../core/types';
import type { ClimaxPlan } from '../../core/reveal/revealPlan';
import { FINALISTS_T, GRID_T, REEL_T } from '../../core/reveal/timing';
import { audio } from '../../audio/AudioEngine';
import { useT } from '../../i18n';
import { FitText } from '../../components/FitText';
import { clamp01, easeInOutCubic, easeOutCubic, useSceneClock, type Cue } from '../useSceneClock';
import { DecryptText } from './ClueScenes';
import s from '../stage.module.css';

function Hype({ ms }: { ms: number }) {
  const { tArr } = useT();
  const lines = tArr('reveal.hype');
  const seed = useRef(Math.floor(Math.random() * lines.length));
  const idx = (seed.current + Math.floor(ms / 1800)) % lines.length;
  return (
    <div key={idx} className={s.hype}>
      {lines[idx]}
    </div>
  );
}

/** Heartbeat that speeds up through the climax; stops on unmount. */
function useHeartbeat(durationMs: number) {
  const setter = useRef<((b: number) => void) | null>(null);
  useEffect(() => {
    setter.current = audio.startHeartbeat(72);
    return () => audio.stopHeartbeat();
  }, []);
  return (ms: number) => setter.current?.(72 + 80 * clamp01(ms / durationMs));
}

export function ClimaxScene({ climax, winner, durationMs, onReveal }: { climax: ClimaxPlan; winner: Employee; durationMs: number; onReveal: () => void }) {
  const beat = useHeartbeat(durationMs);
  const wrap = useRef<HTMLDivElement>(null);
  const onFrame = (ms: number) => {
    beat(ms);
    wrap.current?.style.setProperty('--beat', `${Math.max(0.38, 0.85 - 0.47 * clamp01(ms / durationMs)).toFixed(2)}s`);
  };
  return (
    <div className={s.climax} ref={wrap}>
      {climax.type === 'reel' ? <ReelClimax plan={climax} winner={winner} durationMs={durationMs} onReveal={onReveal} onFrame={onFrame} /> : null}
      {climax.type === 'grid' ? <GridClimax plan={climax} winner={winner} onReveal={onReveal} onFrame={onFrame} /> : null}
      {climax.type === 'finalists' ? <FinalistsClimax plan={climax} winner={winner} onReveal={onReveal} onFrame={onFrame} /> : null}
      {climax.type === 'decode' ? <DecodeClimax winner={winner} durationMs={durationMs} onReveal={onReveal} onFrame={onFrame} /> : null}
    </div>
  );
}

type Sub<P> = P & { winner: Employee; onReveal: () => void; onFrame: (ms: number) => void };

function ReelClimax({ plan, winner, durationMs, onReveal, onFrame }: Sub<{ plan: Extract<ClimaxPlan, { type: 'reel' }>; durationMs: number }>) {
  const { t } = useT();
  const itemH = 120;
  const names = plan.names;
  const reps = Math.max(4, Math.ceil(48 / Math.max(1, names.length)) + 2);
  const strip = useMemo(() => {
    const out: Employee[] = [];
    for (let r = 0; r < reps; r++) out.push(...names);
    return out;
  }, [names, reps]);
  const winIdx = (reps - 1) * names.length + names.findIndex((n) => n.GID === winner.GID);
  const fakeIdx = plan.fakeOut ? (reps - 2) * names.length + names.findIndex((n) => n.GID === plan.fakeOut!.GID) : -1;
  const fake = fakeIdx >= 0;
  const spinMs = durationMs - REEL_T.landHold - (fake ? REEL_T.fakeHold + REEL_T.glitch + REEL_T.slide : 0);
  const holdEnd = spinMs + REEL_T.fakeHold;
  const glitchEnd = holdEnd + REEL_T.glitch;
  const slideEnd = glitchEnd + REEL_T.slide;
  const landAt = fake ? slideEnd : spinMs;

  const lastIdx = useRef(-1);
  const revealed = useRef(false);
  const cues = useMemo<Cue[]>(
    () =>
      fake
        ? [
            { at: spinMs, fn: () => audio.play('impact', { gain: 0.6 }) },
            { at: holdEnd, fn: () => audio.play('glitch') },
            { at: holdEnd + 250, fn: () => audio.play('glitch') },
            { at: slideEnd, fn: () => audio.play('impact') },
          ]
        : [{ at: spinMs, fn: () => audio.play('impact') }],
    [fake, spinMs, holdEnd, slideEnd],
  );
  const pos = (e: number) => {
    if (!fake) return winIdx * easeOutCubic(e / spinMs);
    if (e < spinMs) return fakeIdx * easeOutCubic(e / spinMs);
    if (e < glitchEnd) return fakeIdx;
    return fakeIdx + (winIdx - fakeIdx) * easeInOutCubic((e - glitchEnd) / REEL_T.slide);
  };
  const ms = useSceneClock(cues, (e) => {
    onFrame(e);
    const i = Math.round(pos(e));
    if (i !== lastIdx.current && e < landAt) {
      lastIdx.current = i;
      audio.play('tick');
    }
    if (e >= landAt && !revealed.current) {
      revealed.current = true;
      onReveal();
    }
  });
  const p = pos(ms);
  const glitching = fake && ms >= holdEnd && ms < glitchEnd;
  const landed = ms >= landAt;
  const first = Math.max(0, Math.floor(p) - 3);
  const last = Math.min(strip.length, Math.floor(p) + 4);

  return (
    <div className={s.sceneCenter}>
      <div className={`${s.reelWindow} ${s.nameReel} ${glitching ? s.glitch : ''}`} style={{ height: itemH * 3 }}>
        <div className={s.reelStrip} style={{ transform: `translateY(${-(p - 1) * itemH}px)` }}>
          <div style={{ height: first * itemH }} />
          {strip.slice(first, last).map((e, i) => {
            const idx = first + i;
            return (
              <div key={idx} className={`${s.reelItem} ${landed && idx === winIdx ? s.reelItemWin : ''}`} style={{ height: itemH }}>
                <FitText>{e.Employee}</FitText>
              </div>
            );
          })}
        </div>
        <div className={s.reelMarker} style={{ top: itemH, height: itemH }} />
      </div>
      {glitching ? (
        <div className={`${s.override} ${s.glitchText}`} data-text={t('reveal.systemOverride')}>
          {t('reveal.systemOverride')}
        </div>
      ) : (
        <Hype ms={ms} />
      )}
    </div>
  );
}

function GridClimax({ plan, winner, onReveal, onFrame }: Sub<{ plan: Extract<ClimaxPlan, { type: 'grid' }> }>) {
  const { t } = useT();
  const waveAt = (w: number) => GRID_T.first + w * GRID_T.wave;
  const end = waveAt(plan.waves.length - 1) + GRID_T.end;
  const deadAt = useMemo(() => {
    const m = new Map<string, number>();
    plan.waves.forEach((w, i) => w.forEach((g) => m.set(g, i)));
    return m;
  }, [plan.waves]);
  const revealed = useRef(false);
  const cues = useMemo<Cue[]>(
    () => [
      ...plan.waves.map((_, i) => ({ at: waveAt(i) - 500, fn: () => audio.play('whoosh', { gain: 0.6 }) })),
      ...plan.waves.map((_, i) => ({ at: waveAt(i), fn: () => audio.play('glitch', { gain: 0.6 }) })),
      { at: end, fn: () => audio.play('impact') },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plan.waves.length],
  );
  const ms = useSceneClock(cues, (e) => {
    onFrame(e);
    if (e >= end && !revealed.current) {
      revealed.current = true;
      onReveal();
    }
  });
  const wave = plan.waves.findIndex((_, i) => ms < waveAt(i));
  const currentWave = wave === -1 ? plan.waves.length : wave;
  const cols = Math.ceil(Math.sqrt(plan.tiles.length * 2.2));
  return (
    <div className={s.sceneCenter}>
      <div className={s.grid} style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
        {plan.tiles.map((e) => {
          const d = deadAt.get(e.GID);
          const dead = d !== undefined && d < currentWave;
          const isWin = e.GID === winner.GID;
          return (
            <div key={e.GID} className={`${s.tile} ${dead ? s.tileDead : ''} ${isWin && currentWave >= plan.waves.length ? s.tileWin : ''}`}>
              <FitText>{e.Employee}</FitText>
            </div>
          );
        })}
        {plan.extra > 0 ? <div className={`${s.tile} ${s.tileDead}`}>{t('reveal.moreTiles', { count: plan.extra })}</div> : null}
        {currentWave < plan.waves.length ? <div key={currentWave} className={s.laser} /> : null}
      </div>
      <Hype ms={ms} />
    </div>
  );
}

function FinalistsClimax({ plan, winner, onReveal, onFrame }: Sub<{ plan: Extract<ClimaxPlan, { type: 'finalists' }> }>) {
  const { t } = useT();
  const flipAt = (i: number) => FINALISTS_T.first + i * FINALISTS_T.step;
  const end = flipAt(plan.decoyOrder.length - 1) + FINALISTS_T.tail;
  const revealed = useRef(false);
  const cues = useMemo<Cue[]>(
    () => [
      ...plan.decoyOrder.map((_, i) => ({ at: flipAt(i), fn: () => (audio.play('flip'), audio.play('glitch', { gain: 0.5 })) })),
      { at: flipAt(plan.decoyOrder.length - 1) + 300, fn: () => audio.play('drumroll', { duration: 1.1 }) },
      { at: end, fn: () => audio.play('impact', { gain: 0.7 }) },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plan.decoyOrder.length],
  );
  const ms = useSceneClock(cues, (e) => {
    onFrame(e);
    if (e >= end && !revealed.current) {
      revealed.current = true;
      onReveal();
    }
  });
  return (
    <div className={s.sceneCenter}>
      <div className={s.cards}>
        {plan.cards.map((e) => {
          const di = plan.decoyOrder.indexOf(e.GID);
          const flipped = di >= 0 && ms >= flipAt(di);
          const isWin = e.GID === winner.GID;
          return (
            <div key={e.GID} className={`${s.card3} ${flipped ? s.card3Flipped : ''} ${isWin && ms >= end ? s.card3Win : ''}`}>
              <div className={s.card3Inner}>
                <div className={s.card3Back}>?</div>
                <div className={s.card3Front}>
                  <div className={s.notThis}>{t('reveal.notThis')}</div>
                  <FitText>{e.Employee}</FitText>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <Hype ms={ms} />
    </div>
  );
}

function DecodeClimax({ winner, durationMs, onReveal, onFrame }: Sub<{ durationMs: number }>) {
  const start = durationMs * 0.12;
  const end = durationMs * 0.85;
  const revealed = useRef(false);
  const lastN = useRef(-1);
  const len = Array.from(winner.Employee).length;
  const ms = useSceneClock([{ at: end, fn: () => audio.play('impact', { gain: 0.7 }) }], (e) => {
    onFrame(e);
    const n = Math.floor(clamp01((e - start) / (end - start)) * len);
    if (n !== lastN.current) {
      lastN.current = n;
      audio.play('tick', { pitch: 1.2 });
    }
    if (e >= end && !revealed.current) {
      revealed.current = true;
      onReveal();
    }
  });
  return (
    <div className={s.sceneCenter}>
      <div className={s.decryptBox} style={{ width: 'min(80vw, 1200px)' }}>
        <FitText>
          <DecryptText text={winner.Employee} ms={ms} startMs={start} endMs={end} className={s.decodeName} />
        </FitText>
      </div>
      <Hype ms={ms} />
    </div>
  );
}
