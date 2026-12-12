/**
 * HUB/SHOPS/KEEPERS audit (2026-12-11) — regression pins.
 * Run: bun test src/utils/hubShopsAudit.test.tsx
 */
// @ts-ignore — bun:test is available at runtime via bun test
import { describe, expect, test } from 'bun:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createNewProfile } from '../services/storage';
import { getItemById } from '../data/itemsDB';
import { getKeeper } from '../data/keepers';
import { ShopTab } from '../components/hub/ShopTab';
import { FacilitiesPanel } from '../components/hub/FacilitiesPanel';
import { ChariotTuningPanel } from '../components/hub/ChariotTuningPanel';
import { keeperVoiceKindForLine } from '../audio/keeperVoice';
import { lowestPurchasablePrice } from './keeperStateLines';
import { resolveStorefrontOffer } from './cityRotation';
import type { PlayerProfile } from '../types/game';

const textOf = (html: string) =>
  html.replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const rich = (over: Partial<PlayerProfile> = {}): PlayerProfile => ({
  ...createNewProfile('Audit Tester'),
  gold: 100000,
  ...over,
});

describe('shop spare copies (FORGECRAFT reachability)', () => {
  test('an owned weapon can be bought again as a spare, with its count shown', () => {
    const spatha = getItemById('spatha_legion')!;
    const profile = rich({ inventory: [spatha] });
    const html = renderToStaticMarkup(
      React.createElement(ShopTab, { profile, onBuyItem: () => {}, shopId: 'forge' }),
    );
    const text = textOf(html);
    expect(text).toContain('Owned ×1');
    expect(text).toContain(`Buy spare weapon (${spatha.price} Gold)`);
    // The spare button is not disabled.
    const at = html.indexOf('Buy spare weapon');
    expect(html.slice(Math.max(0, at - 600), at)).not.toContain('disabled=""');
  });

  test('merchant spent today: buttons say closed and are disabled', () => {
    const profile = rich({
      records: { merchantPurchaseDay: 1 } as PlayerProfile['records'],
    });
    const html = renderToStaticMarkup(
      React.createElement(ShopTab, { profile, onBuyItem: () => {}, shopId: 'merchant' }),
    );
    expect(textOf(html)).toContain('Closed for today');
    expect(html).toContain('disabled=""');
  });

  test('bazaar consumables are unavailable (not dead) when unwired', () => {
    const html = renderToStaticMarkup(
      React.createElement(ShopTab, { profile: rich(), onBuyItem: () => {}, shopId: 'bazaar' }),
    );
    expect(textOf(html)).toContain('Unavailable');
  });
});

describe('keeper voice matches the printed line', () => {
  test('state / night / first / repeat categories', () => {
    const sextus = getKeeper('sextus_ferratus')!;
    expect(keeperVoiceKindForLine(sextus, sextus.firstVisitLine)).toBe('first');
    expect(keeperVoiceKindForLine(sextus, sextus.stateLines!.broke!)).toBe('state');
    expect(keeperVoiceKindForLine(sextus, sextus.nightLine!)).toBeNull();
    expect(keeperVoiceKindForLine(sextus, sextus.repeatLines[0])).toBe('repeat');
    expect(keeperVoiceKindForLine(sextus, '')).toBeNull();
  });
});

describe('broke floor is today’s shelf', () => {
  test('merchant floor equals the rotating offer floor, not the catalogue floor', () => {
    const profile = rich({ gold: 0 });
    const offer = resolveStorefrontOffer(profile, 'merchant');
    const offerFloor = Math.min(...offer.map((id) => getItemById(id)!.price));
    expect(lowestPurchasablePrice('merchant', profile)).toBe(offerFloor);
    // Day-1 window holds nothing at the 140g catalogue floor.
    expect(offerFloor).toBeGreaterThan(140);
  });
});

describe('truthful shop copy', () => {
  test('facilities state what the next level unlocks', () => {
    const html = renderToStaticMarkup(
      React.createElement(FacilitiesPanel, { profile: rich(), onBuyFacility: () => {} }),
    );
    const text = textOf(html);
    expect(text).toContain('Unlocks Racing Bred');
    expect(text).toContain('22 gold per character level');
    expect(text).toContain('temper level 2');
  });

  test('chariot tuning discloses that levels do not yet affect racing', () => {
    const html = renderToStaticMarkup(
      React.createElement(ChariotTuningPanel, { profile: rich(), onUpdateProfile: () => {} }),
    );
    expect(html).toContain('data-tuning-inert');
    expect(textOf(html)).toContain('do not yet alter race handling');
  });
});
