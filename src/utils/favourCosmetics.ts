/**
 * ECON-W2 — FAVOUR COSMETICS: closing the Favour dead end without a sink
 * that can hurt the player.
 *
 * Favour (`ludi.favour`) is earned deterministically — the 25g shrine alms
 * once per exertion day (`SHRINE_ALMS_PRICE`, BET-1) and the day's Laurel —
 * and until now it was only ever displayed and threshold-checked (deeds /
 * herald pointers at 7 / 30 / 100). Nothing could be gained from holding it.
 *
 * The fix is deliberately NOT a spendable currency: spending Favour would
 * let a player buy their way back below the 7/30/100 deed thresholds and
 * un-earn recognition. Instead these are DERIVED cosmetic unlocks at the
 * same printed thresholds — no new save field, no claim transaction, no
 * gold/fame/stat effect, nothing random, nothing wagered. A legacy save
 * resolves through `resolveLudiProgress` like every other Favour read.
 */
import type { PlayerProfile } from '../types/game';
import { resolveLudiProgress } from './ludiCalendar';

export interface FavourCosmetic {
  id: string;
  name: string;
  /** Printed Favour threshold. Unlocks at >=, never deducted. */
  favourRequired: number;
  blurb: string;
}

export const FAVOUR_COSMETICS: readonly FavourCosmetic[] = [
  { id: 'shrine_ribbon', name: 'Shrine Ribbon', favourRequired: 7,
    blurb: 'A white ribbon from Fortuna\'s shrine, tied at the wrist for the procession.' },
  { id: 'alms_cloak_clasp', name: 'Alms-Giver\'s Cloak Clasp', favourRequired: 30,
    blurb: 'A bronze clasp the priestess gives only to those the shrine knows by name.' },
  { id: 'fortuna_procession_banner', name: 'Fortuna Procession Banner', favourRequired: 100,
    blurb: 'Your colours carried past the shrine on festival days.' },
];

export interface FavourCosmeticState { cosmetic: FavourCosmetic; unlocked: boolean; }

/** Every cosmetic with its unlocked state for this profile. Pure, total. */
export function favourCosmeticsFor(
  profile: PlayerProfile | null | undefined,
): FavourCosmeticState[] {
  const favour = resolveLudiProgress(profile as PlayerProfile).favour;
  return FAVOUR_COSMETICS.map((cosmetic) => ({
    cosmetic,
    unlocked: favour >= cosmetic.favourRequired,
  }));
}
