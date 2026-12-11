/**
 * P3 consumption — the equipped chariot parts' live race effect.
 *
 * The axle/harness/chassis catalogue (`data/chariotParts.ts`) has sold
 * `raceEffect` payloads since P3 with nothing reading them. This module is
 * the single consumption point, and it consumes only the two keys with an
 * honest physical reading in the shipped stamina system
 * (`utils/raceStamina.ts`):
 *
 *   • `horseComfort` — a padded harness spares the team: each point cuts
 *     stamina drain by 1.5% (Padded 2 → ×0.97, Russata 4 → ×0.94).
 *   • `weight` — a lighter tub is less work to pull: each point moves drain
 *     by 1.5% in its own direction (Lightweight −2 → ×0.97).
 *
 * `durability`, `grip` and `stability` stay declared-only: the shipped race
 * has no player durability/incident-resistance stat for them to move, and
 * inventing one here would be a fake effect. The workshop card says so per
 * part (`describeChariotPartRaceEffect`), so a part whose payload is not
 * live never presents as performance.
 *
 * Reinforced wheels already live in `raceStamina.wheelsDrainFactor`
 * (×0.9 turn drain) and finishes are cosmetic (exactly 1.0); both are
 * described here so every card prints its true effect from one place.
 * Cosmetics never move a number — that is also the monetization rule:
 * anything sold for real money later (cosmetics / seasonal pass) must stay
 * on the cosmetic side of this line.
 */
import { ChariotPart, getChariotPart } from '../data/chariotParts';
import type { ChariotEquippedResolved } from '../types/game';

/** Stamina-drain change per `horseComfort` point, and per `weight` point. */
export const RACE_EFFECT_DRAIN_PER_POINT = 0.015;

/** Floor/ceiling so no future catalogue row can zero or explode the drain. */
const MIN_FACTOR = 0.85;
const MAX_FACTOR = 1.15;

function finite(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/**
 * One part's stamina-drain multiplier from its live keys. Stock parts,
 * finishes, wheels (handled in raceStamina) and unknown ids read exactly 1.
 */
export function chariotPartDrainFactor(part: ChariotPart | null | undefined): number {
  if (!part?.raceEffect) return 1;
  const comfort = finite(part.raceEffect.horseComfort);
  const weight = finite(part.raceEffect.weight);
  const factor = 1 - comfort * RACE_EFFECT_DRAIN_PER_POINT + weight * RACE_EFFECT_DRAIN_PER_POINT;
  return Math.min(MAX_FACTOR, Math.max(MIN_FACTOR, factor));
}

/**
 * The equipped loadout's combined drain multiplier (axle × harness ×
 * chassis; wheels/finish contribute exactly 1 here — wheels apply their
 * turn-only factor inside raceStamina). Malformed loadouts read 1.
 */
export function equippedChariotDrainFactor(
  equipped: Partial<ChariotEquippedResolved> | null | undefined,
): number {
  if (!equipped || typeof equipped !== 'object') return 1;
  let factor = 1;
  for (const slot of ['axle', 'harness', 'chassis'] as const) {
    const id = equipped[slot];
    if (typeof id === 'string') factor *= chariotPartDrainFactor(getChariotPart(id));
  }
  return Math.min(MAX_FACTOR, Math.max(MIN_FACTOR, factor));
}

const pct = (factor: number): string => {
  const points = Math.round(Math.abs(1 - factor) * 1000) / 10;
  return `${points % 1 === 0 ? points.toFixed(0) : points.toFixed(1)}%`;
};

/**
 * The exact race-effect line a workshop card prints for a part — the same
 * numbers the race consumes, or an honest "no live effect" for payloads
 * the shipped race cannot move yet.
 */
export function describeChariotPartRaceEffect(part: ChariotPart): string {
  if (part.partClass === 'cosmetic') return 'Cosmetic only — no race effect.';
  if (part.id === 'wheels_reinforced') return 'Race effect: −10% horse stamina drain in turns.';
  const factor = chariotPartDrainFactor(part);
  if (factor < 1) return `Race effect: −${pct(factor)} horse stamina drain.`;
  if (factor > 1) return `Race effect: +${pct(factor)} horse stamina drain.`;
  if (part.price === 0) return 'Stock part — no race effect.';
  return 'No live race effect yet — fitting is recorded, handling unchanged.';
}
