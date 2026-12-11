/**
 * ===========================================================================
 * CH-3a — COMBAT PLUMBING: one merged block, every stage
 * ===========================================================================
 * The combat side of the CH-1 read model (§2.4).  `utils/traitModifiers.ts`
 * owns the block SHAPE, the merge rules and the save resolvers; this module
 * owns what a duel does with the result:
 *
 *   • `buildPlayerModifiers` / `buildOpponentModifiers` — the ONE merged block
 *     each fighter reads for the whole duel (`mergeModifiers([...palmae,
 *     doctrina, origin])`).  A fighter with no palmae, no doctrina and no Origo
 *     passive resolves to the empty block, which is the identity.  PITCH A4 adds
 *     the third source on the PLAYER side only: `origin` carries the birth
 *     province's one small passive (`utils/originPassive.ts`), and the opponent
 *     builder never supplies one, so every opponent block is unchanged.
 *   • the weapon stage  — `staminaCostWithModifiers`, `blockReductionFor`,
 *     `blockPenetrationFor`, `effectiveBlockReduction`
 *   • the hit stage     — `hitAgilityFor`, `critChanceFor`
 *   • the damage stage  — `damageDealtMultiplier`, `damageTakenMultiplier`,
 *     `resolveTraitMult` (the dealt×taken pair `calculateAttackDamage`'s
 *     `traitMult` takes)
 *   • the evasion stage — `passiveEvadeChance`
 *   • Mirror Drill's per-type ledger — `recordHitType`
 *
 * NO formula constant moves here: every function either reads a block or hands
 * `combatCalculations.ts` an argument it already accepted.  Everything is pure
 * — no React, no storage, no randomness — so `DuelScene` (resolution) and
 * `TurnActionPanel` (HUD estimates) call the SAME helpers and their numbers can
 * never drift apart.
 *
 * Conditions the CH-1 block shape cannot express (health thresholds, attack
 * type, the boss flag, Mirror Drill's per-type ledger, Spearman's Ground's
 * distance bands) are evaluated HERE, at the call site, which is what the CH-1
 * records said a later slice would have to do.
 */
import type { ArmaturaId, MirrorDrillLedger, OpponentConfig, PlayerProfile } from '../types/game';
import { getArmatura } from '../data/armaturae';
import { PALMAE, type Palma } from '../data/palmae';
import {
  applyBlockReduction,
  mergeModifiers,
  resolveArmatura,
  resolvePalmae,
  type TraitModifierBlock,
} from './traitModifiers';
import { originPassiveBlock } from './originPassive';

/** A power attack's base critical chance — the frozen roll `DuelScene` makes. */
export const BASE_CRIT_CHANCE = 0.25;

/** The most any critical chance may reach, however many palmae stack. */
export const CRIT_CHANCE_CAP = 0.6;

/**
 * Block penetration by class — the magnitude CH-1 could record only in a
 * doctrina's `notes` (`thraex: 'blockPenetration 0.40 — not a
 * TraitModifierBlock field'`).  A penetrating attack keeps only
 * `(1 − penetration)` of the defender's block reduction.
 */
export const DOCTRINA_BLOCK_PENETRATION: Partial<Record<ArmaturaId, number>> = {
  thraex: 0.4,
};

/** One band of Spearman's Ground: strikes at or beyond `minRatio` of reach. */
export interface SpearmansGroundBand {
  /** Lower bound of the band, as `distance / effectiveRange`. */
  readonly minRatio: number;
  /** Damage multiplier inside the band. */
  readonly mult: number;
}

/**
 * Spearman's Ground's distance table (`hoplomachus`), exactly as §2.2 states it:
 * "Strikes landed from the outer third of your weapon's reach deal +15% damage;
 * strikes landed from inside half your reach deal −10%."  There are two
 * modifiers and no middle tier — the span between them is neutral (×1.00).
 *
 * `ratio` is `distance / effectiveRange`, so the outer third of reach is
 * `ratio >= 2/3`, inside half reach is `ratio < 0.5`, and `0.5 <= ratio < 2/3`
 * lies between them with no modifier.
 */
