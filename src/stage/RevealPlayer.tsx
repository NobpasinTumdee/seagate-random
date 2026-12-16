import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { Employee, Prize } from '../core/types';
import type { RevealPlan } from '../core/reveal/revealPlan';
import { audio } from '../audio/AudioEngine';
import { stopConfetti } from '../fx/confetti';
import { EvidenceBoard } from './EvidenceBoard';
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
  advanceMode: 'auto' | 'manual';
  startAtFinal: boolean;
  rankLabel?: string;
  /** Called once when the final scene begins (commit status=confirmed). */
  onFinal: () => void;
  /** Called once when the final scene's intro animation has finished. */
  onFinalDone: () => void;
}

/**
 * Plays a pre-built RevealPlan. Every timer is owned by an effect keyed on the step index
 * and cleared on change/unmount, so skipping or unmounting can never double-play a result.
 */
export const RevealPlayer = forwardRef<RevealController, Props>(function RevealPlayer(
  { plan, prize, winner, quality, advanceMode, startAtFinal, rankLabel, onFinal, onFinalDone },
  ref,
) {
  const { t } = useT();
  const last = plan.steps.length - 1;
  const [idx, setIdx] = useState(startAtFinal ? last : 0);
  const [boardIdx, setBoardIdx] = useState(startAtFinal ? last : 0);
  const [waiting, setWaiting] = useState(false);
  const finalCalled = useRef(false);
  const finalDoneCalled = useRef(false);
  const cbs = useRef({ onFinal, onFinalDone });
  cbs.current = { onFinal, onFinalDone };
  const step = plan.steps[idx]!;

  useImperativeHandle(
    ref,
    () => ({
      next: () => {
        if (idx >= last) return;
        setBoardIdx((b) => Math.max(b, idx));
        setIdx(idx + 1);
      },
      skip: () => {
        if (idx >= last) return;
        setBoardIdx(last);
        setIdx(last);
      },
    }),
    [idx, last],
  );

  useEffect(() => {
    setWaiting(false);
    audio.stopHeartbeat();
    if (step.kind === 'final') {
      if (!finalCalled.current) {
        finalCalled.current = true;
        cbs.current.onFinal();
      }
      const id = window.setTimeout(() => {
        if (!finalDoneCalled.current) {
          finalDoneCalled.current = true;
          cbs.current.onFinalDone();
        }
      }, step.durationMs);
      return () => clearTimeout(id);
    }
    const id = window.setTimeout(() => {
      setBoardIdx((b) => Math.max(b, idx));
      if (advanceMode === 'auto') setIdx((i) => (i === idx ? i + 1 : i));
      else setWaiting(true);
    }, step.durationMs);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx]);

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
      scene = <PrizeScene prize={prize} durationMs={step.durationMs} />;
      break;
    case 'charge':
      scene = <ChargeScene durationMs={step.durationMs} short={step.short} quality={quality} style={step.style} />;
      break;
    case 'team':
      scene = <TeamScene winner={winner} segments={step.segments} stopFraction={step.stopFraction} spins={step.spins} display={step.display} reelTeams={step.reelTeams} durationMs={step.durationMs} onReveal={reveal} />;
      break;
    case 'level':
      scene = <LevelScene winner={winner} options={step.options} durationMs={step.durationMs} onReveal={reveal} />;
      break;
    case 'job':
      scene = <JobScene winner={winner} durationMs={step.durationMs} onReveal={reveal} />;
      break;
    case 'gid':
      scene = <GidScene winner={winner} positions={step.positions} revealedBefore={prevEvidence.gid} durationMs={step.durationMs} onReveal={reveal} />;
      break;
    case 'climax':
      scene = <ClimaxScene climax={step.climax} winner={winner} durationMs={step.durationMs} onReveal={reveal} />;
      break;
    case 'final':
      scene = <FinalScene winner={winner} prize={prize} grand={step.grand} revealPositions={step.revealPositions} quality={quality} rankLabel={rankLabel} />;
      break;
  }

  return (
    <div className={s.reveal}>
      {step.kind !== 'final' && step.kind !== 'prize' ? <EvidenceBoard winner={winner} prize={prize} evidence={board.evidence} candidates={board.candidates} /> : null}
      <div key={idx} className={s.sceneSlot}>
        {scene}
      </div>
      {waiting ? (
        <div className={s.manualNext} title={t('stage.manualNext')}>
          ▶
        </div>
      ) : null}
    </div>
  );
});
