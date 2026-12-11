import { FighterState } from '../types/game';
import { knockbackPositionZ } from './combatStagger';

export type HazardType = 'fire_brazier' | 'spiked_barrier' | 'pit_trap';

export interface ArenaHazard {
  id: string;
  type: HazardType;
  name: string;
  position: [number, number, number];
  radius: number;
  damageMin: number;
  damageMax: number;
  description: string;
}

/**
  Generates standard arena hazards located around the Colosseum floor.
  Positions are aligned with the 14-unit perimeter ring and gate sectors.
 */
export function getStandardArenaHazards(): ArenaHazard[] {
  return [
    {
      id: 'brazier_north',
      type: 'fire_brazier',
      name: 'North Fire Brazier',
      position: [0, 0, -13.5],
      radius: 2.2,
      damageMin: 14,
      damageMax: 24,
      description: 'Roaring braziers of burning pitch.',
    },
    {
      id: 'brazier_south',
      type: 'fire_brazier',
      name: 'South Fire Brazier',
      position: [0, 0, 13.5],
      radius: 2.2,
      damageMin: 14,
      damageMax: 24,
      description: 'Roaring braziers of burning pitch.',
    },
    {
      id: 'spikes_east',
      type: 'spiked_barrier',
      name: 'East Spiked Wall',
      position: [13.5, 0, 0],
      radius: 2.5,
      damageMin: 18,
      damageMax: 28,
      description: 'Iron spikes mounted along the travertine podium wall.',
    },
    {
      id: 'spikes_west',
      type: 'spiked_barrier',
      name: 'West Spiked Wall',
      position: [-13.5, 0, 0],
      radius: 2.5,
      damageMin: 18,
      damageMax: 28,
      description: 'Iron spikes mounted along the travertine podium wall.',
    },
    {
      id: 'pit_center_ne',
      type: 'pit_trap',
      name: 'North-East Arena Grate',
      position: [6.5, 0, -6.5],
      radius: 2.0,
      damageMin: 10,
      damageMax: 18,
      description: 'Sunken iron pit grate with loose sand.',
    },
    {
      id: 'pit_center_sw',
      type: 'pit_trap',
      name: 'South-West Arena Grate',
      position: [-6.5, 0, 6.5],
      radius: 2.0,
      damageMin: 10,
      damageMax: 18,
      description: 'Sunken iron pit grate with loose sand.',
    },
  ];
}

/** Distance calculation on XZ plane. */
export function hazardDistance(
  pos1: [number, number, number],
  pos2: [number, number, number]
): number {
  const dx = pos1[0] - pos2[0];
  const dz = pos1[2] - pos2[2];
  return Math.sqrt(dx * dx + dz * dz);
}

/** Check if a position is within the trigger radius of any active hazard. */
export function findNearbyHazard(
  position: [number, number, number],
  hazards: ArenaHazard[] = getStandardArenaHazards()
): ArenaHazard | null {
  for (const h of hazards) {
    if (hazardDistance(position, h.position) <= h.radius) {
      return h;
    }
  }
  return null;
}

export interface HazardTriggerResult {
  updatedTarget: FighterState;
  damage: number;
  staminaDrain: number;
  logMessage: string;
}

/** Apply damage and status effects when a fighter collides with or is shoved into a hazard. */
export function triggerHazardEffect(
  target: FighterState,
  hazard: ArenaHazard,
  isShoved = false,
  rng: () => number = Math.random
): HazardTriggerResult {
  const baseDamage =
    Math.floor(rng() * (hazard.damageMax - hazard.damageMin + 1)) + hazard.damageMin;
  const isPlayer = target.isPlayer;

  let damage = baseDamage;
  let staminaDrain = 0;
  let logMessage = '';

  if (hazard.type === 'fire_brazier') {
    damage = Math.round(baseDamage * (isShoved ? 1.25 : 1.0));
    const targetName = isPlayer ? target.name : target.title || target.name;
    logMessage = isShoved
      ? `${targetName} was hurled into the ${hazard.name}, taking ${damage} burning fire damage!`
      : `${targetName} stepped too close to the ${hazard.name}, scorching for ${damage} fire damage!`;
  } else if (hazard.type === 'spiked_barrier') {
    damage = Math.round(baseDamage * (isShoved ? 1.3 : 1.0));
    staminaDrain = 15;
    const targetName = isPlayer ? target.name : target.title || target.name;
    logMessage = isShoved
      ? `${targetName} was knocked against the ${hazard.name}, impaled for ${damage} piercing damage and losing ${staminaDrain} stamina!`
      : `${targetName} grazed the ${hazard.name}, taking ${damage} damage and losing ${staminaDrain} stamina!`;
  } else if (hazard.type === 'pit_trap') {
    staminaDrain = 30;
    damage = Math.round(baseDamage * 0.8);
    const targetName = isPlayer ? target.name : target.title || target.name;
    logMessage = isShoved
      ? `${targetName} was hurled onto the ${hazard.name}, losing ${staminaDrain} stamina and taking ${damage} trauma damage!`
      : `${targetName} stumbled over the ${hazard.name}, losing ${staminaDrain} stamina and taking ${damage} trauma damage!`;
  }

  // No floor at 1: a hazard can be the killing blow. The duel folds this
  // damage into the blow that caused it (fightEnded, stats, HP write), so
  // a hazard kill reads exactly like any other kill.
  const updatedHealth = Math.max(0, target.health - damage);
  const updatedStamina = Math.max(0, target.stamina - staminaDrain);

  return {
    updatedTarget: {
      ...target,
      health: updatedHealth,
      stamina: updatedStamina,
    },
    damage,
    staminaDrain,
    logMessage,
  };
}