export const SPEARMANS_GROUND_BANDS: readonly SpearmansGroundBand[] = [
  { minRatio: 2 / 3, mult: 1.15 },
  { minRatio: 0.5, mult: 1 },
  { minRatio: 0, mult: 0.9 },
];

/** One fighter's modifiers for the whole duel. */
export interface FighterModifiers {
  /**
   * `mergeModifiers([...palmae, doctrina, origin])` — the identity when all three
   * are empty.  This is the block every generic stage reader (stat, weapon, hit,
   * evasion) consumes.
   */
  block: TraitModifierBlock;
  /** The class's own block, kept apart for the doctrina's conditional stages. */
  doctrina: TraitModifierBlock;
  /** The equipped palma rows, in equip order (conditions are read off these). */
  palmae: readonly Palma[];
  /**
   * PITCH A4 — the Origo passive, kept apart for the same reason `doctrina` is:
   * the damage stage multiplies its own per-row, condition-aware factors, and a
   * pre-merged `damageDealtMult` there would double-count a conditional palma.
   * The PLAYER's alone — `buildOpponentModifiers` never supplies one, so every
   * opponent block is exactly what it was before this slice.
   */
  origin?: TraitModifierBlock;
  /** The fighter's class, when it has one. */
  armaturaId?: ArmaturaId;
}

/** The empty block — every fighter with no palmae, no armatura and no origo. */
export const EMPTY_MODIFIERS: FighterModifiers = Object.freeze({
  block: {},
  doctrina: {},
  palmae: [],
  origin: {},
});

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Assemble one fighter's block from already-resolved rows.
 *
 * `origin` is the PLAYER-only Origo passive (Pitch A4); the opponent path passes
 * nothing, so its merged block is byte-identical to the pre-A4 one.
 */
function assembleModifiers(
  palmae: readonly Palma[],
  doctrina: TraitModifierBlock | undefined,
  armaturaId: ArmaturaId | undefined,
  origin?: TraitModifierBlock,
): FighterModifiers {
  const doctrinaBlock = doctrina ?? {};
  const originBlock = origin ?? {};
  return {
    block: mergeModifiers([...palmae.map((palma) => palma.effect), doctrinaBlock, originBlock]),
    doctrina: doctrinaBlock,
    palmae,
    origin: originBlock,
    ...(armaturaId ? { armaturaId } : {}),
  };
}

/**
 * The PLAYER's merged block: the class's doctrina, the equipped palmae, and —
 * since Pitch A4 — the birth province's one small passive.
 *
 * Reads the same resolvers the save does (`resolveArmatura`, `resolvePalmae`,
 * `originPassiveBlock`), so a legacy save with none of those fields resolves to a
 * Murmillo with no palmae and NO Origo passive, which is the identity; an unknown
 * or boss-only palma id and an unknown province are dropped exactly as the hub
 * drops them.
 */
export function buildPlayerModifiers(
  profile: PlayerProfile | null | undefined,
): FighterModifiers {
  const armaturaId = resolveArmatura(profile);
  const doctrina = getArmatura(armaturaId)?.doctrina.modifiers;
  const equipped = resolvePalmae(profile).equipped ?? [];
  const palmae = equipped
    .map((id) => PALMAE.find((palma) => palma.id === id))
    .filter((palma): palma is Palma => palma !== undefined);

  return assembleModifiers(palmae, doctrina, armaturaId, originPassiveBlock(profile));
}

