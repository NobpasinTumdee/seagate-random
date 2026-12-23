import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import type { Employee, Prize } from '../core/types';
import type { RevealPlan } from '../core/reveal/revealPlan';
import { startPlayer, stepPlayer, type PlayerEvent, type PlayerState } from '../core/reveal/playerMachine';
import { audio } from '../audio/AudioEngine';
import { useFrameLoop } from '../fx/useFrameLoop';
import { stopConfetti } from '../fx/confetti';
import { EvidenceBoard } from './EvidenceBoard';
import { SceneSpeedContext } from './useSceneClock';
import { ChargeScene, PrizeScene } from './scenes/OpeningScenes';
import { GidScene, JobScene, LevelScene, TeamScene } from './scenes/ClueScenes';
import { ClimaxScene } from './scenes/ClimaxScenes';
import { FinalScene } from './scenes/FinalScene';
import { useT } from '../i18n';
import s from './stage.module.css';

export interface RevealController {
  /** Advance to the next scene (manual mode, or to cut a scene short). */
  next: () => void;
  /** Jump straight to the final scene. Safe: the result is already committed. */
  skip: () => void;
}

interface Props {
  plan: RevealPlan;
  prize: Prize;
  winner: Employee;
  quality: 'high' | 'medium' | 'low';
  startAtFinal: boolean;
  rankLabel?: string;
  /** Called once when the final scene begins (commit status=confirmed). */
  onFinal?: () => void;
  /** Called once when the last scene has played out (and, in a preview, after its hold or Space). */
  onEnd: () => void;
}

/**
 * Plays a pre-built RevealPlan. One clock drives a pure state machine (playerMachine.ts), so
 * skipping or unmounting can never double-play a result. Hiding the tab pauses the reveal.
 */
export const RevealPlayer = forwardRef<RevealController, Props>(function RevealPlayer(
  { plan, prize, winner, quality, startAtFinal, rankLabel, onFinal, onEnd },
  ref,
) {
  const { t } = useT();
  const last = plan.steps.length - 1;
  const [state, setState] = useState<PlayerState>(() => startPlayer(startAtFinal ? last : 0));
  const stateRef = useRef(state);
  const { idx, phase } = state;
  const [boardIdx, setBoardIdx] = useState(startAtFinal ? last : 0);
  const finalCalled = useRef(false);
  const slot = useRef<HTMLDivElement>(null);
  const cbs = useRef({ onFinal, onEnd });
  cbs.current = { onFinal, onEnd };
  const step = plan.steps[idx]!;

  const send = (ev: PlayerEvent) => {
    const prev = stateRef.current;
    const next = stepPlayer(prev, ev, plan.steps);
    stateRef.current = next;
    // Elapsed time stays in the ref; only a change on screen needs a render.
    if (next.idx === prev.idx && next.phase === prev.phase) return;
    setState(next);
    setBoardIdx((b) => Math.max(b, next.phase === 'playing' ? (ev.type === 'SKIP' ? last : next.idx - 1) : next.idx));
    if (next.phase === 'ended') cbs.current.onEnd();
  };

  useImperativeHandle(ref, () => ({ next: () => send({ type: 'NEXT' }), skip: () => send({ type: 'SKIP' }) }));

  useFrameLoop(
    (dt) => {
      send({ type: 'TICK', dtMs: dt * 1000 });
      // CSS animations inside the scene follow the stage speed too.
      if (step.speed !== 1) for (const a of slot.current?.getAnimations({ subtree: true }) ?? []) if (a.playbackRate !== step.speed) a.playbackRate = step.speed;
    },
    phase !== 'ended' || step.speed !== 1,
    0.25,
  );

  // Layout effect: its cleanup runs before the next winner's player sets its own rate.
  useLayoutEffect(() => {
    audio.setRate(step.speed);
    return () => audio.setRate(1);
  }, [step.speed]);

  useEffect(() => {
    if (step.kind === 'final' && !finalCalled.current) {
      finalCalled.current = true;
      cbs.current.onFinal?.();
    }
  }, [step.kind]);

  useEffect(
    () => () => {
      audio.stopHeartbeat();
      stopConfetti();
    },
    [],
  );

  const reveal = () => setBoardIdx((b) => Math.max(b, idx));
  const board = plan.steps[Math.min(boardIdx, last)]!;
  const prevEvidence = idx > 0 ? plan.steps[idx - 1]!.evidence : plan.steps[0]!.evidence;

  let scene: React.ReactNode = null;
  switch (step.kind) {
    case 'prize':
      scene = <PrizeScene prize={prize} durationMs={step.baseMs} />;
      break;
    case 'charge':
      scene = <ChargeScene durationMs={step.baseMs} short={step.short} quality={quality} style={step.style} />;
      break;
    case 'team':
      scene = <TeamScene winner={winner} segments={step.segments} stopFraction={step.stopFraction} spins={step.spins} display={step.display} reelTeams={step.reelTeams} durationMs={step.baseMs} onReveal={reveal} />;
      break;
    case 'level':
      scene = <LevelScene winner={winner} options={step.options} durationMs={step.baseMs} onReveal={reveal} />;
      break;
    case 'job':
      scene = <JobScene winner={winner} durationMs={step.baseMs} onReveal={reveal} />;
      break;
    case 'gid':
      scene = <GidScene winner={winner} positions={step.positions} revealedBefore={prevEvidence.gid} durationMs={step.baseMs} onReveal={reveal} />;
      break;
    case 'climax':
      scene = <ClimaxScene climax={step.climax} winner={winner} durationMs={step.baseMs} onReveal={reveal} />;
      break;
    case 'final':
      scene = <FinalScene winner={winner} prize={prize} grand={step.grand} revealPositions={step.revealPositions} quality={quality} rankLabel={rankLabel} />;
      break;
  }

  return (
    <div className={s.reveal}>
      {step.kind !== 'final' && step.kind !== 'prize' ? <EvidenceBoard winner={winner} prize={prize} evidence={board.evidence} candidates={board.candidates} /> : null}
      <SceneSpeedContext.Provider value={step.speed}>
        <div key={idx} className={s.sceneSlot} ref={slot}>
          {scene}
        </div>
      </SceneSpeedContext.Provider>
      {phase === 'waiting' ? (
        <div className={s.manualNext} title={t('stage.manualNext')} data-waiting>
          ▶ <small>Space</small>
        </div>
      ) : null}
    </div>
  );
});
