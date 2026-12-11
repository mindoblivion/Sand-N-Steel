/**
 * ===========================================================================
 * AI-1 — The AI reads the fight state the ladder ignores (Phase 1 remainder).
 * The slice's pins, one section per brief requirement. The decision logic
 * lives in the pure helper (`aiSituational.ts`); the wiring pins (§X) read
 * the hook call out of `DuelScene`, so a disconnect between the helper and
 * the shipped code fails here rather than in a playtest.
 *
 *   §1  the fence       (non-standard draw / identity / out of range → null)
 *   §2  press           (player cannot afford a quick → power 0.60 / quick 0.40)
 *   §3  gamble          (opp at/below 25% HP → power 0.55 / quick 0.30 / block 0.15)
 *   §4  precedence      (both rules true → the press split, never the gamble)
 *   §5  the stamina guard (power falls back to an affordable quick, else null)
 *   §6  nothing else moves (ladder numbers, frozen chooser, no save surface)
 *   §X  the wiring, read out of the sources
 *
 * Run with: bun test src/utils/aiSituational.test.ts
 */
// @ts-ignore — bun:test is available at runtime via bun test
import { describe, test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';

import {
  GAMBLE_TABLE,
  PRESS_TABLE,
  WOUNDED_HP_RATIO,
  affordableAIAction,
  applyAISituationalRead,
  type AISituationalInput,
} from './aiSituational';

// ── helpers ──────────────────────────────────────────────────────────────────

const source = (path: string) => readFileSync(path, 'utf8');
/** Strip block and line comments so prose can neither satisfy nor defeat a pin. */
const code = (path: string) =>
  source(path)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^[ \t]*\/\/.*$/gm, '');

/** A standard-draw slot, in range, no identity behavior, both fighters
 * fresh: the player can afford a quick (100 stamina vs a 10 cost) and the
 * opponent is at full HP, so neither rule fires on the default input. */
const base = (overrides: Partial<AISituationalInput> = {}): AISituationalInput => ({
  fromStandardDraw: true,
  behaviorAction: null,
  inRange: true,
  playerStamina: 100,
  playerQuickCost: 10,
  oppHealth: 100,
  oppHealthMax: 100,
  stamina: 100,
  lightCost: 10,
  heavyCost: 22,
  rng: 0,
  ...overrides,
});

/** The player cannot afford a quick attack (9 stamina vs a 10 cost). */
const exhausted = (overrides: Partial<AISituationalInput> = {}): AISituationalInput =>
  base({ playerStamina: 9, ...overrides });

/** The opponent is at the wounded threshold (25 of 100 HP). */
const wounded = (overrides: Partial<AISituationalInput> = {}): AISituationalInput =>
  base({ oppHealth: 25, ...overrides });

// ── §1 — THE FENCE ───────────────────────────────────────────────────────────

describe('§1 — the fence: only the standard draw is refined', () => {
  test('the default slot fires neither rule', () => {
    expect(applyAISituationalRead(base())).toBeNull();
  });

  test('a non-standard branch is never refined, even with both rules true', () => {
    // Net cast, advance/taunt, player-blocking, low-AI-stamina and the
    // player-low-HP finish branch all reach the hook with the flag false.
    expect(
      applyAISituationalRead(exhausted({ fromStandardDraw: false, oppHealth: 10 })),
    ).toBeNull();
    expect(applyAISituationalRead(wounded({ fromStandardDraw: false }))).toBeNull();
  });

  test('identity wins: a behavior action is never overridden', () => {
    expect(
      applyAISituationalRead(exhausted({ behaviorAction: 'shield_block' })),
    ).toBeNull();
    expect(applyAISituationalRead(wounded({ behaviorAction: 'retreat' }))).toBeNull();
  });

  test('out of range the advance/taunt branch already decided', () => {
    expect(applyAISituationalRead(exhausted({ inRange: false }))).toBeNull();
    expect(applyAISituationalRead(wounded({ inRange: false }))).toBeNull();
  });
});

// ── §2 — PRESS THE EXHAUSTED PLAYER ──────────────────────────────────────────

describe('§2 — press: power 0.60 / quick 0.40, no defense', () => {
  test('the split is pinned at the cutoff', () => {
    expect(PRESS_TABLE.powerCutoff).toBe(0.6);
    expect(applyAISituationalRead(exhausted({ rng: 0.59 }))).toBe('power_attack');
    expect(applyAISituationalRead(exhausted({ rng: 0.6 }))).toBe('quick_attack');
    expect(applyAISituationalRead(exhausted({ rng: 0.61 }))).toBe('quick_attack');
    expect(applyAISituationalRead(exhausted({ rng: 0.99 }))).toBe('quick_attack');
  });

  test('a player who can afford a quick is not pressed', () => {
    // At the cost exactly the quick is affordable — no press.
    expect(applyAISituationalRead(base({ playerStamina: 10, rng: 0.1 }))).toBeNull();
    expect(applyAISituationalRead(base({ playerStamina: 50, rng: 0.1 }))).toBeNull();
  });

  test('the read keys on the player weapon cost, not a fixed number', () => {
    // 14 stamina is exhausted against a 15-cost quick, fresh against a 10.
    expect(
      applyAISituationalRead(base({ playerStamina: 14, playerQuickCost: 15, rng: 0.1 })),
    ).toBe('power_attack');
    expect(
      applyAISituationalRead(base({ playerStamina: 14, playerQuickCost: 10, rng: 0.1 })),
    ).toBeNull();
  });
});