/**
 * The OPPONENT's merged block.
 *
 * An opponent carries no save, so its class and its palms come from its own
 * config (`OpponentConfig.armatura` / `.palmae`, CH-4).  Both fields are
 * optional: an opponent without them — or a palma id the list does not know —
 * resolves to the empty block, which is the identity, so every pre-CH-4 config
 * keeps behaving exactly as it did.  The read stays deliberately tolerant (a
 * bare id list or the player save's `{ equipped: [...] }` shape, unknown ids
 * dropped, capped at three); the opponent's own `palmae` IS that bare id list,
 * so no second resolver was needed.
 */
export function buildOpponentModifiers(
  opponent: OpponentConfig | null | undefined,
): FighterModifiers {
  const config = opponent as unknown as Record<string, unknown> | null | undefined;
  const candidate = isPlainObject(config) ? config.armatura : undefined;
  const armaturaId =
    typeof candidate === 'string' && getArmatura(candidate) ? (candidate as ArmaturaId) : undefined;

  const rawPalmae = isPlainObject(config) ? config.palmae : undefined;
  const list = isPlainObject(rawPalmae) ? rawPalmae.equipped : rawPalmae;
  const palmae: Palma[] = [];
  if (Array.isArray(list)) {
    for (const id of list) {
      if (typeof id !== 'string') continue;
      const palma = PALMAE.find((row) => row.id === id);
      if (!palma || palmae.includes(palma)) continue;
      palmae.push(palma);
      if (palmae.length === 3) break;
    }
  }

  const doctrina = armaturaId ? getArmatura(armaturaId)?.doctrina.modifiers : undefined;
  return assembleModifiers(palmae, doctrina, armaturaId);
}

// ── WEAPON STAGE ─────────────────────────────────────────────────────────────

/**
 * The stamina an attack costs after class/palma and body-mass modifiers.
 *
 * Class/palma discounts remain POWER-only. Body mass applies to both attack
 * types: lighter builds spend up to 5% less; heavier builds spend up to 15% more.
 * Rounded to whole stamina points, matching the duel's integer stamina model.
 */
export function staminaCostWithModifiers(
  baseCost: number,
  isQuick: boolean,
  mods: FighterModifiers,
  weightCostMultiplier = 1,
): number {
  const traitMultiplier = !isQuick && isFiniteNumber(mods.block.staminaCostMult)
    ? mods.block.staminaCostMult
    : 1;
  const safeWeightMultiplier = isFiniteNumber(weightCostMultiplier)
    ? Math.max(0.85, Math.min(1.15, weightCostMultiplier))
    : 1;
  return Math.max(0, Math.round(baseCost * traitMultiplier * safeWeightMultiplier));
}

/** A weapon's own block reduction plus the block's add, clamped to 0.90. */
export function blockReductionFor(
  weaponBlockReduction: number,
  mods: FighterModifiers,
): number {
  return applyBlockReduction(weaponBlockReduction, mods.block.blockReductionAdd ?? 0);
}

/** The fraction of a block this attacker's class ignores (thraex 0.40). */
export function blockPenetrationFor(mods: FighterModifiers): number {
  const value = mods.armaturaId ? DOCTRINA_BLOCK_PENETRATION[mods.armaturaId] : undefined;
  return isFiniteNumber(value) ? Math.max(0, Math.min(1, value)) : 0;
}

/**
 * The block reduction a blow actually meets: the defender's weapon plus its
 * `blockReductionAdd` (capped at 0.90), less the attacker's penetration when the
 * defender is blocking.  A defender who is not blocking keeps its own total,
 * which the damage formula ignores anyway.
 */
export function effectiveBlockReduction(
  weaponBlockReduction: number,
  defenderMods: FighterModifiers,
  attackerMods: FighterModifiers,
  isBlocked: boolean,
): number {
  const total = blockReductionFor(weaponBlockReduction, defenderMods);
  if (!isBlocked) return total;
  return total * (1 - blockPenetrationFor(attackerMods));
}

// ── HIT STAGE ────────────────────────────────────────────────────────────────

