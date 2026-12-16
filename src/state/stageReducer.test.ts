import { describe, expect, it } from 'vitest';
import { initialStageState, stageReducer, type StageState } from './stageReducer';

const ready: StageState = { ...initialStageState, phase: 'ready', roundId: 'r1' };

describe('stageReducer', () => {
  it('goes ready → drawing → revealing → revealed', () => {
    let s = stageReducer(ready, { type: 'DRAW' });
    expect(s.phase).toBe('drawing');
    s = stageReducer(s, { type: 'DRAW_OK', drawId: 'd1' });
    expect(s).toMatchObject({ phase: 'revealing', drawId: 'd1' });
    s = stageReducer(s, { type: 'REVEALED' });
    expect(s.phase).toBe('revealed');
    expect(stageReducer(s, { type: 'NEXT' }).phase).toBe('ready');
    expect(stageReducer(s, { type: 'ROUND_DONE' }).phase).toBe('summary');
  });

  it('ignores duplicate DRAW during drawing/revealing', () => {
    const drawing = stageReducer(ready, { type: 'DRAW' });
    expect(stageReducer(drawing, { type: 'DRAW' })).toBe(drawing);
    const revealing = stageReducer(drawing, { type: 'DRAW_OK', drawId: 'd1' });
    expect(stageReducer(revealing, { type: 'DRAW' })).toBe(revealing);
  });

  it('returns to ready on failure', () => {
    const s = stageReducer(stageReducer(ready, { type: 'DRAW' }), { type: 'DRAW_FAIL', error: 'noEligible' });
    expect(s).toMatchObject({ phase: 'ready', error: 'noEligible' });
  });

  it('rejects invalid transitions without changing state', () => {
    expect(stageReducer(initialStageState, { type: 'DRAW' })).toBe(initialStageState);
    expect(stageReducer(ready, { type: 'DRAW_OK', drawId: 'x' })).toBe(ready);
    expect(stageReducer(ready, { type: 'REVEALED' })).toBe(ready);
    const revealing: StageState = { ...ready, phase: 'revealing', drawId: 'd' };
    expect(stageReducer(revealing, { type: 'RESET' })).toBe(revealing);
    expect(stageReducer(revealing, { type: 'PREPARE', roundId: 'r2' })).toBe(revealing);
    expect(stageReducer(revealing, { type: 'NEXT' })).toBe(revealing);
  });

  it('resume flow never draws', () => {
    let s = stageReducer(initialStageState, { type: 'RESUME_FOUND', roundId: 'r1', drawId: 'd1' });
    expect(s.phase).toBe('resume');
    expect(stageReducer(s, { type: 'DRAW' })).toBe(s);
    s = stageReducer(s, { type: 'RESUME_PLAY', skipToFinal: true });
    expect(s).toMatchObject({ phase: 'revealing', drawId: 'd1', skipToFinal: true });
  });
});
