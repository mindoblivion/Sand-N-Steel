/**
 * Swarm 2026-12-11 — campaign / shop / progression gaps.
 *  • Campaign: League top-half (Ch5) and League final (Ch6) are evidence
 *    gates on `racing.leagueBestFinish`, no longer pending.
 *  • Shop: purchaseItem charges/adds the catalogue row, not caller fields.
 *  • Progression P3: harness/chassis raceEffect moves stamina drain by the
 *    exact printed percentage; cosmetics and declared-only payloads don't.
 */
// @ts-ignore — bun:test is available at runtime via bun test
import { describe, test, expect } from 'bun:test';
import { resolveChapterGates, storyGateLine } from './storyState';
import { purchaseItem, getItemPurchaseEligibility } from './itemPurchase';
import { getItemById } from '../data/itemsDB';
import { getChariotPart } from '../data/chariotParts';
import {
  chariotPartDrainFactor,
  describeChariotPartRaceEffect,
  equippedChariotDrainFactor,
} from './chariotRaceEffect';
import { createRaceStamina, stepRaceStamina } from './raceStamina';
import type { PlayerProfile } from '../types/game';

const profile = (over: Record<string, unknown> = {}): PlayerProfile =>
  ({ gold: 5000, fame: 0, fightsWon: 0, currentTier: 1, defeatedOpponentIds: [], inventory: [], ...over }) as unknown as PlayerProfile;

describe('campaign — League gates read League evidence', () => {
  const gate = (chapter: number, id: string, racing?: PlayerProfile['racing']) =>
    resolveChapterGates(profile({ racing }), chapter).find((g) => g.id === id)!;

  test('top-half: 1st/2nd met, 3rd/absent/malformed unmet, never pending', () => {
    expect(gate(5, 'league-top-half', { leagueBestFinish: 1 }).state).toBe('met');
    expect(gate(5, 'league-top-half', { leagueBestFinish: 2 }).state).toBe('met');
    expect(gate(5, 'league-top-half', { leagueBestFinish: 3 }).state).toBe('unmet');
    expect(gate(5, 'league-top-half', undefined).state).toBe('unmet');
    expect(gate(5, 'league-top-half', { leagueBestFinish: 'first' } as never).state).toBe('unmet');
    expect(gate(5, 'league-top-half', undefined).pendingKind).toBeUndefined();
    expect(storyGateLine(gate(5, 'league-top-half', undefined))).toContain('1st or 2nd');
  });

  test('league final: only a League win meets it; District wins do not', () => {
    expect(gate(6, 'league-final', { leagueBestFinish: 1 }).state).toBe('met');
    expect(gate(6, 'league-final', { leagueBestFinish: 2 }).state).toBe('unmet');
    expect(gate(6, 'league-final', { districtBestFinish: 1 }).state).toBe('unmet');
  });
});

describe('shop — catalogue price is the charged price', () => {
  test('a doctored copy cannot discount itself or alter the added row', () => {
    const real = getItemById('gladius_standard') ?? getItemById('sword_iron')!;
    const doctored = { ...real, price: 1 } as typeof real;
    const result = purchaseItem(profile({ gold: real.price }), doctored);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.profile.gold).toBe(0);
      expect(result.profile.inventory[0]).toBe(real);
    }
    // Eligibility also reads the catalogue price, not the copy's.
    expect(getItemPurchaseEligibility(profile({ gold: 1 }), doctored).ok).toBe(real.price <= 1);
  });
});

describe('progression P3 — raceEffect is live and truthfully printed', () => {
  test('factors: harness comfort and lightweight tub, exact percentages', () => {
    expect(chariotPartDrainFactor(getChariotPart('harness_padded'))).toBeCloseTo(0.97);
    expect(chariotPartDrainFactor(getChariotPart('harness_russata'))).toBeCloseTo(0.94);
    expect(chariotPartDrainFactor(getChariotPart('chassis_lightweight'))).toBeCloseTo(0.97);
    expect(describeChariotPartRaceEffect(getChariotPart('harness_russata')!)).toContain('−6%');
    expect(describeChariotPartRaceEffect(getChariotPart('wheels_reinforced')!)).toContain('−10%');
  });

  test('declared-only and cosmetic parts move nothing and say so', () => {
    for (const id of ['axle_ironbound', 'axle_bronzehub', 'chassis_reinforced']) {
      expect(chariotPartDrainFactor(getChariotPart(id))).toBe(1);
      expect(describeChariotPartRaceEffect(getChariotPart(id)!)).toContain('No live race effect yet');
    }
    expect(describeChariotPartRaceEffect(getChariotPart('finish_gilded')!)).toContain('Cosmetic only');
    expect(equippedChariotDrainFactor(undefined)).toBe(1);
    expect(equippedChariotDrainFactor({ harness: 'harness_russata', chassis: 'chassis_lightweight' }))
      .toBeCloseTo(0.94 * 0.97);
  });

  test('the factor actually reaches the stamina pool', () => {
    const drain = (mult: number) => {
      const s = createRaceStamina();
      for (let i = 0; i < 600; i++)
        stepRaceStamina(s, { speed: 13, paceCap: 13, dtMs: 1000 / 60, teamSize: 2, wheelsId: 'wheels_standard', finishId: 'finish_stock', zone: 'meta', lap: 0, drainMultiplier: mult });
      return 100 - s.pool;
    };
    expect(drain(0.94)).toBeCloseTo(drain(1) * 0.94, 6);
  });
});
