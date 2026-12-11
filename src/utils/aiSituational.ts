/**
 * ===========================================================================
 * AI-1 — The AI reads the fight state the ladder ignores (Phase 1 remainder).
 * Pure helpers only — no React, no storage — so `DuelScene` (the AI effect)
 * and the tests call the SAME function.
 *
 * The gap: the tactical ladder reads distance, whether the player is
 * blocking, its own stamina, and the player's HP (`player.health < 25` →
 * finish). It never reads its own HP or the player's stamina — a fighter at
 * 5 HP fights exactly like a fresh one, and a player who cannot afford a
 * single quick attack faces the same draw as a player at full stamina. Two
 * conditional reads fix that, in the shape REGULARS-1 proved (one pure hook,
 * one call site, deterministic tests). The rules are universal fight-state
 * reads, not per-opponent identity, so they apply to every opponent, bosses
 * included — the boss telegraph overrides running after the hook preserve
 * boss distinctness.
 *
 * ── THE MECHANISM ──────────────────────────────────────────────────────────
 * One call site: `DuelScene` calls `applyAISituationalRead` once, in the AI
 * effect, after `applyRegularBehavior` and BEFORE the telegraph overrides.
 * That ordering is the guarantee: a hook-chosen power is announced exactly
 * like a ladder-chosen power (`shouldAnnounceRegularPower`), so no read can
 * ever throw a silent heavy. The hook returns a `CombatActionType` or `null`
 * (null = keep the ladder's choice).
 *
 * The hook only refines the ladder's standard draw (`fromStandardDraw`):
 * every named tactical branch — net cast, advance/taunt, player-blocking,
 * low-AI-stamina, player-low-HP finish — stays byte-identical. Identity
 * wins: if `applyRegularBehavior` returned an action, the hook returns null,
 * so a regular's identity is never overridden by a universal read. It
 * returns null out of range (the advance/taunt branch already decided), and
 * it can never fire while a telegraph is pending or on a staggered recovery
 * turn — those resolution branches run before the ladder, so the ladder
 * never runs on those slots at all.
 *
 * The hook may only return an action the fighter can afford — power needs
 * `stamina >= heavyCost`, quick needs `stamina >= lightCost`. Unlike the
 * identity hook, a power the fighter cannot afford falls back to the quick
 * he can: the read is "press", and a tired press is still a press. Below
 * the light cost the ladder's low-stamina branch owns the band, so the
 * guard covers the middle band. A block costs nothing and is always
 * affordable. Behaviors apply in all bout modes: the mode steel delta still
 * composes the profile the ladder reads; the hook overrides the *choice*,
 * never the profile. `combatCalculations.ts` stays frozen — the hook never
 * re-implements the draw; it returns an action and the ladder's existing
 * execution path runs it. No save field, no new `FighterAction`, no clips,
 * no GLB, no `personality` use.
 * ===========================================================================
 */

import type { CombatActionType } from '../components/ui/TurnActionPanel';

export interface AISituationalInput {
  /** True only when the ladder reached its standard draw (branch 6). */
  fromStandardDraw: boolean;
  /** The identity hook's answer. Non-null means identity wins — null here. */
  behaviorAction: CombatActionType | null;
  /** False out of range — the advance/taunt branch already decided. */
  inRange: boolean;
  /** The player's current stamina. */
  playerStamina: number;
  /** Stamina cost of a quick attack with the player's weapon. */
  playerQuickCost: number;
  /** The opponent's current HP. */
  oppHealth: number;
  /** The opponent's max HP. */
  oppHealthMax: number;
  /** The opponent's current stamina. */
  stamina: number;
  /** Stamina cost of a quick attack with the slot's weapon. */
  lightCost: number;
  /** Stamina cost of a power attack with the slot's weapon. */
  heavyCost: number;
  /** Injectable draw, the `chooseAIStandardAction` pattern. Defaults to Math.random. */
  rng?: number | (() => number);
}

/** Press the exhausted player — power 0.60 / quick 0.40, no defense. */
export const PRESS_TABLE = { powerCutoff: 0.6 } as const;

/** A wounded fighter gambles — power 0.55 / quick 0.30 / block 0.15. */
export const GAMBLE_TABLE = { powerCutoff: 0.55, quickCutoff: 0.85 } as const;

/**
 * The wounded threshold: 25% of max HP, mirroring the ladder's own
 * `player.health < 25` finish branch — low HP means "finish", never
 * "turtle", on both sides of the fight.
 */
