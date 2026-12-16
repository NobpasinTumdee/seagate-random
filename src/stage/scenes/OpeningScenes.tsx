import { useMemo } from 'react';
import type { Prize } from '../../core/types';
import { prizeValueText } from '../../core/format/prizeLabel';
import { audio } from '../../audio/AudioEngine';
import { useT } from '../../i18n';
import { FitText } from '../../components/FitText';
import { clamp01, easeOutQuint, useSceneClock, type Cue } from '../useSceneClock';
import s from '../stage.module.css';

export function PrizeIcon({ prize, size = 1 }: { prize: Prize; size?: number }) {
  if (prize.type === 'gold') return <span className={s.goldBarMini} style={{ fontSize: `${size}em` }} aria-hidden />;
  return <span aria-hidden>{prize.type === 'cash' ? '฿' : '🎁'}</span>;
}

/** Prize showcase: odometer for cash, spinning 3D gold bar, or opening gift box. */
export function PrizeScene({ prize, durationMs }: { prize: Prize; durationMs: number }) {
  const { t, prize: label, lang } = useT();
  const land = Math.min(2600, durationMs * 0.55);
  const cues = useMemo<Cue[]>(() => [{ at: 0, fn: () => audio.play('whoosh') }, { at: land, fn: () => audio.play('impact') }], [land]);
  const ms = useSceneClock(cues);
  const k = easeOutQuint(ms / land);

  let visual: React.ReactNode;
  if (prize.type === 'cash') {
    const amount = prize.cashAmount ?? 0;
    const shown = Math.round(amount * k);
    const digits = String(amount).length;
    const str = String(shown).padStart(digits, '0');
    visual = (
      <div className={s.odometer}>
        <span className={s.odoCurrency}>฿</span>
        {str.split('').map((d, i) => (
          <span key={i} className={s.odoDigit}>
            {d}
          </span>
        ))}
      </div>
    );
  } else if (prize.type === 'gold') {
    visual = (
      <div className={s.goldStage}>
        <div className={s.goldBar}>
          <div className={s.goldFace}>GOLD 96.5%</div>
        </div>
        <div className={s.sparkles}>
          {Array.from({ length: 14 }, (_, i) => (
            <i key={i} style={{ ['--i' as string]: i }} />
          ))}
        </div>
      </div>
    );
  } else {
    visual = (
      <div className={`${s.gift} ${ms > land * 0.7 ? s.giftOpen : ''}`}>
        <div className={s.giftLid} />
        <div className={s.giftBox} />
        <div className={s.giftGlow} />
      </div>
    );
  }

  return (
    <div className={s.sceneCenter}>
      <div className={s.kicker} style={{ opacity: clamp01(ms / 400) }}>
        {t('reveal.nextPrizeIs')}
      </div>
      {visual}
      <div className={`${s.prizeTitle} ${prize.type === 'gold' ? s.goldText : ''}`} style={{ opacity: clamp01((ms - land * 0.6) / 500) }}>
        <FitText>{prize.type === 'cash' ? label(prize) : prize.type === 'gold' ? label(prize) : prizeValueText(prize, lang)}</FitText>
      </div>
      {prize.note ? (
        <div className={s.prizeNote} style={{ opacity: clamp01((ms - land) / 500) }}>
          {prize.note}
        </div>
      ) : null}
    </div>
  );
}

/** Energy charge with particles converging and a 3-2-1 countdown. */
export function ChargeScene({ durationMs, short, quality }: { durationMs: number; short: boolean; quality: 'high' | 'medium' | 'low' }) {
  const { t } = useT();
  const countdownStart = Math.max(300, durationMs - (short ? 1200 : 1900));
  const per = (durationMs - countdownStart) / 3;
  const cues = useMemo<Cue[]>(() => {
    const list: Cue[] = [{ at: 0, fn: () => audio.play('riser', { duration: countdownStart / 1000 }) }];
    if (!short) {
      // heartbeat accelerating
      let at = 0;
      let gap = 800;
      while (at < countdownStart - 200) {
        list.push({ at, fn: () => audio.play('heartbeat') });
        at += gap;
        gap = Math.max(260, gap * 0.82);
      }
    }
    for (let i = 0; i < 3; i++) list.push({ at: countdownStart + i * per, fn: () => audio.play(i === 2 ? 'impact' : 'lock', { gain: 0.8 }) });
    return list;
  }, [countdownStart, per, short]);
  const ms = useSceneClock(cues);
  const fill = clamp01(ms / countdownStart);
  const n = ms >= countdownStart ? 3 - Math.min(2, Math.floor((ms - countdownStart) / per)) : null;
  const particles = quality === 'low' ? 12 : quality === 'medium' ? 24 : 40;

  return (
    <div className={s.sceneCenter}>
      <div className={s.kicker}>{t('reveal.charging')}</div>
      <div className={s.chargeCore} style={{ transform: `scale(${0.6 + fill * 0.6})` }}>
        <div className={s.chargeRing} />
        {Array.from({ length: particles }, (_, i) => (
          <i key={i} className={s.chargeParticle} style={{ ['--a' as string]: `${(i * 360) / particles}deg`, ['--d' as string]: `${(i % 5) * 0.12}s` }} />
        ))}
        {n !== null ? (
          <div key={n} className={s.countdown}>
            {n}
          </div>
        ) : null}
      </div>
      <div className={s.chargeBar}>
        <div className={s.chargeFill} style={{ transform: `scaleX(${fill})` }} />
      </div>
      <div className={s.chargePct}>{Math.round(fill * 100)}%</div>
    </div>
  );
}
