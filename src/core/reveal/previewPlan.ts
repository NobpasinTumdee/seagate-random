// Builds a one-stage plan for the Preview button in Settings. Pure; nothing here can reach the DB.

import type { Employee, EventSettings, StageKind } from '../types';
import { fxPick, type FxRng } from './fxRng';
import { buildRevealPlan, type RevealPlan } from './revealPlan';

/** Made-up people for previews when the roster is empty or too small to show the stage. */
function mockPool(): Employee[] {
  return Array.from({ length: 40 }, (_, i) => ({ Team: `Team ${'ABCDE'[i % 5]}`, GID: String(200000 + i * 137), Employee: `Sample Person ${i + 1}`, Job_Name: ['Engineer', 'Technician', 'Planner'][i % 3]!, Level: `P${(i % 4) + 1}` }));
}

export function buildPreviewPlan(stage: StageKind, roster: readonly Employee[], settings: Pick<EventSettings, 'stageTimings' | 'chargeStyle'>, rng: FxRng): RevealPlan {
  const climax = stage.startsWith('climax_') ? (stage.slice(7) as 'reel' | 'grid' | 'finalists' | 'decode') : 'decode';
  const clue = stage === 'charge' || stage === 'team' || stage === 'level' || stage === 'job' || stage === 'gid' ? stage : null;
  const attempt = (pool: readonly Employee[]): RevealPlan | null => {
    if (!pool.length) return null;
    const plan = buildRevealPlan(
      fxPick(rng, pool),
      pool,
      {
        preset: 'custom', // same durations as standard, any stage allowed
        custom: { stages: clue ? [{ id: clue, enabled: true }] : [], autoShuffle: false, climax, fakeOut: false, speed: 1 },
        grand: false, // the plain variants match the times shown in the table
        chargeStyle: settings.chargeStyle,
        timing: (k) => settings.stageTimings[k],
      },
      rng,
    );
    const step = plan.steps.find((s) => s.stage === stage);
    return step ? { ...plan, steps: [step], totalMs: step.durationMs } : null;
  };
  return attempt(roster) ?? attempt(mockPool())!;
}
