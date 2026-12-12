// @ts-ignore — bun:test is available at runtime via bun test
import { describe, expect, test } from 'bun:test';
import { purchaseItem, describePurchaseRejection } from './itemPurchase';
import { favourCosmeticsFor, FAVOUR_COSMETICS } from './favourCosmetics';
import { getItemById } from '../data/itemsDB';

const base = (over: Record<string, unknown> = {}) => ({
  gold: 5000, fame: 0, inventory: [], equipped: { weapon: getItemById('gladius_standard') },
  ...over,
}) as never;

describe('ECON-W2 duplicate-buy guard', () => {
  test('equipped item cannot be re-bought', () => {
    const r = purchaseItem(base(), getItemById('gladius_standard') as never);
    expect(r).toEqual({ ok: false, reason: 'already-owned' });
  });
  test('inventory item cannot be re-bought; unowned still buys once', () => {
    const item = getItemById('spatha_legion') as never;
    expect(purchaseItem(base({ inventory: [item] }), item).ok).toBe(false);
    const bought = purchaseItem(base(), item);
    expect(bought.ok).toBe(true);
    if (bought.ok) {
      expect(bought.profile.gold).toBe(5000 - (item as { price: number }).price);
      expect(purchaseItem(bought.profile, item)).toEqual({ ok: false, reason: 'already-owned' });
    }
  });
  test('refusal copy is printed, not silent', () => {
    expect(describePurchaseRejection('already-owned')).toContain('Already yours');
  });
});

describe('ECON-W2 favour cosmetics', () => {
  test('thresholds are the printed 7/30/100 and unlock derived, never spent', () => {
    expect(FAVOUR_COSMETICS.map((c) => c.favourRequired)).toEqual([7, 30, 100]);
    const at = (favour: number) =>
      favourCosmeticsFor(base({ ludi: { favour } })).map((s) => s.unlocked);
    expect(at(0)).toEqual([false, false, false]);
    expect(at(7)).toEqual([true, false, false]);
    expect(at(100)).toEqual([true, true, true]);
  });
  test('legacy save with no ludi field resolves locked, no throw', () => {
    expect(favourCosmeticsFor(base()).every((s) => !s.unlocked)).toBe(true);
    expect(favourCosmeticsFor(null).length).toBe(3);
  });
});