// ── §3 — A WOUNDED FIGHTER GAMBLES ───────────────────────────────────────────

describe('§3 — gamble: power 0.55 / quick 0.30 / block 0.15', () => {
  test('the split is pinned at both cutoffs', () => {
    expect(GAMBLE_TABLE.powerCutoff).toBe(0.55);
    expect(GAMBLE_TABLE.quickCutoff).toBe(0.85);
    expect(applyAISituationalRead(wounded({ rng: 0.54 }))).toBe('power_attack');
    expect(applyAISituationalRead(wounded({ rng: 0.55 }))).toBe('quick_attack');
    expect(applyAISituationalRead(wounded({ rng: 0.7 }))).toBe('quick_attack');
    expect(applyAISituationalRead(wounded({ rng: 0.85 }))).toBe('shield_block');
    expect(applyAISituationalRead(wounded({ rng: 0.9 }))).toBe('shield_block');
  });

  test('the threshold is 25% of max HP, inclusive', () => {
    expect(WOUNDED_HP_RATIO).toBe(0.25);
    // Exactly at the threshold the gamble fires; one point above it does not.
    expect(applyAISituationalRead(base({ oppHealth: 25, rng: 0.1 }))).toBe('power_attack');
    expect(applyAISituationalRead(base({ oppHealth: 26, rng: 0.1 }))).toBeNull();
    // The ratio scales with the row's max, not a flat 25 HP.
    expect(
      applyAISituationalRead(base({ oppHealth: 50, oppHealthMax: 200, rng: 0.1 })),
    ).toBe('power_attack');
    expect(
      applyAISituationalRead(base({ oppHealth: 51, oppHealthMax: 200, rng: 0.1 })),
    ).toBeNull();
  });
});

// ── §4 — PRECEDENCE ──────────────────────────────────────────────────────────

describe('§4 — precedence: the press wins when both rules are true', () => {
  test('the press split answers, never the gamble split', () => {
    const both = (rng: number) => exhausted({ oppHealth: 10, rng });
    // r 0.58: press power (r < 0.60); the gamble would have answered quick.
    expect(applyAISituationalRead(both(0.58))).toBe('power_attack');
    // r 0.90: press quick; the gamble would have answered block.
    expect(applyAISituationalRead(both(0.9))).toBe('quick_attack');
  });
});

// ── §5 — THE STAMINA GUARD ───────────────────────────────────────────────────

describe('§5 — the stamina guard: only an affordable action comes back', () => {
  test('a press power the fighter cannot afford falls back to the quick', () => {
    // Middle band: 15 stamina affords the quick (10) but not the power (22).
    expect(applyAISituationalRead(exhausted({ rng: 0.1, stamina: 15 }))).toBe(
      'quick_attack',
    );
    // At the heavy cost exactly the power is affordable.
    expect(applyAISituationalRead(exhausted({ rng: 0.1, stamina: 22 }))).toBe(
      'power_attack',
    );
  });

  test('below the light cost the ladder choice stands', () => {
    expect(applyAISituationalRead(exhausted({ rng: 0.1, stamina: 9 }))).toBeNull();
    expect(applyAISituationalRead(exhausted({ rng: 0.9, stamina: 9 }))).toBeNull();
  });

  test('the gamble obeys the same guard; its block is always affordable', () => {
    expect(applyAISituationalRead(wounded({ rng: 0.1, stamina: 15 }))).toBe(
      'quick_attack',
    );
    expect(applyAISituationalRead(wounded({ rng: 0.1, stamina: 9 }))).toBeNull();
    expect(applyAISituationalRead(wounded({ rng: 0.7, stamina: 9 }))).toBeNull();
    // A block costs nothing — even an empty fighter can raise the shield.
    expect(applyAISituationalRead(wounded({ rng: 0.9, stamina: 0 }))).toBe(
      'shield_block',
    );
  });
});

// ── §6 — NOTHING ELSE MOVES ──────────────────────────────────────────────────

