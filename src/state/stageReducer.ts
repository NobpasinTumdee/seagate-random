// Stage state machine. Pure reducer — invalid transitions return the same state object.

export type StagePhase = 'idle' | 'ready' | 'drawing' | 'revealing' | 'revealed' | 'summary' | 'resume';

export interface StageState {
  phase: StagePhase;
  roundId: string | null;
  drawId: string | null;
  skipToFinal: boolean;
  error: string | null;
}

export type StageEvent =
  | { type: 'PREPARE'; roundId: string }
  | { type: 'DRAW' }
  | { type: 'DRAW_OK'; drawId: string }
  | { type: 'DRAW_FAIL'; error: string }
  | { type: 'REVEALED' }
  | { type: 'NEXT' }
  | { type: 'ROUND_DONE' }
  | { type: 'RESUME_FOUND'; roundId: string; drawId: string }
  | { type: 'RESUME_PLAY'; skipToFinal: boolean }
  | { type: 'SHOW_SUMMARY'; roundId: string }
  | { type: 'RESET' }
  | { type: 'CLEAR_ERROR' };

export const initialStageState: StageState = { phase: 'idle', roundId: null, drawId: null, skipToFinal: false, error: null };

/** Phases during which navigation away / new draws are blocked. */
export function isBusyPhase(p: StagePhase): boolean {
  return p === 'drawing' || p === 'revealing';
}

export function stageReducer(state: StageState, ev: StageEvent): StageState {
  switch (ev.type) {
    case 'PREPARE':
      if (state.phase === 'idle' || state.phase === 'ready' || state.phase === 'revealed' || state.phase === 'summary') {
        return { phase: 'ready', roundId: ev.roundId, drawId: null, skipToFinal: false, error: null };
      }
      return state;
    case 'DRAW':
      // Duplicate DRAW while drawing/revealing is ignored (double-press protection).
      if (state.phase !== 'ready') return state;
      return { ...state, phase: 'drawing', error: null };
    case 'DRAW_OK':
      if (state.phase !== 'drawing') return state;
      return { ...state, phase: 'revealing', drawId: ev.drawId, skipToFinal: false };
    case 'DRAW_FAIL':
      if (state.phase !== 'drawing') return state;
      return { ...state, phase: 'ready', error: ev.error };
    case 'REVEALED':
      if (state.phase !== 'revealing') return state;
      return { ...state, phase: 'revealed' };
    case 'NEXT':
      if (state.phase !== 'revealed') return state;
      return { ...state, phase: 'ready', drawId: null };
    case 'ROUND_DONE':
      if (state.phase !== 'revealed') return state;
      return { ...state, phase: 'summary' };
    case 'SHOW_SUMMARY':
      if (state.phase !== 'idle' && state.phase !== 'revealed') return state;
      return { ...state, phase: 'summary', roundId: ev.roundId };
    case 'RESUME_FOUND':
      if (state.phase !== 'idle' && state.phase !== 'ready') return state;
      return { phase: 'resume', roundId: ev.roundId, drawId: ev.drawId, skipToFinal: false, error: null };
    case 'RESUME_PLAY':
      if (state.phase !== 'resume') return state;
      return { ...state, phase: 'revealing', skipToFinal: ev.skipToFinal };
    case 'RESET':
      if (isBusyPhase(state.phase) || state.phase === 'resume') return state;
      return initialStageState;
    case 'CLEAR_ERROR':
      return state.error ? { ...state, error: null } : state;
  }
}
