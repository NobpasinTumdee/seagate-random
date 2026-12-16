import { useMemo } from 'react';
import type { Prize } from '../../core/types';
import { prizeValueText } from '../../core/format/prizeLabel';
import { audio } from '../../audio/AudioEngine';
import { useT } from '../../i18n';
import { FitText } from '../../components/FitText';
import { clamp01, easeOutQuint, useSceneClock, type Cue } from '../useSceneClock';
import { HddSvg } from './Hdd';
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
export function ChargeScene({ durationMs, short, quality, style = 'countdown' }: { durationMs: number; short: boolean; quality: 'high' | 'medium' | 'low'; style?: 'countdown' | 'hdd' }) {
  if (style === 'hdd') return <HddChargeScene durationMs={durationMs} short={short} quality={quality} />;
  return <CountdownCharge durationMs={durationMs} short={short} quality={quality} />;
}

function CountdownCharge({ durationMs, short, quality }: { durationMs: number; short: boolean; quality: 'high' | 'medium' | 'low' }) {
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

// ---------------------------------------------------------------------------
// HDD data-extraction charge: spin-up → seek/read (hex dump streams out) → verify → found.

/** Cheap deterministic hash → byte, so the hex dump needs no state and never flickers randomly. */
function hexByte(i: number, j: number): string {
  let h = (i * 2654435761) ^ (j * 40503) ^ 0x5bd1e995;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 12;
  return ((h >>> 0) & 0xff).toString(16).padStart(2, '0').toUpperCase();
}

function HddChargeScene({ durationMs, short, quality }: { durationMs: number; short: boolean; quality: 'high' | 'medium' | 'low' }) {
  const { t } = useT();
  const D = durationMs;
  const tUp = D * (short ? 0.12 : 0.18);
  const tVerify = D * 0.8;
  const tFound = D * 0.92;
  const V = 0.95; // deg per ms at full speed

  const cues = useMemo<Cue[]>(() => {
    const list: Cue[] = [
      { at: 0, fn: () => audio.play('riser', { duration: tVerify / 1000, gain: 0.7 }) },
      { at: tVerify, fn: () => audio.play('lock', { gain: 0.8 }) },
      { at: tFound, fn: () => audio.play('impact', { gain: 0.9 }) },
      { at: tFound + 80, fn: () => audio.play('sparkle', { gain: 0.6 }) },
    ];
    // head seek clicks while reading
    for (let at = tUp; at < tVerify - 100; at += short ? 110 : 150) list.push({ at, fn: () => audio.play('tick', { pitch: 1.6, gain: 0.25 }) });
    return list;
  }, [tUp, tVerify, tFound, short]);
  const ms = useSceneClock(cues);

  const angle = ms < tUp ? (0.5 * V * ms * ms) / tUp : 0.5 * V * tUp + V * (ms - tUp);
  const reading = ms >= tUp && ms < tVerify;
  const readFrac = clamp01((ms - tUp) / (tVerify - tUp));
  const seek = reading ? Math.sin(ms / 130) * 9 + Math.sin(ms / 47) * 3.5 : ms < tUp ? -6 * (ms / tUp) : 0;
  const found = ms >= tFound;
  const rpm = Math.round(Math.min(1, ms / tUp) * 7200);
  const mbps = reading ? 180 + Math.round(Math.abs(Math.sin(ms / 210)) * 85) : 0;
  const lba = Math.floor(0x1a2b000 + readFrac * 0x7f3c40);

  const phase = ms < tUp ? t('reveal.hdd.spinUp') : reading ? (Math.floor(ms / 400) % 3 === 0 ? t('reveal.hdd.seek') : t('reveal.hdd.read')) : t('reveal.hdd.verify');
  const lineCount = quality === 'low' ? 5 : 7;
  const linesRead = Math.floor(readFrac * 64);
  const lines = Array.from({ length: Math.min(lineCount, linesRead) }, (_, k) => {
    const i = linesRead - Math.min(lineCount, linesRead) + k;
    const addr = (0x7c00 + i * 8).toString(16).toUpperCase().padStart(8, '0');
    return { i, addr, bytes: Array.from({ length: 8 }, (_, j) => hexByte(i, j)).join(' ') };
  });

  return (
    <div className={s.sceneCenter}>
      <div className={s.kicker}>{t('reveal.hdd.title')}</div>
      <div className={s.hddCharge}>
        <div className={`${s.hddDrive} ${found ? s.hddDriveFound : ''}`}>
          <HddSvg rotation={angle} seek={seek} headLit={found || reading} showCase blur={Math.min(1, ms / tUp)} className={s.hddSvg} />
        </div>
        <div className={`${s.hddLink} ${reading ? s.hddLinkOn : ''}`} aria-hidden>
          <span>0101101001110010110100101101001110</span>
        </div>
        <div className={s.hddTerm}>
          <div className={s.hddTermHead}>
            <span className={found ? s.hddOk : s.hddPhase}>{found ? '● ONLINE' : `● ${phase}`}</span>
            <span>{rpm.toLocaleString('en-US')} RPM</span>
          </div>
          <div className={s.hddLines}>
            {lines.map((l, idx) => (
              <div key={l.i} className={idx === lines.length - 1 ? s.hddLineNew : undefined}>
                <span className={s.hddAddr}>{l.addr}</span> {l.bytes}
              </div>
            ))}
          </div>
          <div className={s.hddStats}>
            <span>LBA 0x{lba.toString(16).toUpperCase()}</span>
            <span>{mbps} MB/s</span>
          </div>
          <div className={s.chargeBar}>
            <div className={s.chargeFill} style={{ transform: `scaleX(${found ? 1 : readFrac * 0.97})` }} />
          </div>
          <div className={s.hddResult}>{found ? t('reveal.hdd.found') : ms >= tVerify ? 'CRC32 … OK' : `${Math.round(readFrac * 100)}%`}</div>
        </div>
      </div>
    </div>
  );
}