describe('§6 — nothing else moves', () => {
  const duel = code('src/components/duel/DuelScene.tsx');

  test("the five ladder branches' numbers are untouched", () => {
    // Player blocking: power 0.45 / taunt 0.30 / block 0.25.
    expect(duel).toContain("r < 0.45 ? 'power_attack' : r < 0.75 ? 'taunt' : 'shield_block'");
    // Low AI stamina: block 0.60 / rest 0.40.
    expect(duel).toContain("opp.stamina < oppLightCost");
    expect(duel).toContain("Math.random() < 0.6 ? 'shield_block' : 'rest'");
    // Player low HP: quick 0.70 / power 0.30.
    expect(duel).toContain('player.health < 25');
    expect(duel).toContain("Math.random() < 0.7 ? 'quick_attack' : 'power_attack'");
  });

  test('the hook is pure: no save surface, no frozen chooser', () => {
    const hook = code('src/utils/aiSituational.ts');
    expect(hook).not.toContain('localStorage');
    expect(hook).not.toContain('PlayerProfile');
    expect(hook).not.toContain('combatCalculations');
    expect(hook).not.toContain('chooseAIStandardAction');
  });
});

// ── §X — THE WIRING ──────────────────────────────────────────────────────────

describe('§X — the hook is wired where the brief puts it', () => {
  const duel = code('src/components/duel/DuelScene.tsx');

  test('the hook is imported from the pure module', () => {
    expect(duel).toContain("from '../../utils/aiSituational'");
    expect(duel).toContain('applyAISituationalRead');
  });

  test('the hook is called exactly once, after the identity hook and before the telegraph overrides', () => {
    expect(duel.split('applyAISituationalRead({').length - 1).toBe(1);
    const hookAt = duel.indexOf('applyAISituationalRead({');
    // After the identity hook, so identity wins by construction…
    expect(hookAt).toBeGreaterThan(duel.indexOf('applyRegularBehavior({'));
    // …and before the boss telegraph override and the regular announce, so
    // a hook-chosen power is announced exactly like a ladder-chosen one.
    expect(hookAt).toBeLessThan(duel.indexOf('bossTelegraphChance('));
    expect(hookAt).toBeLessThan(duel.indexOf('shouldAnnounceRegularPower({'));
  });

  test('the standard-draw flag is set in the ladder and read by the hook', () => {
    expect(duel.split('fromStandardDraw = true').length - 1).toBe(1);
    // Set inside the ladder, before the hook reads it.
    expect(duel.indexOf('fromStandardDraw = true')).toBeLessThan(
      duel.indexOf('applyAISituationalRead({'),
    );
    expect(duel).toContain('fromStandardDraw,');
  });

  test('the inputs are wired from what is in scope', () => {
    expect(duel).toContain('behaviorAction,');
    expect(duel).toContain('inRange: dist <= effectiveRange');
    expect(duel).toContain('playerStamina: player.stamina');
    // The player's quick cost as resolution actually charges it (weight
    // included), not the weapon's raw row value.
    expect(duel).toContain('playerQuickCost: staminaCostWithModifiers(');
    expect(duel).toContain('oppHealth: opp.health');
    expect(duel).toContain('oppHealthMax: opp.stats.healthMax');
    expect(duel).toContain('stamina: opp.stamina');
    expect(duel).toContain('lightCost: oppLightCost');
    expect(duel).toContain('heavyCost: oppHeavyCost');
  });
});

// ── §7 the ladder's final affordability guard (COMBAT-AUDIT Dec 11) ─────────
describe('AI-1 §7 — affordableAIAction: no free heavies', () => {
  test('an affordable power and quick pass through untouched', () => {
    expect(affordableAIAction('power_attack', 22, 10, 22)).toBe('power_attack');
    expect(affordableAIAction('quick_attack', 10, 10, 22)).toBe('quick_attack');
  });

  test('a power below the heavy cost falls back to the affordable quick', () => {
    expect(affordableAIAction('power_attack', 21, 10, 22)).toBe('quick_attack');
    expect(affordableAIAction('power_attack', 10, 10, 22)).toBe('quick_attack');
  });

  test('below the light cost the fighter braces instead of swinging for free', () => {
    expect(affordableAIAction('power_attack', 0, 10, 22)).toBe('shield_block');
    expect(affordableAIAction('quick_attack', 9, 10, 22)).toBe('shield_block');
  });

  test('non-attack choices are never rewritten', () => {
    for (const action of ['shield_block', 'dodge', 'taunt', 'rest', 'advance', 'telegraph', 'cast_net'] as const) {
      expect(affordableAIAction(action, 0, 10, 22)).toBe(action);
    }
  });

  test('the guard is wired once, as the last word before dispatch', () => {
    const duel = code('src/components/duel/DuelScene.tsx');
    expect(duel.split('affordableAIAction(').length - 1).toBe(1);
    expect(duel.indexOf('affordableAIAction(')).toBeGreaterThan(
      duel.indexOf('shouldAnnounceRegularPower({'),
    );
    expect(duel).toContain("executeCombatTurn('opponent', chosenAction);");
  });
});