/** A fighter's agility as the hit-chance maths reads it (`hitAgiAdd`). */
export function hitAgilityFor(agility: number, mods: FighterModifiers): number {
  const add = mods.block.hitAgiAdd;
  return isFiniteNumber(add) ? agility + add : agility;
}

/** A power attack's critical chance: 0.25 + `critChanceAdd`, clamped ≤ 0.60. */
export function critChanceFor(mods: FighterModifiers): number {
  const add = mods.block.critChanceAdd;
  const total = BASE_CRIT_CHANCE + (isFiniteNumber(add) ? add : 0);
  return Math.max(0, Math.min(CRIT_CHANCE_CAP, total));
}

// ── EVASION STAGE ────────────────────────────────────────────────────────────

/**
 * A fighter's passive evade chance (`passiveEvadeAdd`), which applies only while
 * the fighter is NOT in a dodge stance — it mirrors the counter_dodge boss
 * passive and does not stack with the dodge stance's own 75 %.
 */
export function passiveEvadeChance(mods: FighterModifiers, isInDodgeStance: boolean): number {
  if (isInDodgeStance) return 0;
  const add = mods.block.passiveEvadeAdd;
  return isFiniteNumber(add) ? Math.max(0, Math.min(1, add)) : 0;
}

// ── DAMAGE STAGE ─────────────────────────────────────────────────────────────

/** Everything a damage resolution knows that a modifier block cannot hold. */
export interface DamageContext {
  isQuick: boolean;
  distance: number;
  effectiveRange: number;
  attackerHealth: number;
  attackerHealthMax: number;
  defenderHealth: number;
  defenderHealthMax: number;
  defenderIsBoss: boolean;
  /** Attack types the DEFENDER has already been hit by (Mirror Drill). */
  defenderTypesHit?: MirrorDrillLedger;
  /**
   * CH-4 — this resolution is the counterattack Valéria's `counter_dodge`
   * passive queued (`pendingCounterRef`). It is the only state Viper's Patience
   * reads; absent means "not a counter", which is every other strike.
   */
  isCounterAttack?: boolean;
}

/**
 * Per-palma conditions on `damageDealtMult`.  A row with no entry applies
 * unconditionally; a row listed here applies only when its predicate holds.
 */
const PALMA_DEALT_CONDITIONS: Record<string, (ctx: DamageContext) => boolean> = {
  // "Deal 10% more damage to opponents below 25% health."
  executioner: (ctx) => ctx.defenderHealth > 0 && ctx.defenderHealth < ctx.defenderHealthMax * 0.25,
  // "Deal 8% more damage while you are below 40% health."
  blood_price: (ctx) => ctx.attackerHealth > 0 && ctx.attackerHealth < ctx.attackerHealthMax * 0.4,
  // "Deal 12% more damage to bosses."
  colossus_bane: (ctx) => ctx.defenderIsBoss === true,
  // "Power attacks … deal 5% less damage." (the CH-1 descriptor's own note)
  heavy_hand: (ctx) => !ctx.isQuick,
  // "Only the attack following a triggered counter" (CH-4): the flag is set
  // for the one resolution `DuelScene` resolves from `pendingCounterRef`.
  vipers_patience: (ctx) => ctx.isCounterAttack === true,
};

/** Per-palma conditions on `damageTakenMult`. */
const PALMA_TAKEN_CONDITIONS: Record<string, (ctx: DamageContext) => boolean> = {
  // "Take 8% less damage from quick attacks."
  colossus_hide: (ctx) => ctx.isQuick,
};

/** Spearman's Ground's multiplier for a strike made from `distance`. */
export function spearmansGroundMult(distance: number, effectiveRange: number): number {
  if (!isFiniteNumber(distance) || !isFiniteNumber(effectiveRange) || effectiveRange <= 0) {
    return 1;
  }
  const ratio = distance / effectiveRange;
  for (const band of SPEARMANS_GROUND_BANDS) {
    if (ratio >= band.minRatio) return band.mult;
  }
  return 1;
}

