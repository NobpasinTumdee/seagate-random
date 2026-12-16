import { describe, expect, it } from 'vitest';
import { applyTiers, buildEqualSlots, buildRevealSequence, cleanPrize, resizeSlots, validatePlan, validatePrize } from './prizePlan';
import type { Prize } from '../types';

const gold1b: Prize = { type: 'gold', goldQty: 1, goldUnit: 'baht' };
const gold2s: Prize = { type: 'gold', goldQty: 2, goldUnit: 'salung' };
const cash: Prize = { type: 'cash', cashAmount: 1000 };

describe('prizePlan', () => {
  it('validates prizes', () => {
    expect(validatePrize(cash)).toEqual([]);
    expect(validatePrize({ type: 'cash', cashAmount: 10.5 })).toEqual(['cashInvalid']);
    expect(validatePrize({ type: 'cash', cashAmount: 0 })).toEqual(['cashInvalid']);
    expect(validatePrize({ type: 'gold', goldQty: 0, goldUnit: 'baht' })).toEqual(['goldQtyInvalid']);
    expect(validatePrize({ type: 'gold', goldQty: 0.5 })).toEqual(['goldUnitInvalid']);
    expect(validatePrize({ type: 'item', itemName: '  ' })).toEqual(['itemNameEmpty']);
    expect(validatePrize({ type: 'item', itemName: 'iPad' })).toEqual([]);
  });

  it('builds equal slots and reveal sequences', () => {
    expect(buildEqualSlots(3, cash).map((s) => s.rank)).toEqual([1, 2, 3]);
    expect(buildRevealSequence(4, 'desc')).toEqual([4, 3, 2, 1]);
    expect(buildRevealSequence(4, 'asc')).toEqual([1, 2, 3, 4]);
  });

  it('applies tier quick fill', () => {
    const base = buildEqualSlots(10, cash);
    const out = applyTiers(base, [
      { from: 1, to: 1, prize: gold1b },
      { from: 2, to: 3, prize: gold2s },
      { from: 4, to: 99, prize: cash },
    ]);
    expect(out[0]!.prize).toEqual(gold1b);
    expect(out[1]!.prize).toEqual(gold2s);
    expect(out[2]!.prize).toEqual(gold2s);
    expect(out[9]!.prize).toEqual(cash);
    expect(out).toHaveLength(10);
  });

  it('resizes keeping existing prizes', () => {
    const out = resizeSlots([{ rank: 1, prize: gold1b }], 3, cash);
    expect(out.map((s) => s.prize.type)).toEqual(['gold', 'cash', 'cash']);
  });

  it('validates plans including N > eligible', () => {
    expect(validatePlan(buildEqualSlots(3, cash), 3).ok).toBe(true);
    const v = validatePlan(buildEqualSlots(3, cash), 2);
    expect(v.ok).toBe(false);
    expect(v.errors.map((e) => e.code)).toContain('notEnoughEligible');
    const bad = validatePlan([{ rank: 1, prize: { type: 'item', itemName: '' } }], 10);
    expect(bad.errors[0]).toMatchObject({ code: 'slotInvalid', rank: 1 });
    expect(validatePlan([], 10).errors.map((e) => e.code)).toContain('countRange');
  });

  it('cleans prize fields by type', () => {
    expect(cleanPrize({ type: 'cash', cashAmount: 5, itemName: 'x', note: ' ' })).toEqual({ type: 'cash', cashAmount: 5 });
    expect(cleanPrize({ type: 'item', itemName: ' TV ', itemNameEn: '', note: 'by MD' })).toEqual({ type: 'item', itemName: 'TV', note: 'by MD' });
  });
});
