import type { Prize, PrizeSlot } from '../types';

export const MAX_BATCH = 500;

export type PrizeErrorCode = 'cashInvalid' | 'goldQtyInvalid' | 'goldUnitInvalid' | 'itemNameEmpty' | 'typeInvalid';

export function validatePrize(prize: Prize | undefined): PrizeErrorCode[] {
  if (!prize) return ['typeInvalid'];
  switch (prize.type) {
    case 'cash':
      return Number.isInteger(prize.cashAmount) && (prize.cashAmount ?? 0) > 0 ? [] : ['cashInvalid'];
    case 'gold': {
      const errs: PrizeErrorCode[] = [];
      if (!(typeof prize.goldQty === 'number' && Number.isFinite(prize.goldQty) && prize.goldQty > 0)) errs.push('goldQtyInvalid');
      if (!prize.goldUnit || !['salung', 'baht', 'gram'].includes(prize.goldUnit)) errs.push('goldUnitInvalid');
      return errs;
    }
    case 'item':
      return prize.itemName && prize.itemName.trim() ? [] : ['itemNameEmpty'];
    default:
      return ['typeInvalid'];
  }
}

/** Keep only the fields relevant to the prize type and trim text. */
export function cleanPrize(p: Prize): Prize {
  const note = p.note?.trim() || undefined;
  if (p.type === 'cash') return { type: 'cash', cashAmount: p.cashAmount, ...(note ? { note } : {}) };
  if (p.type === 'gold') return { type: 'gold', goldQty: p.goldQty, goldUnit: p.goldUnit, ...(note ? { note } : {}) };
  const itemNameEn = p.itemNameEn?.trim() || undefined;
  return { type: 'item', itemName: p.itemName?.trim() ?? '', ...(itemNameEn ? { itemNameEn } : {}), ...(note ? { note } : {}) };
}

export function buildEqualSlots(n: number, prize: Prize): PrizeSlot[] {
  return Array.from({ length: n }, (_, i) => ({ rank: i + 1, prize: { ...prize } }));
}

export interface TierRule {
  from: number;
  to: number;
  prize: Prize;
}

/** Resize a slot table to n ranks, keeping existing prizes where possible. */
export function resizeSlots(slots: readonly PrizeSlot[], n: number, filler: Prize): PrizeSlot[] {
  return Array.from({ length: n }, (_, i) => slots[i] ? { rank: i + 1, prize: slots[i]!.prize } : { rank: i + 1, prize: { ...filler } });
}

/** Apply tier rules (later rules override earlier) onto ranks 1..n. Out-of-range ranks are ignored. */
export function applyTiers(slots: readonly PrizeSlot[], tiers: readonly TierRule[]): PrizeSlot[] {
  const out = slots.map((s) => ({ ...s }));
  for (const t of tiers) {
    const from = Math.max(1, Math.min(t.from, t.to));
    const to = Math.min(out.length, Math.max(t.from, t.to));
    for (let r = from; r <= to; r++) out[r - 1] = { rank: r, prize: { ...t.prize } };
  }
  return out;
}

/** 'desc' = announce small → big (N → 1), the default. 'asc' = 1 → N. */
export function buildRevealSequence(n: number, order: 'asc' | 'desc'): number[] {
  const asc = Array.from({ length: n }, (_, i) => i + 1);
  return order === 'asc' ? asc : asc.reverse();
}

export type PlanErrorCode = 'countRange' | 'notEnoughEligible' | 'slotInvalid' | 'rankGap';

export interface PlanValidation {
  ok: boolean;
  errors: { code: PlanErrorCode; rank?: number; prizeErrors?: PrizeErrorCode[] }[];
}

export function validatePlan(slots: readonly PrizeSlot[], eligibleCount: number): PlanValidation {
  const errors: PlanValidation['errors'] = [];
  if (slots.length < 1 || slots.length > MAX_BATCH) errors.push({ code: 'countRange' });
  slots.forEach((s, i) => {
    if (s.rank !== i + 1) errors.push({ code: 'rankGap', rank: i + 1 });
    const pe = validatePrize(s.prize);
    if (pe.length) errors.push({ code: 'slotInvalid', rank: s.rank, prizeErrors: pe });
  });
  if (slots.length > eligibleCount) errors.push({ code: 'notEnoughEligible' });
  return { ok: errors.length === 0, errors };
}
