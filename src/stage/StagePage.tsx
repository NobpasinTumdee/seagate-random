import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useT } from '../i18n';
import { useAppData } from '../state/AppData';
import { useToast } from '../components/Toast';
import { usePrint } from '../components/Print';
import { Button } from '../components/Button';
import { isModalOpen } from '../components/Modal';
import { ConfirmModal, ForfeitModal, PendingDecisionsModal, ReasonModal } from '../components/Dialogs';
import { initialStageState, isBusyPhase, stageReducer, type StageEvent, type StageState } from '../state/stageReducer';
import { drawNext } from '../core/draw/drawService';
import { cancelRound, changeRepeatPolicy, confirmDraw, createRound, forfeitDraw, RepoError, reopenRound, setDecisions, type NewRoundInput } from '../db/repo';
import { getBlockingPendingDraws, getNextRank, getSlot, isRoundComplete } from '../core/round/roundEngine';
import { buildRevealPlan } from '../core/reveal/revealPlan';
import { resolveStageTiming, ruleForRank } from '../core/reveal/timing';
import { createPressGuard } from '../core/reveal/playerMachine';
import { mulberry32, seedFromString } from '../core/reveal/fxRng';
import type { DrawRecord, EligibilityDecision, Employee } from '../core/types';
import { audio } from '../audio/AudioEngine';
import { Background } from '../fx/Background';
import { exportCsv, exportJson } from '../lib/exporters';
import { useAudioState } from '../pages/SettingsPage';
import { RevealPlayer, type RevealController } from './RevealPlayer';
import { PrepareModal } from './PrepareModal';
import { ContinuousCountdown, IdleScreen, PrizeRail, ResumeScreen, ShortcutsModal, slotLabel, SummaryScreen, TimerOverlay } from './StageParts';
import s from './stage.module.css';

// Splash must be clicked once per page load (audio autoplay policy).
let splashDone = false;

