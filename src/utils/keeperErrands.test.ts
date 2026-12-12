/**
 * KEEPER-ERRANDS — familiarity + errand chains, pinned (keeper-lives.md §1–§2).
 *
 * Run with: `bun test src/utils/keeperErrands.test.ts`
 */
// @ts-ignore — bun:test is available at runtime via bun test
import { describe, test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  KEEPER_CHAINS,
  applyKeeperEvent,
  keeperChainFor,
  keeperRoleOf,
  keeperTierLine,
  resolveKeeperState,
} from './keeperErrands';
import { resolveLaudes } from './diceTrail';
import { KEEPERS } from '../data/keepers';
import type { PlayerProfile } from '../types/game';
import { DEFAULT_PLAYER_WEAPON } from '../data/itemsDB';

const SOURCE_DIR = fileURLToPath(new URL('../', import.meta.url));
const code = (path: string): string =>
  readFileSync(join(SOURCE_DIR, path), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

/** A minimal legacy profile: no records, no story, no temper — an old save. */
function legacyProfile(overrides: Partial<PlayerProfile> = {}): PlayerProfile {
  return {
    name: 'Testus',
    title: 'the Tested',
    rank: 'Rookie',
    appearance: {} as PlayerProfile['appearance'],
    level: 3,
    xp: 0,
    xpToNextLevel: 100,
    unspentStatPoints: 0,
    baseStats: { strength: 5, agility: 5, stamina: 5, defense: 5 },
    gold: 500,
    fame: 0,
    currentTier: 1,
    tierProgress: {},
    defeatedOpponentIds: [],
    bossKills: 0,
    newGamePlus: 0,
    trainingSessionsLeft: 2,
    equipped: { weapon: DEFAULT_PLAYER_WEAPON },
    inventory: [],
    fightsWon: 0,
    fightsLost: 0,
    peakCrowdHypeOverall: 0,
    ...overrides,
  };
}

describe('keeper familiarity — the model', () => {
  test('a legacy save resolves every keeper as a stranger, no migration', () => {
    const profile = legacyProfile();
    for (const keeper of KEEPERS) {
      const state = resolveKeeperState(profile, keeper.id)!;
      expect(state.tier).toBe('stranger');
      expect(state.score).toBe(0);
      expect(state.chainComplete).toBe(false);
    }
    expect(profile.records).toBeUndefined();
  });

  test('malformed records resolve as a stranger and never throw', () => {
    const profile = legacyProfile({
      records: { keepers: { medica: { v: 'many', steps: [1, null] } } } as never,
    });
    const state = resolveKeeperState(profile, 'antiochis_of_pergamon')!;
    expect(state.visits).toBe(0);
    expect(state.stepsDone).toEqual([]);
    expect(resolveKeeperState(null, 'medica')!.tier).toBe('stranger');
    expect(resolveKeeperState(profile, 'nobody')).toBeUndefined();
    expect(keeperRoleOf('sextus_ferratus')).toBe('smith');
    expect(keeperRoleOf('smith')).toBe('smith');
  });

  test('score = v + d + 3e; Known at 5; Trusted needs 15 AND an errand step', () => {
    let profile = legacyProfile();
    for (let i = 0; i < 5; i++) {
      profile = applyKeeperEvent(profile, { kind: 'deal', keeperId: 'salvia_coriaria' });
    }
    expect(resolveKeeperState(profile, 'armorer')!.tier).toBe('known');
    for (let i = 0; i < 15; i++) {
      profile = applyKeeperEvent(profile, { kind: 'deal', keeperId: 'salvia_coriaria' });
    }
    // 20 deals, no errand: still only Known — trust cannot be bought.
    expect(resolveKeeperState(profile, 'armorer')!.score).toBe(20);
    expect(resolveKeeperState(profile, 'armorer')!.tier).toBe('known');
  });

  test('visits throttle to once per exertion day and never decay', () => {
    let profile = legacyProfile();
    profile = applyKeeperEvent(profile, { kind: 'visit', keeperId: 'postumia' });
    const again = applyKeeperEvent(profile, { kind: 'visit', keeperId: 'postumia' });
    expect(again).toBe(profile);
    expect(resolveKeeperState(profile, 'priest')!.visits).toBe(1);
    const nextDay = { ...profile, time: { total: 24 } };
    const visited = applyKeeperEvent(nextDay, { kind: 'visit', keeperId: 'postumia' });
    expect(resolveKeeperState(visited, 'priest')!.visits).toBe(2);
  });

  test('events never touch gold and never mutate the caller', () => {
    const profile = legacyProfile();
    const next = applyKeeperEvent(profile, { kind: 'treatment' });
    expect(next.gold).toBe(profile.gold);
    expect(profile.records).toBeUndefined();
    expect(next).not.toBe(profile);
  });
});

describe('keeper errands — chains', () => {
  test('nine new chains plus the two shipped ones, 3 steps each', () => {
    expect(KEEPER_CHAINS.length).toBe(11);
    for (const chain of KEEPER_CHAINS) {
      expect(chain.steps.length).toBe(3);
      expect(chain.backstory.length).toBeGreaterThan(40);
      expect(chain.cosmeticName.length).toBeGreaterThan(3);
    }
    expect(keeperChainFor('aelia_prisca')!.title).toBe('Quiet Dice');
    expect(keeperChainFor('dionysios_of_athens')!.title).toBe('The Name in the Stone');
  });

  test('Medica chain: treat, 3 hurt duels, win hurt — 5 Laudes, cosmetic, no gold', () => {
    let profile = legacyProfile();
    profile = applyKeeperEvent(profile, { kind: 'treatment' });
    expect(resolveLaudes(profile)).toBe(1);
    for (let i = 0; i < 3; i++) {
      profile = applyKeeperEvent(profile, {
        kind: 'duel', won: i === 2, injuredBefore: true, weaponTemper: 0,
      });
    }
    const state = resolveKeeperState(profile, 'medica')!;
    expect(state.chainComplete).toBe(true);
    expect(state.cosmetic).toBe(true);
    expect(resolveLaudes(profile)).toBe(5);
    expect(profile.gold).toBe(500);
    // Repeating the deeds pays nothing twice.
    const repeat = applyKeeperEvent(profile, { kind: 'treatment' });
    expect(resolveLaudes(repeat)).toBe(5);
  });

  test('steps are sequential: a later deed does not skip the current step', () => {
    let profile = legacyProfile();
    profile = applyKeeperEvent(profile, { kind: 'consumableBuy', itemId: 'medicus_salve' });
    expect(resolveKeeperState(profile, 'bazaar')!.stepsDone).toEqual([]);
    profile = applyKeeperEvent(profile, { kind: 'consumableBuy', itemId: 'field_poultice' });
    profile = applyKeeperEvent(profile, { kind: 'consumableUse' });
    profile = applyKeeperEvent(profile, { kind: 'consumableBuy', itemId: 'medicus_salve' });
    expect(resolveKeeperState(profile, 'bazaar')!.chainComplete).toBe(true);
    expect(resolveLaudes(profile)).toBe(5);
  });

  test('Smith chain binds temper levels and the +3 win; retro-credit from save', () => {
    let profile = legacyProfile({ temper: { sword_x: 3 } });
    profile = applyKeeperEvent(profile, { kind: 'visit', keeperId: 'sextus_ferratus' });
    expect(resolveKeeperState(profile, 'smith')!.stepsDone).toEqual([
      'smith_temper1',
      'smith_temper3',
    ]);
    profile = applyKeeperEvent(profile, {
      kind: 'duel', won: true, injuredBefore: false, weaponTemper: 3,
    });
    expect(resolveKeeperState(profile, 'smith')!.chainComplete).toBe(true);
    expect(resolveLaudes(profile)).toBe(5);
  });

  test('Doctore, Stablemaster, Faber, Host, Priest, Factor chains complete', () => {
    let profile = legacyProfile();
    for (let i = 0; i < 5; i++) profile = applyKeeperEvent(profile, { kind: 'training' });
    profile = applyKeeperEvent(profile, { kind: 'palmaBuy' });
    profile = applyKeeperEvent(profile, {
      kind: 'duel', won: true, injuredBefore: false, weaponTemper: 0, doctoreTestPassed: true,
    });
    expect(resolveKeeperState(profile, 'doctore')!.chainComplete).toBe(true);

    profile = applyKeeperEvent(profile, { kind: 'race', won: true, teamSize: 2, fittedNonStock: false });
    profile = applyKeeperEvent(profile, { kind: 'chariotPartEquip', partId: 'wheels_reinforced', slot: 'wheels' });
    profile = applyKeeperEvent(profile, { kind: 'race', won: true, teamSize: 3, fittedNonStock: true });
    expect(resolveKeeperState(profile, 'stablemaster')!.chainComplete).toBe(true);
    // Faber: reinforced fitted + race won fitted; second slot finishes it.
    profile = applyKeeperEvent(profile, { kind: 'chariotPartEquip', partId: 'finish_charred', slot: 'finish' });
    expect(resolveKeeperState(profile, 'faber')!.chainComplete).toBe(true);

    profile = applyKeeperEvent(profile, {
      kind: 'duel', won: false, injuredBefore: false, weaponTemper: 0, lostToBoss: true,
    });
    profile = applyKeeperEvent(profile, { kind: 'rest', injured: true, dayName: 'Dies Mercatus' });
    profile = applyKeeperEvent(profile, { kind: 'rest', injured: false, dayName: 'Dies Quietus' });
    profile = applyKeeperEvent(profile, { kind: 'rest', injured: false, dayName: 'Dies Mercatus' });
    expect(resolveKeeperState(profile, 'host')!.chainComplete).toBe(true);

    profile = applyKeeperEvent(profile, { kind: 'alms', dayName: 'Dies Mercatus' });
    profile = applyKeeperEvent(profile, { kind: 'alms', dayName: 'Dies Fortunae' });
    profile = applyKeeperEvent(profile, {
      kind: 'duel', won: true, injuredBefore: false, weaponTemper: 0,
    });
    expect(resolveKeeperState(profile, 'priest')!.chainComplete).toBe(true);

    profile = applyKeeperEvent(profile, { kind: 'storefrontBuy', shopId: 'merchant' });
    profile = applyKeeperEvent(profile, { kind: 'sell', tempered: true });
    profile = applyKeeperEvent(profile, { kind: 'storefrontBuy', shopId: 'merchant' });
    expect(resolveKeeperState(profile, 'factor')!.chainComplete).toBe(true);
    // 6 chains × 5 Laudes, all one-time, gold untouched throughout.
    expect(resolveLaudes(profile)).toBe(30);
    expect(profile.gold).toBe(500);
  });

  test('shipped Tavern/Librarian chains mirror without re-paying Laudes', () => {
    const profile = legacyProfile({
      story: {
        diceTrail: { boardOpen: true, cup: true },
        librarianChain: { codexRead: true, closed: true },
      },
      records: { laudes: 10 },
    });
    const next = applyKeeperEvent(profile, { kind: 'visit', keeperId: 'aelia_prisca' });
    expect(resolveKeeperState(next, 'tavern')!.chainComplete).toBe(true);
    expect(resolveKeeperState(next, 'librarian')!.chainComplete).toBe(true);
    expect(resolveKeeperState(next, 'tavern')!.cosmetic).toBe(true);
    expect(resolveLaudes(next)).toBe(10);
  });

  test('Trusted greeting warms only at Trusted; strangers keep their own line', () => {
    let profile = legacyProfile();
    expect(keeperTierLine(profile, 'medica')).toBeUndefined();
    profile = applyKeeperEvent(profile, { kind: 'treatment' });
    for (let i = 0; i < 12; i++) {
      profile = applyKeeperEvent(profile, { kind: 'deal', keeperId: 'antiochis_of_pergamon' });
    }
    const state = resolveKeeperState(profile, 'medica')!;
    expect(state.score).toBeGreaterThanOrEqual(15);
    expect(state.tier).toBe('trusted');
    expect(keeperTierLine(profile, 'medica')).toContain('right gate');
  });
});

describe('keeper errands — wiring', () => {
  test('App feeds real events; no gambling vocabulary in the module', () => {
    const app = code('App.tsx');
    for (const kind of [
      "'visit'", "'treatment'", "'rest'", "'temper'", "'duel'", "'training'",
      "'palmaBuy'", "'consumableBuy'", "'consumableUse'", "'alms'", "'race'",
      "'chariotPartBuy'", "'chariotPartEquip'", "'storefrontBuy'", "'sell'", "'intelBuy'",
    ]) {
      expect(app).toContain(`kind: ${kind}`);
    }
    const mod = code('utils/keeperErrands.ts').toLowerCase();
    for (const banned of ['wager', 'odds', 'bet', 'luck']) {
      expect(mod).not.toMatch(new RegExp(`\\b${banned}\\b`));
    }
  });

  test('the card renders at storefront and city counters', () => {
    expect(code('components/hub/ShopTab.tsx')).toContain('KeeperErrandCard');
    expect(code('components/3d/city/CityHubScene.tsx')).toContain('KeeperErrandCard');
    expect(code('components/hub/BountyBoardPanel.tsx')).toContain('KeeperErrandCard');
  });
});