/**
 * ── COMBAT-POLISH (2026-12-11) — safe enabling, geometry NOT moved ─────────
 * The audit found the standard hazards unreachable in a duel: fighters live
 * at |z| <= 7.5, player |x| <= 3.6 (sidestep), opponent x = 0, while the
 * hazards sit on the 13.5 m perimeter / (±6.5, ∓6.5) grates — closest legal
 * approach ~2.9 m, outside every radius. Moving them into the ring is a
 * balance + visual call (any lateral hazard is player-only, since the
 * opponent never leaves x = 0; a lane hazard occludes the south fighter),
 * so the geometry stays and the RESOLUTION is fixed instead, ready for a
 * one-line geometry change if Walter calls it:
 *  - the check reads the knockback DESTINATION on a staggering (shoved)
 *    blow, the defender's spot otherwise — not the pre-shove position;
 *  - a blocked power is not a shove (no multiplier, truthful log);
 *  - no hazard on a blow that already kills (knockback is suppressed on a
 *    kill too — a corpse is not hurled anywhere);
 *  - the caller folds `damage`/`staminaDrain` into the same HP/stamina
 *    write, fightEnded read and stats as the blow itself. The old site
 *    wrote absolute health/stamina from a stale snapshot (clobbering a
 *    same-blow block stamina gain), floored at 1 then subtracted the main
 *    blow (killing on a blow fightEnded read as non-lethal), and excluded
 *    hazard damage from stats.
 */

/** Legal fighter bounds in a duel — the reachability audit's fence. */
export const FIGHTER_BOUNDS = {
  /** Retreat / knockback clamp on Z, both fighters. */
  zMaxM: 7.5,
  /** Sidestep clamp on X (player in practice; opponent stays at x = 0). */
  xMaxM: 3.6,
} as const;

export interface HazardHitPlan {
  hazard: ArenaHazard;
  damage: number;
  staminaDrain: number;
  logMessage: string;
  /** Where the hazard was read — the knockback destination when shoved. */
  checkPosition: [number, number, number];
  isShoved: boolean;
}

export interface HazardHitInput {
  /** Only a landed power attack can shove a fighter into a hazard. */
  isPowerAttack: boolean;
  /** Unblocked power (shouldStaggerHit) — the blow actually displaces. */
  isShoved: boolean;
  defender: FighterState;
  attackerZ: number;
  /** The main blow's damage; a killing blow triggers no hazard. */
  rawDamage: number;
  hazards?: ArenaHazard[];
  rng?: () => number;
}

/**
 * Plan the hazard rider on a landed power attack, or null. Pure apart from
 * the injectable rng; mutates nothing — the duel applies the result inside
 * the blow's own writes.
 */
export function planHazardHit(input: HazardHitInput): HazardHitPlan | null {
  if (!input.isPowerAttack) return null;
  if (input.defender.health - input.rawDamage <= 0) return null;
  const checkPosition: [number, number, number] = input.isShoved
    ? [
        input.defender.position[0],
        input.defender.position[1],
        knockbackPositionZ(input.attackerZ, input.defender.position[2]),
      ]
    : [...input.defender.position];
  const hazard = findNearbyHazard(checkPosition, input.hazards);
  if (!hazard) return null;
  const res = triggerHazardEffect(input.defender, hazard, input.isShoved, input.rng);
  return {
    hazard,
    damage: res.damage,
    staminaDrain: res.staminaDrain,
    logMessage: res.logMessage,
    checkPosition,
    isShoved: input.isShoved,
  };
}

/**
 * Closest distance from any legal fighter position (bounds grid, 0.1 m) to
 * a hazard's trigger edge: > 0 means unreachable in a duel. Pins the
 * current design call — if geometry moves into the ring this goes <= 0
 * and the enabling decision must be made deliberately, with balance.
 */
export function hazardReachabilityGapM(hazard: ArenaHazard): number {
  let best = Infinity;
  for (let x = -FIGHTER_BOUNDS.xMaxM; x <= FIGHTER_BOUNDS.xMaxM + 1e-9; x += 0.1) {
    for (let z = -FIGHTER_BOUNDS.zMaxM; z <= FIGHTER_BOUNDS.zMaxM + 1e-9; z += 0.1) {
      best = Math.min(best, hazardDistance([x, 0, z], hazard.position) - hazard.radius);
    }
  }
  return best;
}