export function StagePage() {
  const i18n = useT();
  const { t, num, toggleLang } = i18n;
  const toast = useToast();
  const print = usePrint();
  const app = useAppData();
  const { db, ctx, data, eligible, activeRound, lock } = app;
  const settings = ctx.event.settings;
  const quality = settings.effectsQuality;
  useAudioState();

  // ---- state machine (ref mirrors state synchronously to block double presses) ----
  const [state, dispatch] = useReducer(stageReducer, initialStageState);
  const stateRef = useRef<StageState>(state);
  const send = useCallback((ev: StageEvent) => {
    stateRef.current = stageReducer(stateRef.current, ev);
    dispatch(ev);
  }, []);

  const [started, setStarted] = useState(splashDone);
  const [showPrepare, setShowPrepare] = useState(false);
  const [showPending, setShowPending] = useState(false);
  const [forfeitTarget, setForfeitTarget] = useState<DrawRecord | null>(null);
  const [redrawAsk, setRedrawAsk] = useState<DrawRecord | null>(null);
  const [cancelAsk, setCancelAsk] = useState(false);
  const [timer, setTimer] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  const [hostHidden, setHostHidden] = useState(false);
  const [mouseIdle, setMouseIdle] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  const [finalDone, setFinalDone] = useState(false);
  const [drawCache, setDrawCache] = useState<DrawRecord | null>(null);
  const player = useRef<RevealController>(null);
  const pressGuard = useRef(createPressGuard());

  const phase = state.phase;
  const viewer = lock !== 'owner';
  const round = state.roundId ? data.rounds.find((r) => r.id === state.roundId) : undefined;
  const currentDraw = state.drawId ? (data.draws.find((d) => d.id === state.drawId) ?? (drawCache?.id === state.drawId ? drawCache : undefined)) : undefined;
  const nextRank = round ? getNextRank(round, data.draws) : null;
  const blockingPending = useMemo(() => getBlockingPendingDraws(data.draws, data.rounds, activeRound?.id ?? null), [data.draws, data.rounds, activeRound]);

  // Busy flag for navigation blocking + unload warning.
  useEffect(() => {
    const busy = isBusyPhase(phase);
    app.setStageBusy(busy);
    if (!busy) return;
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);
  useEffect(() => () => app.setStageBusy(false), [app]);

  // ---- init: derive the stage phase from the DB (never draws) ----
  // A view-only tab never resumes or answers decisions: the owner tab may be mid-reveal and
  // only the owner writes to the DB.
  const init = useCallback(() => {
    const revealing = data.draws.find((d) => d.status === 'revealing');
    if (revealing && !viewer) {
      send({ type: 'RESUME_FOUND', roundId: revealing.roundId, drawId: revealing.id });
      return;
    }
    if (activeRound) send({ type: 'PREPARE', roundId: activeRound.id });
    if (!viewer && getBlockingPendingDraws(data.draws, data.rounds, activeRound?.id ?? null).length) setShowPending(true);
  }, [data.draws, data.rounds, activeRound, send, viewer]);

  const initDone = useRef(false);
  useEffect(() => {
    if (started && !initDone.current) {
      initDone.current = true;
      init();
    }
  }, [started, init]);

  // Promoted from viewer to owner (the other stage tab closed): pick up an unfinished reveal.
  useEffect(() => {
    if (!started || viewer) return;
    const p = stateRef.current.phase;
    if (p !== 'idle' && p !== 'ready') return;
    const revealing = data.draws.find((d) => d.status === 'revealing');
    if (revealing) {
      send({ type: 'RESUME_FOUND', roundId: revealing.roundId, drawId: revealing.id });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewer, started]);

  // If a round becomes active while idle (e.g. reopened from History in another tab), pick it up.
  useEffect(() => {
    if (!started) return;
    if (stateRef.current.phase === 'idle' && activeRound) send({ type: 'PREPARE', roundId: activeRound.id });
    if (stateRef.current.phase === 'ready' && !activeRound) send({ type: 'RESET' });
  }, [activeRound, started, send]);

  // Idle ambient pad.
  useEffect(() => {
    if (started && (phase === 'idle' || phase === 'ready')) audio.startAmbient();
    else audio.stopAmbient();
    return () => audio.stopAmbient();
  }, [phase, started]);

  const start = async (fullscreen: boolean) => {
    splashDone = true;
    await audio.unlock();
    if (fullscreen) await document.documentElement.requestFullscreen?.().catch(() => undefined);
    setStarted(true);
  };

  // ---- drawing (ONLY from user event handlers — never from useEffect, see drawService) ----
  const doDraw = async (roundId: string) => {
    if (viewer) {
      toast(t('err.viewOnly'), 'error');
      return;
    }
    if (stateRef.current.phase !== 'ready' || stateRef.current.roundId !== roundId) return;
    if (getBlockingPendingDraws(data.draws, data.rounds, roundId).length) {
      setShowPending(true);
      return;
    }
    send({ type: 'DRAW' });
    setFinalDone(false);
    const res = await drawNext({ db }, ctx.event.id, roundId);
    if (!res.ok) {
      send({ type: 'DRAW_FAIL', error: res.reason });
      toast(t(`err.draw.${res.reason}`, { detail: res.detail ?? '' }), 'error');
      await app.refresh();
      if (res.reason === 'pendingDecisions') setShowPending(true);
      return;
    }
    setDrawCache(res.draw);
    send({ type: 'DRAW_OK', drawId: res.draw.id });
    void app.refresh();
  };

  const startRoundAndDraw = async (input: NewRoundInput) => {
    try {
      const r = await createRound(db, ctx.event.id, input);
      await app.refresh();
      send({ type: 'PREPARE', roundId: r.id });
      return r.id;
    } catch (e) {
      toast(e instanceof RepoError ? t(`err.repo.${e.code}`) : t('common.error', { detail: String(e) }), 'error');
      return null;
    }
  };

  const onFinal = async () => {
    const id = stateRef.current.drawId;
    if (!id || viewer) return;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        await confirmDraw(db, id);
        await app.refresh();
        send({ type: 'REVEALED' });
        return;
      } catch (e) {
        if (attempt === 3) toast(t('common.error', { detail: String(e) }), 'error');
        await new Promise((r) => setTimeout(r, 300));
      }
    }
  };

  // Single mode ask-policy: question pops up in the corner once revealed.
  const singlePending = phase === 'revealed' && finalDone && round?.mode === 'single' && currentDraw?.status === 'confirmed' && currentDraw.eligibilityDecision === 'pending';

  const saveDecisions = async (decisions: { drawId: string; decision: EligibilityDecision }[], applyAll: 'keep' | 'remove' | null) => {
    await setDecisions(db, decisions);
    if (applyAll) await changeRepeatPolicy(db, ctx.realEvent.id, ctx.event.id, applyAll === 'keep' ? 'include' : 'exclude', false);
    setShowPending(false);
    await app.refresh();
  };

  const roundDone = round ? isRoundComplete(round, data.draws) || round.status === 'completed' : false;

  const nextPerson = async () => {
    if (!round) return;
    if (stateRef.current.phase !== 'revealed') return;
    if (round.mode === 'batch' && nextRank !== null && round.status === 'in_progress') {
      send({ type: 'NEXT' });
      await doDraw(round.id);
    } else if (round.mode === 'batch') {
      send({ type: 'ROUND_DONE' });
    } else {
      send({ type: 'RESET' });
    }
  };

  const ack = () => {
    if (stateRef.current.phase === 'revealed' || stateRef.current.phase === 'summary') send({ type: 'RESET' });
    if (activeRound) send({ type: 'PREPARE', roundId: activeRound.id });
  };

  const openPrepare = () => {
    if (viewer) return toast(t('err.viewOnly'), 'error');
    if (blockingPending.length) return setShowPending(true);
    if (activeRound) return toast(t('stage.roundInProgress'), 'warn');
    setShowPrepare(true);
  };

  const mainAction = () => {
    if (!pressGuard.current(false, performance.now())) return; // debounce "next"
    const p = stateRef.current.phase;
    if (p === 'idle') openPrepare();
    else if (p === 'ready' && stateRef.current.roundId) void doDraw(stateRef.current.roundId);
    else if (p === 'revealing') player.current?.next();
    else if (p === 'revealed') {
      if (round?.mode === 'single') ack();
      else void nextPerson();
    } else if (p === 'summary') ack();
  };

  const doForfeit = async (d: DrawRecord, reason: string) => {
    try {
      await forfeitDraw(db, d.id, reason);
      setForfeitTarget(null);
      toast(t('forfeit.done'));
      await app.refresh();
      setRedrawAsk(d);
    } catch (e) {
      toast(e instanceof RepoError ? t(`err.repo.${e.code}`) : String(e), 'error');
    }
  };

  const doRedraw = async (d: DrawRecord) => {
    setRedrawAsk(null);
    try {
      await reopenRound(db, d.roundId);
      await app.refresh();
      send({ type: 'PREPARE', roundId: d.roundId });
      await doDraw(d.roundId);
    } catch (e) {
      toast(e instanceof RepoError ? t(`err.repo.${e.code}`) : String(e), 'error');
    }
  };

  const skipRedraw = () => {
    const d = redrawAsk;
    setRedrawAsk(null);
    if (!d) return;
    const r = data.rounds.find((x) => x.id === d.roundId);
    if (r?.mode === 'batch' && r.status === 'in_progress') send({ type: 'NEXT' });
    else if (r?.mode === 'batch') send({ type: 'ROUND_DONE' });
    else send({ type: 'RESET' });
  };

  const drawAgainSamePrize = async () => {
    if (!round || !currentDraw) return;
    if (blockingPending.length || singlePending) return setShowPending(true);
    send({ type: 'RESET' });
    const id = await startRoundAndDraw({ mode: 'single', title: round.title, slots: [{ rank: 1, prize: currentDraw.prize }], revealSequence: [1], equalPrize: true, pacing: round.pacing });
    if (id) await doDraw(id);
  };

  const exportRound = (kind: 'json' | 'csv') => {
    if (!round) return;
    const args = { eventName: ctx.event.name, scope: 'round' as const, draws: data.draws.filter((d) => d.roundId === round.id), rounds: data.rounds };
    if (kind === 'json') exportJson(args);
    else exportCsv(args, i18n);
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };

  // ---- keyboard & presenter clicker ----
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keyHandler.current = (e: KeyboardEvent) => {
    if (!started) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        void start(false);
      }
      return;
    }
    if (e.repeat) return; // holding a key must never draw repeatedly
    const tgt = e.target as HTMLElement | null;
    if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.tagName === 'SELECT' || tgt.isContentEditable)) return;
    if (isModalOpen()) return;
    const k = e.key;
    if (k === ' ' || k === 'Enter' || k === 'PageDown' || k === 'ArrowRight') {
      e.preventDefault();
      mainAction();
    } else if (k === 's' || k === 'S') {
      if (stateRef.current.phase === 'revealing') player.current?.skip();
    } else if (k === 'p' || k === 'P') setPaused((x) => !x);
    else if (k === 't' || k === 'T') setTimer((x) => !x);
    else if (k === 'f' || k === 'F') toggleFullscreen();
    else if (k === 'm' || k === 'M') audio.toggleMute();
    else if (k === 'l' || k === 'L') toggleLang();
    else if (k === 'h' || k === 'H') setHostHidden((x) => !x);
    else if (k === '?') setShortcuts(true);
    else if (k === 'Escape') {
      setTimer(false);
      setMenuOpen(false);
    }
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyHandler.current(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  // Host bar auto-hide after 3 s without mouse movement.
  useEffect(() => {
    let id = 0;
    const move = () => {
      setMouseIdle(false);
      clearTimeout(id);
      id = window.setTimeout(() => setMouseIdle(true), 3000);
    };
    window.addEventListener('mousemove', move);
    move();
    return () => {
      clearTimeout(id);
      window.removeEventListener('mousemove', move);
    };
  }, []);

  // ---- reveal plan (pure, deterministic per draw id so a resumed reveal replays the same) ----
  const rosterMap = useMemo(() => new Map(data.roster.map((e) => [e.GID, e])), [data.roster]);
  const planRound = currentDraw ? data.rounds.find((r) => r.id === currentDraw.roundId) : undefined;
  const plan = useMemo(() => {
    if (!currentDraw || !planRound) return null;
    const pool = currentDraw.poolGids.map((g) => (g === currentDraw.winner.GID ? currentDraw.winner : rosterMap.get(g))).filter((e): e is Employee => !!e);
    const snap = planRound.settingsSnapshot;
    // Everything about pacing comes from the round itself, so a settings change or a refresh cannot alter it.
    const { rank } = currentDraw;
    return buildRevealPlan(
      currentDraw.winner,
      pool,
      {
        preset: ruleForRank(planRound.pacing, rank)?.preset ?? 'quick',
        custom: snap.customReveal,
        grand: planRound.mode === 'single' || rank === 1,
        chargeStyle: snap.chargeStyle,
        timing: (stage) => resolveStageTiming(stage, rank, planRound, snap),
      },
      mulberry32(seedFromString(currentDraw.id)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentDraw?.id, planRound?.id]);

  // ---- render ----
  if (!started) {
    return (
      <div className={s.stage}>
        <Background quality={quality} />
        <div className={s.splash} onClick={() => void start(false)}>
          <div className={s.splashInner}>
            <div className={s.splashTitle}>{settings.eventTitle}</div>
            <div className={s.splashCta}>{t('stage.splash.title')}</div>
            <div className="row" style={{ justifyContent: 'center' }} onClick={(e) => e.stopPropagation()}>
              <Button size="large" variant="primary" onClick={() => void start(true)}>
                {t('stage.splash.fullscreen')}
              </Button>
              <Button size="large" onClick={() => void start(false)}>
                {t('stage.splash.window')}
              </Button>
            </div>
            <div className="muted">{t('stage.splash.hint')}</div>
          </div>
        </div>
      </div>
    );
  }

  const showRail = round?.mode === 'batch' && (phase === 'ready' || phase === 'drawing' || phase === 'revealing' || phase === 'revealed');
  const readySlot = round && nextRank !== null ? getSlot(round, nextRank) : undefined;
  const continuous = round?.mode === 'batch' && round.settingsSnapshot.batchFlow === 'continuous';
  const showHost = !hostHidden && !mouseIdle;

  let body: React.ReactNode;
  if (phase === 'resume' && currentDraw) {
    body = <ResumeScreen draw={currentDraw} onPlay={() => send({ type: 'RESUME_PLAY', skipToFinal: false })} onShow={() => send({ type: 'RESUME_PLAY', skipToFinal: true })} />;
  } else if ((phase === 'revealing' || phase === 'revealed') && currentDraw && plan && planRound) {
    body = (
      <RevealPlayer
        key={currentDraw.id}
        ref={player}
        plan={plan}
        prize={currentDraw.prize}
        winner={currentDraw.winner}
        quality={quality}
        startAtFinal={state.skipToFinal}
        rankLabel={slotLabel(planRound, currentDraw.rank, t)}
        onFinal={() => void onFinal()}
        onEnd={() => setFinalDone(true)}
      />
    );
  } else if (phase === 'summary' && round) {
    body = (
      <SummaryScreen
        round={round}
        draws={data.draws}
        askDecisions={settings.repeatPolicy === 'ask'}
        onSaveDecisions={(keep) => void saveDecisions(data.draws.filter((d) => d.roundId === round.id && d.status === 'confirmed' && d.eligibilityDecision === 'pending').map((d) => ({ drawId: d.id, decision: keep[d.id] ? 'keep' : 'remove' })), null)}
        onExportJson={() => exportRound('json')}
        onExportCsv={() => exportRound('csv')}
        onPrint={() => print({ eventName: ctx.event.name, roundTitle: round.title ?? '', draws: data.draws.filter((d) => d.roundId === round.id && d.status === 'confirmed').sort((a, b) => a.rank - b.rank) })}
        onHome={ack}
      />
    );
  } else {
    body = (
      <IdleScreen
        title={settings.eventTitle}
        eligible={eligible}
        quality={quality}
        nextPrize={phase === 'ready' || phase === 'drawing' ? readySlot?.prize : undefined}
        nextLabel={round && readySlot ? slotLabel(round, readySlot.rank, t) || undefined : undefined}
        hint={phase === 'ready' ? t('stage.pressToDraw') : t('stage.pressToPrepare')}
      />
    );
  }

  return (
    <div className={`${s.stage} ${showHost ? '' : s.hideCursor}`}>
      <Background quality={quality} intensity={phase === 'revealing' ? 0.6 : phase === 'drawing' ? 1 : 0} />
      <div className={s.stageBody}>{body}</div>

      {phase === 'drawing' ? <div className={s.drawingOverlay}>{t('stage.drawing')}</div> : null}

      {/* corner badges */}
      <div className={s.cornerTL}>
        {round ? <span className="badge badge-green">{t(round.mode === 'single' ? 'stage.mode.single' : 'stage.mode.batch')}</span> : null}
        <span className="badge badge-muted">{t('stage.eligibleCount', { count: num(eligible.length) })}</span>
        {ctx.rehearsal ? <span className={`badge badge-orange ${s.rehearsalBadge}`}>{t('common.rehearsalBadge')}</span> : null}
        <span className="badge badge-muted" onClick={() => audio.toggleMute()} style={{ cursor: 'pointer' }}>
          {audio.muted ? '🔇' : '🔊'}
        </span>
      </div>
      {(phase === 'drawing' || phase === 'revealing' || phase === 'revealed') && currentDraw ? <div className={s.transparency}>{t('stage.transparency', { count: num(currentDraw.eligibleCount) })}</div> : null}
      {viewer ? <div className={s.viewerBanner}>{t('stage.viewOnly')}</div> : null}

      {showRail && round ? <PrizeRail round={round} draws={data.draws} currentRank={phase === 'ready' ? nextRank : (currentDraw?.rank ?? null)} /> : null}

      {continuous && round && phase === 'revealed' && finalDone ? (
        <ContinuousCountdown key={currentDraw?.id} seconds={round.settingsSnapshot.continuousDelaySec} paused={paused || isModalOpen()} onDone={() => void nextPerson()} />
      ) : null}

      {/* host bar */}
      <div className={`${s.hostBar} ${showHost ? '' : s.hostHidden} no-print`}>
        {phase === 'idle' ? (
          <Button variant="primary" onClick={openPrepare} disabled={viewer || !eligible.length}>
            {t('host.prepare')}
          </Button>
        ) : null}
        {phase === 'ready' && round ? (
          <>
            <Button variant="primary" onClick={() => void doDraw(round.id)} disabled={viewer}>
              {t('host.draw')}
            </Button>
            <Button variant="danger" onClick={() => setCancelAsk(true)} disabled={viewer}>
              {t('host.cancelRound')}
            </Button>
          </>
        ) : null}
        {phase === 'revealing' ? (
          <>
            <Button onClick={() => player.current?.next()}>{t('host.next')}</Button>
            <Button onClick={() => player.current?.skip()}>{t('host.skip')}</Button>
          </>
        ) : null}
        {phase === 'revealed' && round && currentDraw ? (
          round.mode === 'single' ? (
            <>
              <Button variant="primary" onClick={ack}>
                {t('host.ack')}
              </Button>
              <Button variant="danger" disabled={viewer || currentDraw.status !== 'confirmed'} onClick={() => setForfeitTarget(currentDraw)}>
                {t('host.forfeitRedraw')}
              </Button>
              <Button disabled={viewer} onClick={() => void drawAgainSamePrize()}>
                {t('host.drawAgain')}
              </Button>
              <Button onClick={() => exportRound('json')}>{t('host.exportRound')}</Button>
              {singlePending ? (
                <Button onClick={() => setShowPending(true)} className="warn">
                  {t('host.decide')}
                </Button>
              ) : null}
            </>
          ) : (
            <>
              <Button variant="primary" onClick={() => void nextPerson()}>
                {roundDone ? t('host.summary') : t('host.next')}
              </Button>
              {continuous ? <Button onClick={() => setPaused((x) => !x)}>{paused ? t('host.resume') : t('host.pause')}</Button> : null}
              <Button variant="danger" disabled={viewer || currentDraw.status !== 'confirmed'} onClick={() => setForfeitTarget(currentDraw)}>
                {t('host.forfeitRedraw')}
              </Button>
              {!roundDone ? (
                <Button variant="danger" disabled={viewer} onClick={() => setCancelAsk(true)}>
                  {t('host.cancelRound')}
                </Button>
              ) : null}
            </>
          )
        ) : null}
        <span className="spacer" />
        <Button size="small" onClick={() => setTimer((x) => !x)}>
          ⏱ {t('host.timer')}
        </Button>
        <Button size="small" onClick={() => audio.toggleMute()}>
          {audio.muted ? '🔇' : '🔊'} {t('host.sound')}
        </Button>
        <Button size="small" onClick={toggleLang}>
          {t('common.lang')}
        </Button>
        <Button size="small" onClick={toggleFullscreen}>
          ⛶ {t('host.fullscreen')}
        </Button>
        <Button size="small" onClick={() => setShortcuts(true)}>
          ? {t('host.shortcuts')}
        </Button>
        <div className={s.menuWrap}>
          <Button size="small" onClick={() => setMenuOpen((x) => !x)}>
            ☰ {t('host.menu')}
          </Button>
          {menuOpen ? (
            <div className={s.menu} onClick={() => setMenuOpen(false)}>
              {isBusyPhase(phase) ? <div className="muted" style={{ padding: 8, maxWidth: 260 }}>{t('nav.blocked')}</div> : null}
              {(['setup', 'roster', 'history', 'settings', 'simulate'] as const).map((p) =>
                isBusyPhase(phase) ? (
                  <span key={p} className={s.menuDisabled}>
                    {t(`nav.${p}`)}
                  </span>
                ) : (
                  <Link key={p} to={`/${p}`}>
                    {t(`nav.${p}`)}
                  </Link>
                ),
              )}
            </div>
          ) : null}
        </div>
      </div>

      {/* modals */}
      {showPrepare ? (
        <PrepareModal
          onCancel={() => setShowPrepare(false)}
          onReady={async (input) => {
            setShowPrepare(false);
            await startRoundAndDraw(input);
          }}
        />
      ) : null}
      {(showPending && blockingPending.length) || (singlePending && currentDraw) ? (
        <PendingDecisionsModal
          key={(singlePending && currentDraw ? [currentDraw] : blockingPending).map((d) => d.id).join()}
          corner={!!singlePending}
          draws={singlePending && currentDraw ? [currentDraw] : blockingPending}
          onSave={(d, all) => void saveDecisions(d, all)}
        />
      ) : null}
      {forfeitTarget ? <ForfeitModal name={forfeitTarget.winner.Employee} onCancel={() => setForfeitTarget(null)} onConfirm={(r) => void doForfeit(forfeitTarget, r)} /> : null}
      {redrawAsk ? <ConfirmModal title={t('forfeit.redrawTitle')} body={i18n.prize(redrawAsk.prize)} confirmLabel={t('forfeit.redrawYes')} onCancel={skipRedraw} onConfirm={() => void doRedraw(redrawAsk)} /> : null}
      {cancelAsk && round ? (
        <ReasonModal
          title={t('cancelRound.title')}
          body={t('cancelRound.body')}
          placeholder={t('cancelRound.reasonPlaceholder')}
          confirmLabel={t('cancelRound.confirm')}
          onCancel={() => setCancelAsk(false)}
          onConfirm={async (reason) => {
            setCancelAsk(false);
            if (isBusyPhase(stateRef.current.phase)) return;
            await cancelRound(db, round.id, reason);
            toast(t('cancelRound.done'));
            await app.refresh();
            send({ type: 'RESET' });
          }}
        />
      ) : null}
      {timer ? <TimerOverlay seconds={settings.stageCallTimerSec} onClose={() => setTimer(false)} /> : null}
      {shortcuts ? <ShortcutsModal onClose={() => setShortcuts(false)} /> : null}
    </div>
  );
}
