import type { Prize } from '../types';

export type Lang = 'th' | 'en';

function num(n: number, lang: Lang): string {
  return n.toLocaleString(lang === 'th' ? 'th-TH' : 'en-US', { maximumFractionDigits: 3 });
}

const GOLD_UNIT_TH = { salung: 'สลึง', baht: 'บาท', gram: 'กรัม' } as const;
const GOLD_UNIT_EN = { salung: 'salung', baht: 'baht-weight', gram: 'g' } as const;

/** Gold amount without the "Gold" prefix, e.g. "ครึ่งสลึง" / "½ salung". */
export function goldAmountLabel(qty: number, unit: NonNullable<Prize['goldUnit']>, lang: Lang): string {
  if (lang === 'th') {
    if (qty === 0.5 && unit !== 'gram') return `ครึ่ง${GOLD_UNIT_TH[unit]}`;
    return `${num(qty, lang)} ${GOLD_UNIT_TH[unit]}`;
  }
  const q = qty === 0.5 ? '½' : num(qty, lang);
  return `${q} ${GOLD_UNIT_EN[unit]}`;
}

/** Human label for a prize, e.g. "เงินสด 1,000 บาท" / "Cash ฿1,000". */
export function prizeLabel(prize: Prize, lang: Lang): string {
  switch (prize.type) {
    case 'cash': {
      const amt = num(prize.cashAmount ?? 0, lang);
      return lang === 'th' ? `เงินสด ${amt} บาท` : `Cash ฿${amt}`;
    }
    case 'gold': {
      const amount = goldAmountLabel(prize.goldQty ?? 0, prize.goldUnit ?? 'salung', lang);
      if (lang === 'th') return prize.goldQty === 0.5 && prize.goldUnit !== 'gram' ? `ทองคำ${amount}` : `ทองคำ ${amount}`;
      return `Gold ${amount}`;
    }
    case 'item':
      return lang === 'en' && prize.itemNameEn?.trim() ? prize.itemNameEn.trim() : (prize.itemName ?? '').trim();
  }
}

/** Short value-only text for big displays: "1,000" / "1 สลึง" / item name. */
export function prizeValueText(prize: Prize, lang: Lang): string {
  if (prize.type === 'cash') return num(prize.cashAmount ?? 0, lang);
  if (prize.type === 'gold') return goldAmountLabel(prize.goldQty ?? 0, prize.goldUnit ?? 'salung', lang);
  return prizeLabel(prize, lang);
}

export interface PrizeTotals {
  cash: number;
  /** Baht-weight and salung combined, in salung (1 baht = 4 salung). */
  goldSalung: number;
  goldGram: number;
  items: number;
}

export function emptyTotals(): PrizeTotals {
  return { cash: 0, goldSalung: 0, goldGram: 0, items: 0 };
}

export function sumPrizes(prizes: Iterable<Prize>): PrizeTotals {
  const t = emptyTotals();
  for (const p of prizes) {
    if (p.type === 'cash') t.cash += p.cashAmount ?? 0;
    else if (p.type === 'gold') {
      const q = p.goldQty ?? 0;
      if (p.goldUnit === 'gram') t.goldGram += q;
      else if (p.goldUnit === 'baht') t.goldSalung += q * 4;
      else t.goldSalung += q;
    } else t.items += 1;
  }
  // Avoid float noise such as 0.30000000000000004
  t.goldSalung = Math.round(t.goldSalung * 1000) / 1000;
  t.goldGram = Math.round(t.goldGram * 1000) / 1000;
  return t;
}

/** "2 บาท 1 สลึง" / "2 baht-weight 1 salung" from a salung total. */
export function goldSalungLabel(salung: number, lang: Lang): string {
  const baht = Math.floor(salung / 4);
  const rest = Math.round((salung - baht * 4) * 1000) / 1000;
  const parts: string[] = [];
  if (baht > 0) parts.push(lang === 'th' ? `${num(baht, lang)} บาท` : `${num(baht, lang)} baht-weight`);
  if (rest > 0 || parts.length === 0) parts.push(goldAmountLabel(rest, 'salung', lang));
  return parts.join(' ');
}
