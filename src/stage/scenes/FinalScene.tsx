import { useContext, useEffect, useMemo } from 'react';
import type { Employee, Prize } from '../../core/types';
import { audio } from '../../audio/AudioEngine';
import { grandShow, stopConfetti, winnerBurst } from '../../fx/confetti';
import { useT } from '../../i18n';
import { FitText } from '../../components/FitText';
import { SceneSpeedContext, useSceneClock, type Cue } from '../useSceneClock';
import { PrizeIcon } from './OpeningScenes';
import s from '../stage.module.css';

/** Winner reveal. Grand variant: long fireworks, gold rain, light ring and letter-by-letter name. */
export function FinalScene({ winner, prize, grand, revealPositions, quality, rankLabel }: { winner: Employee; prize: Prize; grand: boolean; revealPositions: number[]; quality: 'high' | 'medium' | 'low'; rankLabel?: string }) {
  const { t, prize: label } = useT();
  const cues = useMemo<Cue[]>(() => [{ at: 0, fn: () => audio.play('impact') }, { at: 180, fn: () => audio.play('fanfare') }], []);
  useSceneClock(cues);
  const speed = useContext(SceneSpeedContext);

  useEffect(() => {
    if (grand) grandShow(quality, quality === 'low' ? 4000 : 7000, speed);
    else winnerBurst(quality, speed);
    return () => stopConfetti();
  }, [grand, quality, speed]);

  const nameChars = Array.from(winner.Employee);
  const newDigits = new Set(revealPositions);

  return (
    <div className={`${s.sceneCenter} ${s.finalScene}`}>
      <div className={s.whiteFlash} />
      <div className={s.shockwave} />
      {quality !== 'low' ? (
        <>
          <div className={`${s.beam} ${s.beamLeft}`} />
          <div className={`${s.beam} ${s.beamRight}`} />
        </>
      ) : null}
      <div className={s.congrats}>{t('reveal.congrats')}</div>
      <div className={`${s.winnerCard} ${prize.type === 'gold' ? s.winnerCardGold : ''}`}>
        {grand && quality !== 'low' ? <div className={s.lightRing} /> : null}
        {rankLabel ? <div className={s.rankLabel}>{rankLabel}</div> : null}
        <div className={s.winnerName}>
          <FitText>
            {grand
              ? nameChars.map((c, i) => (
                  <span key={i} className={s.popLetter} style={{ animationDelay: `${0.35 + i * 0.06}s` }}>
                    {c === ' ' ? ' ' : c}
                  </span>
                ))
              : winner.Employee}
          </FitText>
        </div>
        <div className={s.winnerGid}>
          GID{' '}
          {winner.GID.split('').map((d, i) => (
            <span key={i} className={newDigits.has(i) ? s.gidNew : undefined}>
              {d}
            </span>
          ))}
        </div>
        <div className={s.winnerMeta}>
          <span>
            <small>{t('field.team')}</small>
            <FitText>{winner.Team || '–'}</FitText>
          </span>
          <span>
            <small>{t('field.job')}</small>
            <FitText>{winner.Job_Name || '–'}</FitText>
          </span>
          <span>
            <small>{t('field.level')}</small>
            <FitText>{winner.Level || '–'}</FitText>
          </span>
        </div>
        <div className={`${s.winnerPrize} ${prize.type === 'gold' ? s.goldText : ''}`}>
          <PrizeIcon prize={prize} />
          <FitText>{label(prize)}</FitText>
        </div>
        {prize.note ? <div className={s.prizeNote}>{prize.note}</div> : null}
      </div>
    </div>
  );
}
