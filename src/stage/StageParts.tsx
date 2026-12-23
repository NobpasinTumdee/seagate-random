import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { DrawRecord, Employee, Prize, Round } from '../core/types';
import { confirmedWinners } from '../core/round/roundEngine';
import { goldSalungLabel, sumPrizes } from '../core/format/prizeLabel';
import { audio } from '../audio/AudioEngine';
import { useT } from '../i18n';
import { stepStream, streamColumn } from '../fx/motion';
import { useFrameLoop } from '../fx/useFrameLoop';
import { FitText } from '../components/FitText';
import { Button } from '../components/Button';
import { Modal } from '../components/Modal';
import { PrizeIcon } from './scenes/OpeningScenes';
import s from './stage.module.css';

export function Logo({ title }: { title: string }) {
  const [src, setSrc] = useState<string | null>('brand/logo.svg');
  return (
    <div className={s.logoWrap}>
      {src ? <img className={s.logo} src={src} alt="" onError={() => setSrc(src.endsWith('.svg') ? 'brand/logo.png' : null)} /> : null}
      <h1 className={s.eventTitle}>
        <FitText>{title}</FitText>
      </h1>
    </div>
  );
}

const STREAM_ROWS = 26;

/**
 * Falling names behind the idle screen. Driven by the shared loop and measured in screen heights
 * per second, so it looks the same on every monitor and ignores the OS "reduce motion" setting
 * (a CSS override of that setting used to make it race, see docs/BUGFIX-animation-speed.md).
 */