/** The attacker's whole damage-dealt multiplier for this blow. */
export function damageDealtMultiplier(
  attacker: FighterModifiers,
  ctx: DamageContext,
): number {
  let mult = 1;
  for (const palma of attacker.palmae) {
    const own = palma.effect.damageDealtMult;
    if (!isFiniteNumber(own)) continue;
    const condition = PALMA_DEALT_CONDITIONS[palma.id];
    if (!condition || condition(ctx)) mult *= own;
  }
  if (isFiniteNumber(attacker.doctrina.damageDealtMult)) mult *= attacker.doctrina.damageDealtMult;
  // PITCH A4 — the Origo passive's damage channel, when the province carries one
  // (Italia, ×1.05).  It is unconditional, so it is read here rather than through
  // the per-row condition table; `origin` is empty for every opponent.
  const originDealt = attacker.origin?.damageDealtMult;
  if (isFiniteNumber(originDealt)) mult *= originDealt;
  if (attacker.armaturaId === 'hoplomachus') {
    mult *= spearmansGroundMult(ctx.distance, ctx.effectiveRange);
  }
  return mult;
}

/**
 * The defender's whole damage-taken multiplier for this blow.
 *
 * Provocator's Mirror Drill is the one doctrina whose `damageTakenMult` is
 * conditional: "after the first hit of each attack type, you take 8% less damage
 * from that type".  The first hit of a type therefore resolves at 1 and every
 * later hit of that type at 0.92.
 */
export function damageTakenMultiplier(
  defender: FighterModifiers,
  ctx: DamageContext,
): number {
  let mult = 1;
  for (const palma of defender.palmae) {
    const own = palma.effect.damageTakenMult;
    if (!isFiniteNumber(own)) continue;
    const condition = PALMA_TAKEN_CONDITIONS[palma.id];
    if (!condition || condition(ctx)) mult *= own;
  }
  const doctrinaOwn = defender.doctrina.damageTakenMult;
  if (isFiniteNumber(doctrinaOwn)) {
    const seen = ctx.defenderTypesHit;
    const applies =
      defender.armaturaId === 'provocator'
        ? ctx.isQuick
          ? seen?.light === true
          : seen?.power === true
        : true;
    if (applies) mult *= doctrinaOwn;
  }
  // PITCH A4 — the Origo passive's damage-taken channel (Thracia, ×0.95).
  const originTaken = defender.origin?.damageTakenMult;
  if (isFiniteNumber(originTaken)) mult *= originTaken;
  return mult;
}

/**
 * The `traitMult` a blow carries into `calculateAttackDamage`: everything the
 * attacker deals more, TIMES everything the defender takes. Both channels are
 * plain multipliers on damage (Colossus Hide / Mirror Drill carry
 * `damageTakenMult: 0.92` for "take 8% less", Thracia 0.95), so they compose
 * by multiplication — dividing by the taken channel inverted every
 * damage-reduction trait into a damage increase (0.92 became +8.7% taken).
 * This matches the Fate channel, which multiplies its 0.98 taken factor
 * post-formula for exactly that reason.
 */
export function resolveTraitMult(
  attacker: FighterModifiers,
  defender: FighterModifiers,
  ctx: DamageContext,
): number {
  const dealt = damageDealtMultiplier(attacker, ctx);
  const taken = damageTakenMultiplier(defender, ctx);
  if (!isFiniteNumber(dealt) || !isFiniteNumber(taken) || dealt < 0 || taken < 0) return 1;
  return dealt * taken;
}

/**
 * Record that a hit of the given type landed on the defender.  Returns a new
 * ledger (never mutates), which is what `FighterState.mirrorDrillTypes` holds.
 */
export function recordHitType(
  ledger: MirrorDrillLedger | undefined,
  isQuick: boolean,
): MirrorDrillLedger {
  if (isQuick) return { ...(ledger ?? {}), light: true };
  return { ...(ledger ?? {}), power: true };
}