export const WOUNDED_HP_RATIO = 0.25;

function drawRng(rng: number | (() => number) | undefined): number {
  if (typeof rng === 'function') return rng();
  return rng ?? Math.random();
}

/**
 * The affordability guard: a power needs the heavy cost and falls back to
 * the quick the fighter can afford; a quick needs the light cost; below
 * that the ladder's choice stands. A block costs nothing.
 */
function affordable(
  action: CombatActionType,
  stamina: number,
  lightCost: number,
  heavyCost: number,
): CombatActionType | null {
  if (action === 'power_attack') {
    if (stamina >= heavyCost) return 'power_attack';
    return stamina >= lightCost ? 'quick_attack' : null;
  }
  if (action === 'quick_attack') {
    return stamina >= lightCost ? 'quick_attack' : null;
  }
  return action;
}

/**
 * The one situational-read hook. Returns the action the read chooses, or
 * `null` to keep the ladder's choice.
 */
export function applyAISituationalRead(input: AISituationalInput): CombatActionType | null {
  // Fence: only the standard draw is refined — every named tactical branch
  // stands byte-identical, identity wins, and out of range the advance/taunt
  // branch already decided.
  if (!input.fromStandardDraw) return null;
  if (input.behaviorAction !== null) return null;
  if (!input.inRange) return null;

  // Rule 1, checked first — press the exhausted player. When the player
  // cannot afford a quick attack the AI presses: power 0.60 / quick 0.40,
  // no defense. The ladder's own symmetry: the AI rests when it is tired
  // (the low-stamina branch); it presses when you are. The player's answers
  // are already in hand — block regenerates stamina, dodge costs 12 — and a
  // pressed power is announced, so the read is legible, not a trap.
  if (input.playerStamina < input.playerQuickCost) {
    const chosen: CombatActionType =
      drawRng(input.rng) < PRESS_TABLE.powerCutoff ? 'power_attack' : 'quick_attack';
    return affordable(chosen, input.stamina, input.lightCost, input.heavyCost);
  }

  // Rule 2 — a wounded fighter gambles. At or below 25% of max HP he fights
  // like he has nothing to lose: power 0.55 / quick 0.30 / block 0.15. The
  // endgame gets shorter and more dramatic instead of longer and more
  // cautious.
  if (input.oppHealth <= WOUNDED_HP_RATIO * input.oppHealthMax) {
    const r = drawRng(input.rng);
    const chosen: CombatActionType =
      r < GAMBLE_TABLE.powerCutoff
        ? 'power_attack'
        : r < GAMBLE_TABLE.quickCutoff
          ? 'quick_attack'
          : 'shield_block';
    return affordable(chosen, input.stamina, input.lightCost, input.heavyCost);
  }

  return null;
}

/**
 * COMBAT-AUDIT (Dec 11) — the ladder's final affordability guard.
 *
 * The identity and situational hooks above already refuse an action the
 * fighter cannot afford, but the ladder itself never did: the
 * player-blocking branch (45% power, checked BEFORE the low-stamina branch)
 * and the standard / low-player-HP draws could all hand back a power attack
 * at stamina below the heavy cost — even at 0 — and resolution floored the
 * charge at 0 while the blow landed at full power. The player is gated by
 * the panel at the same costs, so the AI was swinging heavies for free.
 * A regular's unaffordable power also skipped its announcement (the
 * announce gate requires `stamina >= heavyCost`), breaking the
 * never-a-silent-heavy rule.
 *
 * The guard mirrors the situational hook's precedent: a power the fighter
 * cannot afford falls back to the quick he can; below the light cost he
 * braces instead of swinging air he cannot pay for. Every other action
 * (block, dodge, taunt, rest, advance, net, telegraph — the telegraph is
 * only ever chosen when the heavy is affordable) passes through untouched.
 * Pure, so the downgrade is testable without the scene.
 */
export function affordableAIAction(
  chosen: CombatActionType,
  stamina: number,
  lightCost: number,
  heavyCost: number,
): CombatActionType {
  if (chosen === 'power_attack' && stamina < heavyCost) {
    return stamina >= lightCost ? 'quick_attack' : 'shield_block';
  }
  if (chosen === 'quick_attack' && stamina < lightCost) {
    return 'shield_block';
  }
  return chosen;
}
