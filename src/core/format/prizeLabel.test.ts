import { describe, expect, it } from 'vitest';
import { goldSalungLabel, prizeLabel, sumPrizes } from './prizeLabel';

describe('prizeLabel', () => {
  it('formats cash', () => {
    expect(prizeLabel({ type: 'cash', cashAmount: 1000 }, 'th')).toBe('เงินสด 1,000 บาท');
    expect(prizeLabel({ type: 'cash', cashAmount: 1000 }, 'en')).toBe('Cash ฿1,000');
  });
  it('formats gold', () => {
    expect(prizeLabel({ type: 'gold', goldQty: 0.5, goldUnit: 'salung' }, 'th')).toBe('ทองคำครึ่งสลึง');
    expect(prizeLabel({ type: 'gold', goldQty: 1, goldUnit: 'salung' }, 'th')).toBe('ทองคำ 1 สลึง');
    expect(prizeLabel({ type: 'gold', goldQty: 1, goldUnit: 'baht' }, 'th')).toBe('ทองคำ 1 บาท');
    expect(prizeLabel({ type: 'gold', goldQty: 0.5, goldUnit: 'salung' }, 'en')).toBe('Gold ½ salung');
    expect(prizeLabel({ type: 'gold', goldQty: 1, goldUnit: 'salung' }, 'en')).toBe('Gold 1 salung');
    expect(prizeLabel({ type: 'gold', goldQty: 1, goldUnit: 'baht' }, 'en')).toBe('Gold 1 baht-weight');
    expect(prizeLabel({ type: 'gold', goldQty: 2.5, goldUnit: 'gram' }, 'th')).toBe('ทองคำ 2.5 กรัม');
  });
  it('formats items with optional English name', () => {
    expect(prizeLabel({ type: 'item', itemName: 'ทีวี' }, 'en')).toBe('ทีวี');
    expect(prizeLabel({ type: 'item', itemName: 'ทีวี', itemNameEn: 'TV' }, 'en')).toBe('TV');
    expect(prizeLabel({ type: 'item', itemName: 'ทีวี', itemNameEn: 'TV' }, 'th')).toBe('ทีวี');
  });
  it('sums totals with 1 baht = 4 salung and grams separate', () => {
    const t = sumPrizes([
      { type: 'cash', cashAmount: 1000 },
      { type: 'cash', cashAmount: 500 },
      { type: 'gold', goldQty: 1, goldUnit: 'baht' },
      { type: 'gold', goldQty: 0.5, goldUnit: 'salung' },
      { type: 'gold', goldQty: 3, goldUnit: 'gram' },
      { type: 'item', itemName: 'x' },
    ]);
    expect(t).toEqual({ cash: 1500, goldSalung: 4.5, goldGram: 3, items: 1 });
    expect(goldSalungLabel(4.5, 'th')).toBe('1 บาท ครึ่งสลึง');
    expect(goldSalungLabel(8, 'en')).toBe('2 baht-weight');
    expect(goldSalungLabel(0, 'th')).toBe('0 สลึง');
  });
});
