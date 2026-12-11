/**
 * COMBAT-POLISH (2026-12-11) — telegraph / impact / hazard readability.
 *
 * §1 arena hazards: standard geometry is unreachable from any legal duel
 *    position (the design call, pinned — moving it must be deliberate);
 *    the resolution plan is nevertheless correct if enabled: knockback
 *    destination read, blocked ≠ shoved, no hazard on a killing blow,
 *    hazard damage can kill (no floor at 1), truthful logs.
 * §2 knockback readability: full displacement vs cornered/pinned.
 * §3 regular telegraph line names the guaranteed answers, not retreat.
 * §4 DuelScene wiring: hazard folds into fightEnded/HP/stats/twin read;
 *    no stale-snapshot absolute hazard write remains.
 *
 * Run: bun test src/utils/combatPolish.test.ts
 */
// @ts-ignore — bun:test is available at runtime via bun test
import { describe, test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import {
  getStandardArenaHazards,
  hazardReachabilityGapM,
  planHazardHit,
  triggerHazardEffect,
  type ArenaHazard,
} from './arenaHazards';
import { isCorneredKnockback, knockbackDisplacementM } from './combatStagger';
import { regularTelegraphLogLine } from './regularTelegraph';
import type { FighterState } from '../types/game';

const fighter = (over: Partial<FighterState> = {}): FighterState =>
  ({
    name: 'Test Fighter',
    title: 'the Tested',
    isPlayer: false,
    position: [0, 0, -3.5],
    health: 100,
    stamina: 80,
    ...over,
  }) as FighterState;

// A hazard a shove can reach: destination of a knockback from z=-3.5 away
// from an attacker at z=-2.3 is z=-4.7.
const grate: ArenaHazard = {
  id: 'test_grate',
  type: 'pit_trap',
  name: 'Test Grate',
  position: [0, 0, -4.7],
  radius: 0.5,
  damageMin: 10,
  damageMax: 10,
  description: 'test',
};
const brazier: ArenaHazard = {
  ...grate,
  id: 'test_brazier',
  type: 'fire_brazier',
  name: 'Test Brazier',
  position: [0, 0, -3.5],
  damageMin: 20,
  damageMax: 20,
};

describe('§1 arena hazards — geometry call pinned, resolution safe', () => {
  test('every standard hazard is unreachable from legal duel bounds', () => {
    for (const h of getStandardArenaHazards()) {
      expect(hazardReachabilityGapM(h)).toBeGreaterThan(0);
    }
    // Closest is a pit grate: 2.9 m centre distance, 0.9 m clear of its
    // 2.0 m trigger radius (audit figure).
    const gaps = getStandardArenaHazards().map(hazardReachabilityGapM);
    expect(Math.min(...gaps)).toBeGreaterThan(0.8);
    expect(Math.min(...gaps)).toBeLessThan(1.0);
  });

  test('shoved blow reads the knockback destination, not the pre-shove spot', () => {
    const plan = planHazardHit({
      isPowerAttack: true,
      isShoved: true,
      defender: fighter(),
      attackerZ: -2.3,
      rawDamage: 10,
      hazards: [grate],
      rng: () => 0,
    });
    expect(plan?.checkPosition[2]).toBeCloseTo(-4.7);
    expect(plan?.damage).toBe(8); // pit 10 × 0.8
    expect(plan?.staminaDrain).toBe(30);
    expect(plan?.logMessage).toContain('hurled onto');
  });

  test('blocked power is not a shove: current spot, no multiplier', () => {
    const plan = planHazardHit({
      isPowerAttack: true,
      isShoved: false,
      defender: fighter(),
      attackerZ: -2.3,
      rawDamage: 5,
      hazards: [brazier],
      rng: () => 0,
    });
    expect(plan?.checkPosition[2]).toBe(-3.5);
    expect(plan?.damage).toBe(20); // not 25 (×1.25 shove)
    expect(plan?.logMessage).toContain('stepped too close');
  });

  test('quick attacks and already-killing blows trigger no hazard', () => {
    const base = {
      isShoved: true,
      defender: fighter(),
      attackerZ: -2.3,
      hazards: [grate],
      rng: () => 0,
    };
    expect(planHazardHit({ ...base, isPowerAttack: false, rawDamage: 10 })).toBeNull();
    expect(planHazardHit({ ...base, isPowerAttack: true, rawDamage: 100 })).toBeNull();
    expect(planHazardHit({ ...base, isPowerAttack: true, rawDamage: 99 })).not.toBeNull();
  });

  test('hazard damage can kill — no floor at 1', () => {
    const res = triggerHazardEffect(fighter({ health: 5 }), brazier, true, () => 0);
    expect(res.damage).toBe(25);
    expect(res.updatedTarget.health).toBe(0);
  });

  test('spiked shove log names the stamina drain it applies', () => {
    const spikes: ArenaHazard = {
      ...brazier,
      type: 'spiked_barrier',
      name: 'Test Spikes',
    };
    const res = triggerHazardEffect(fighter(), spikes, true, () => 0);
    expect(res.staminaDrain).toBe(15);
    expect(res.logMessage).toContain('losing 15 stamina');
  });
});

describe('§2 knockback readability', () => {
  test('open sand: full 1.2 m, not cornered', () => {
    expect(knockbackDisplacementM(2.3, 3.5)).toBeCloseTo(1.2);
    expect(isCorneredKnockback(2.3, 3.5)).toBe(false);
    expect(isCorneredKnockback(-2.3, -3.5)).toBe(false);
  });
  test('at the wall or separation limit: pinned', () => {
    expect(knockbackDisplacementM(6.3, 7.5)).toBeCloseTo(0);
    expect(isCorneredKnockback(6.3, 7.5)).toBe(true);
    expect(isCorneredKnockback(-6.3, -7.5)).toBe(true);
    // Partial: 0.5 m of room left.
    expect(knockbackDisplacementM(5.8, 7.0)).toBeCloseTo(0.5);
    expect(isCorneredKnockback(5.8, 7.0)).toBe(true);
  });
});

describe('§3 regular telegraph line', () => {
  test('names block/dodge/sidestep, never retreat, never boss smash', () => {
    const line = regularTelegraphLogLine('Marcus the Rookie');
    expect(line).toContain('Marcus the Rookie winds up a heavy blow');
    expect(line).toContain('block, dodge, or sidestep');
    expect(line).not.toContain('retreat');
    expect(line).not.toContain('overhead smash');
  });
});

describe('§4 DuelScene wiring', () => {
  const duel = readFileSync(new URL('../components/duel/DuelScene.tsx', import.meta.url), 'utf8');
  test('hazard folds into fightEnded, HP, stats and the twin read', () => {
    expect(duel).toContain('fightEnded = defender.health - rawDamage - hazardDamage <= 0');
    expect(duel.match(/prev\.health - rawDamage - hazardDamage/g)).toHaveLength(2);
    expect(duel).toContain('statsRef.current.damageDealt += rawDamage + hazardDamage');
    expect(duel).toContain('statsRef.current.damageTaken += rawDamage + hazardDamage');
    expect(duel).toContain('defender.health - rawDamage - hazardDamage - bonusDamage');
  });
  test('no stale-snapshot hazard write remains', () => {
    expect(duel).not.toContain('triggerHazardEffect');
    expect(duel).not.toContain('findNearbyHazard');
    expect(duel).not.toContain('hazardRes.updatedTarget');
  });
  test('pinned stagger + regular telegraph lines are wired', () => {
    expect(duel).toContain('STAGGERED — PINNED!');
    expect(duel).toContain('regularTelegraphLogLine(attacker.name)');
    // Boss line untouched.
    expect(duel).toContain('winds up a devastating overhead smash!');
  });
});