function DataStream({ eligible, quality }: { eligible: Employee[]; quality: 'high' | 'medium' | 'low' }) {
  const cols = quality === 'low' ? 5 : quality === 'medium' ? 8 : 12;
  // Keep the same names on screen when a data refresh returns an equal pool in a new array.
  const signature = useMemo(() => eligible.map((e) => e.GID).join('|'), [eligible]);
  const columns = useMemo(() => {
    if (!eligible.length) return [];
    return Array.from({ length: cols }, () => Array.from({ length: STREAM_ROWS }, () => eligible[Math.floor(Math.random() * eligible.length)]!));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, cols]);
  const wrap = useRef<HTMLDivElement>(null);
  const loop = useRef(1);
  const states = useRef(Array.from({ length: 12 }, (_, i) => streamColumn(i)));

  useLayoutEffect(() => {
    const measure = () => {
      const col = wrap.current?.firstElementChild as HTMLElement | null;
      if (col) loop.current = col.offsetHeight / 2 / window.innerHeight;
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [columns]);

  useFrameLoop((dt) => {
    const vh = window.innerHeight;
    const els = wrap.current?.children;
    if (!els) return;
    for (let i = 0; i < els.length; i++) {
      const st = (states.current[i] = stepStream(states.current[i]!, dt, loop.current));
      (els[i] as HTMLElement).style.transform = `translate(-50%, ${((st.pos - loop.current) * vh).toFixed(2)}px)`;
    }
  }, columns.length > 0);

  return (
    <div className={s.stream} aria-hidden ref={wrap}>
      {columns.map((col, i) => (
        <div key={i} data-stream-col={i} className={s.streamCol} style={{ left: `${(i + 0.5) * (100 / cols)}%` }}>
          {[...col, ...col].map((e, j) => (
            <div key={j}>
              {e.Employee} <span>{e.GID}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Idle / attract mode and the "ready" screen with the next prize preview. */
export function IdleScreen({ title, eligible, quality, nextPrize, nextLabel, hint }: { title: string; eligible: Employee[]; quality: 'high' | 'medium' | 'low'; nextPrize?: Prize; nextLabel?: string; hint: string }) {
  const { t, num, prize } = useT();
  return (
    <div className={s.idle}>
      <DataStream eligible={eligible} quality={quality} />
      <Logo title={title} />
      <div className={s.eligibleBig}>
        <span>{t('stage.eligible')}</span>
        <b>{num(eligible.length)}</b>
        <span>{t('common.people', { count: '' }).trim()}</span>
      </div>
      {nextPrize ? (
        <div className={`${s.nextPrize} ${nextPrize.type === 'gold' ? s.goldText : ''}`}>
          <small>{nextLabel ?? t('stage.nextPrize')}</small>
          <div className={s.nextPrizeValue}>
            <PrizeIcon prize={nextPrize} /> <FitText>{prize(nextPrize)}</FitText>
          </div>
          {nextPrize.note ? <div className={s.prizeNote}>{nextPrize.note}</div> : null}
        </div>
      ) : null}
      <div className={s.hint}>{eligible.length ? hint : t('stage.noRoster')}</div>
    </div>
  );
}

export function slotLabel(round: Round, rank: number, t: ReturnType<typeof useT>['t']): string {
  return round.equalPrize && round.mode === 'batch' ? t('prize.luckyNo', { rank }) : round.mode === 'batch' ? t('prize.rank', { rank }) : '';
}

/** Bottom rail with every slot of a batch: announced → name, upcoming → prize + glowing "?". */
export function PrizeRail({ round, draws, currentRank }: { round: Round; draws: DrawRecord[]; currentRank: number | null }) {
  const { t, prize } = useT();
  const ref = useRef<HTMLDivElement>(null);
  const confirmed = new Map(draws.filter((d) => d.roundId === round.id && d.status === 'confirmed').map((d) => [d.rank, d]));
  const revealing = new Map(draws.filter((d) => d.roundId === round.id && d.status === 'revealing').map((d) => [d.rank, d]));
  const pos = currentRank === null ? confirmed.size : round.revealSequence.indexOf(currentRank) + 1;
  useEffect(() => {
    ref.current?.querySelector('[data-current="1"]')?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [currentRank]);
  return (
    <div className={s.rail}>
      <div className={s.railLabel}>{t('stage.slotProgress', { pos: Math.max(1, pos), total: round.slots.length })}</div>
      <div className={s.railTrack} ref={ref}>
        {round.revealSequence.map((rank) => {
          const slot = round.slots.find((x) => x.rank === rank)!;
          const c = confirmed.get(rank);
          const isCur = rank === currentRank;
          return (
            <div key={rank} data-current={isCur ? '1' : '0'} className={`${s.railSlot} ${c ? s.railDone : ''} ${isCur ? s.railCurrent : ''}`}>
              <div className={s.railRank}>{round.equalPrize ? `#${rank}` : t('prize.rank', { rank })}</div>
              {c ? (
                <div className={s.railName}>
                  <FitText>{c.winner.Employee}</FitText>
                </div>
              ) : (
                <div className={s.railQ}>{revealing.get(rank) && !isCur ? '…' : '?'}</div>
              )}
              <div className={`${s.railPrize} ${slot.prize.type === 'gold' ? 'gold' : ''}`}>
                <FitText>{prize(slot.prize)}</FitText>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Hall of Winners at the end of a batch. Data comes from the DB (confirmed draws of the round). */
export function SummaryScreen({
  round,
  draws,
  askDecisions,
  onSaveDecisions,
  onExportJson,
  onExportCsv,
  onPrint,
  onHome,
}: {
  round: Round;
  draws: DrawRecord[];
  askDecisions: boolean;
  onSaveDecisions: (keep: Record<string, boolean>) => void;
  onExportJson: () => void;
  onExportCsv: () => void;
  onPrint: () => void;
  onHome: () => void;
}) {
  const { t, num, lang, prize } = useT();
  const winners = confirmedWinners(draws, round.id);
  const totals = sumPrizes(winners.map((w) => w.prize));
  const pending = winners.filter((w) => w.eligibilityDecision === 'pending');
  const [keep, setKeep] = useState<Record<string, boolean>>({});
  const top = winners.find((w) => w.rank === Math.min(...winners.map((x) => x.rank)));
  const rest = winners.filter((w) => w !== top);

  return (
    <div className={s.summary}>
      <h1 className={s.summaryTitle}>{t('summary.title')}</h1>
      {round.title ? <div className={s.summarySub}>{round.title}</div> : null}
      <div className={s.summaryTotals}>
        {totals.cash ? <span>{t('prize.totals.cash')} ฿{num(totals.cash)}</span> : null}
        {totals.goldSalung || totals.goldGram ? (
          <span className="gold">
            {t('prize.totals.gold')} {goldSalungLabel(totals.goldSalung, lang)}
            {totals.goldGram ? ` + ${num(totals.goldGram)} ${t('prize.unit.gram')}` : ''}
          </span>
        ) : null}
        {totals.items ? <span>{t('prize.totals.items')} {t('prize.totals.itemsCount', { count: totals.items })}</span> : null}
      </div>
      {winners.length === 0 ? <div className="muted">{t('summary.noWinners')}</div> : null}
      {top ? (
        <div className={`${s.hallTop} ${top.prize.type === 'gold' ? s.winnerCardGold : ''}`}>
          <div className={s.rankLabel}>{slotLabel(round, top.rank, t) || '#1'}</div>
          <div className={s.hallTopName}>
            <FitText>{top.winner.Employee}</FitText>
          </div>
          <div className="muted">
            {top.winner.Team || '–'} • GID {top.winner.GID}
          </div>
          <div className={top.prize.type === 'gold' ? 'gold' : ''}>{prize(top.prize)}</div>
        </div>
      ) : null}
      <div className={s.hallGrid}>
        {rest.map((w, i) => (
          <div key={w.id} className={s.hallCard} style={{ animationDelay: `${0.3 + i * 0.06}s` }}>
            <div className={s.hallRank}>{slotLabel(round, w.rank, t)}</div>
            <div className={s.hallName}>
              <FitText>{w.winner.Employee}</FitText>
            </div>
            <div className={s.hallMeta}>
              {w.winner.Team || '–'} • {w.winner.GID}
            </div>
            <div className={`${s.hallPrize} ${w.prize.type === 'gold' ? 'gold' : ''}`}>{prize(w.prize)}</div>
          </div>
        ))}
      </div>
      {askDecisions && pending.length ? (
        <div className={`panel ${s.decisionPanel}`}>
          <b>{t('summary.decisions')}</b> <span className="muted">— {t('summary.decisionsHint')}</span>
          <div className="row" style={{ margin: '8px 0' }}>
            <Button size="small" onClick={() => setKeep(Object.fromEntries(pending.map((d) => [d.id, true])))}>
              {t('summary.selectAll')}
            </Button>
            <Button size="small" onClick={() => setKeep({})}>
              {t('summary.selectNone')}
            </Button>
          </div>
          <div className={s.decisionList}>
            {pending.map((d) => (
              <label key={d.id} className="row" style={{ gap: 6 }}>
                <input type="checkbox" checked={!!keep[d.id]} onChange={(e) => setKeep({ ...keep, [d.id]: e.target.checked })} />
                {d.winner.Employee}
              </label>
            ))}
          </div>
          <Button variant="primary" onClick={() => onSaveDecisions(keep)}>
            {t('summary.saveDecisions')}
          </Button>
        </div>
      ) : null}
      <div className={`row ${s.summaryActions}`}>
        <Button disabled={!winners.length} onClick={onExportJson}>
          {t('summary.exportJson')}
        </Button>
        <Button disabled={!winners.length} onClick={onExportCsv}>
          {t('summary.exportCsv')}
        </Button>
        <Button disabled={!winners.length} onClick={onPrint}>
          {t('summary.print')}
        </Button>
        <Button variant="primary" onClick={onHome}>
          {t('summary.home')}
        </Button>
      </div>
    </div>
  );
}

export function ResumeScreen({ draw, onPlay, onShow }: { draw: DrawRecord; onPlay: () => void; onShow: () => void }) {
  const { t, prize } = useT();
  return (
    <div className={s.splash}>
      <div className={s.resumeBox}>
        <h1 className={s.resumeTitle}>{t('resume.title')}</h1>
        <p>{t('resume.body', { prize: prize(draw.prize) })}</p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <Button size="large" variant="primary" onClick={onPlay}>
            {t('resume.play')}
          </Button>
          <Button size="large" onClick={onShow}>
            {t('resume.show')}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Big stage-call countdown (T). Beeps each second; impact at zero. */
export function TimerOverlay({ seconds, onClose }: { seconds: number; onClose: () => void }) {
  const { t } = useT();
  const [left, setLeft] = useState(seconds);
  const [start] = useState(() => performance.now());
  // From the start timestamp, so the clock is right even after a slow frame or a hidden tab.
  useFrameLoop((_dt, now) => {
    const l = Math.min(seconds, Math.max(0, seconds - Math.floor((now - start) / 1000)));
    if (l === left) return;
    setLeft(l);
    if (l === 0) audio.play('impact');
    else if (l <= 5) audio.play('lock', { gain: 0.6 });
    else audio.play('tick');
  }, left > 0);
  return (
    <div className={s.timerOverlay} onClick={onClose}>
      <div className={s.timerTitle}>{t('timer.title')}</div>
      <div className={`${s.timerNum} ${left <= 5 ? s.timerUrgent : ''}`}>{left === 0 ? t('timer.done') : left}</div>
      <svg className={s.timerRing} viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="46" />
        <circle cx="50" cy="50" r="46" className={s.timerRingFg} style={{ strokeDashoffset: `${289 * (1 - left / seconds)}` }} />
      </svg>
      <div className={s.timerHint}>{t('timer.close')}</div>
    </div>
  );
}

export function ShortcutsModal({ onClose }: { onClose: () => void }) {
  const { t } = useT();
  const rows: [string, string][] = [
    ['Space / Enter / PageDown / →', t('shortcuts.main')],
    ['S', t('shortcuts.skip')],
    ['P', t('shortcuts.pause')],
    ['T', t('shortcuts.timer')],
    ['F', t('shortcuts.fullscreen')],
    ['M', t('shortcuts.mute')],
    ['L', t('shortcuts.lang')],
    ['H', t('shortcuts.hostbar')],
    ['?', t('shortcuts.help')],
    ['Esc', t('shortcuts.esc')],
  ];
  return (
    <Modal title={t('shortcuts.title')} onClose={onClose} footer={<Button onClick={onClose}>{t('common.close')}</Button>}>
      <table>
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <td>
                <kbd className="mono">{k}</kbd>
              </td>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Modal>
  );
}

export function ContinuousCountdown({ seconds, paused, onDone }: { seconds: number; paused: boolean; onDone: () => void }) {
  const { t } = useT();
  const total = seconds * 1000;
  const [left, setLeft] = useState(total);
  const elapsed = useRef(0);
  const done = useRef(false);
  // Counts visible time only: hiding the tab pauses it, so nobody is drawn while no one is looking.
  useFrameLoop(
    (dt) => {
      if (done.current) return;
      elapsed.current += dt * 1000;
      const l = Math.max(0, total - elapsed.current);
      setLeft(Math.ceil(l / 50) * 50);
      if (l === 0) {
        done.current = true;
        onDone();
      }
    },
    !paused,
    1,
  );
  const frac = left / total;
  return (
    <div className={s.contCountdown}>
      <svg viewBox="0 0 40 40">
        <circle cx="20" cy="20" r="17" />
        <circle cx="20" cy="20" r="17" className={s.timerRingFg} style={{ strokeDasharray: 107, strokeDashoffset: 107 * (1 - frac) }} />
      </svg>
      <span>{paused ? t('stage.paused') : t('stage.nextIn', { sec: Math.ceil(left / 1000) })}</span>
    </div>
  );
}
