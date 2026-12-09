/**
 * KAYKIT-2/3 — combat wiring for the KayKit donor clips (CC0, Phase 0-1 in
 * kaykitDonor.ts). Pure resolver: given the fighter's action/weapon/identity
 * and the clip names actually available on the mixer, return the donor clip
 * to play, or null to keep the shipped clip (duelWeaponFeel / candidate
 * picker). Fallback is structural: if the donor failed to load or retarget,
 * its names are absent from `clipNames` and every slot falls back.
 *
 * Defaults (Walter/director, Dec 6-8 2026): runtime donor, fighter bodies
 * unchanged; Block_Attack counter is VISUAL-ONLY (it plays on the existing
 * Riposte attack, no new mechanic, no damage/timing change); knockdown
 * deferred (no Lie_* clips); Scaevola rises with Skeletons_Death_Resurrect.
 * Pacing untouched: windup/resolution/hit-stop stay duelWeaponFeel's; a
 * donor clip longer than its window truncates its recovery tail exactly
 * like the shipped Sword_Attack slots do (spear light: 1600ms clip in the
 * 1450ms window).
 */
import type { FighterAction } from '../types/game';
import { KAYKIT_DONOR_CLIPS } from './kaykitDonor';

/** Transient visual cues detected from fighter-state transitions in the mesh. */
export type KayKitCue = 'net_throw' | 'resurrect' | 'counter';

export const KAYKIT_CUE_CLIPS: Record<KayKitCue, string> = {
  net_throw: 'Throw', // retiarius Cast the Net (CH-3b)
  resurrect: 'Skeletons_Death_Resurrect', // Scaevola's Second Rising
  counter: 'Melee_Block_Attack', // Riposte attack visual only
};

/** How long a cue clip holds the mesh, from the donor clip's own duration. */
export function kayKitCueMs(cue: KayKitCue): number {
  return Math.round((KAYKIT_DONOR_CLIPS[KAYKIT_CUE_CLIPS[cue]] ?? 1) * 1000);
}

export interface KayKitResolveInput {
  action: FighterAction;
  weaponType?: string | null;
  /** Fighter display name — Phase 3 signature assignments key on it. */
  fighterName?: string | null;
  isPlayer?: boolean;
  isBlocking?: boolean;
  staggered?: boolean;
  cue?: KayKitCue | null;
}

/**
 * Phase 3 — per-opponent signature attacks. Distinctness over coverage:
 * only named fighters whose read the donor genuinely changes; everyone
 * else resolves through the Phase 2 weapon/action table below.
 */
const SIGNATURE_ATTACKS: Record<string, { light?: string; heavy?: string }> = {
  // The Falcon duels with diagonal/horizontal cuts no regular uses.
  'Kaeso Falco': {
    light: 'Melee_1H_Attack_Slice_Diagonal',
    heavy: 'Melee_1H_Attack_Slice_Horizontal',
  },
  // Rig_Large slam for the Pit Behemoth's telegraphed heavy.
  'Goliath the Pit Behemoth': { heavy: 'Melee_2H_Slam' },
  // The Anvil makes space with a boot, not a blade.
  'Brutus "The Anvil"': { heavy: 'Melee_Unarmed_Attack_Kick' },
  // Ignis finishes dual-wield strings with the twin thrust.
  'Ignis the Pyre Champion': { heavy: 'Melee_Dualwield_Attack_Stab' },
  // The Viper Queen's power cut comes off the diagonal.
  'Valéria the Viper Queen': { heavy: 'Melee_1H_Attack_Slice_Diagonal' },
  // The Titan's heavy is the wide, readable horizontal.
  'Aurelius the Invincible Titan': { heavy: 'Melee_1H_Attack_Slice_Horizontal' },
};

/** Phase 2 — weapon attack table (donor replaces the re-cast clips). */
const WEAPON_ATTACKS: Record<string, { light: string; heavy: string }> = {
  // A real one-handed thrust replaces the jab/sword re-cast.
  spear: { light: 'Melee_1H_Attack_Stab', heavy: 'Melee_1H_Attack_Stab' },
  // Dimachaerus fights with both blades, not sword clips.
  dual_blades: {
    light: 'Melee_Dualwield_Attack_Slice',
    heavy: 'Melee_Dualwield_Attack_Chop',
  },
  // sword_shield keeps the shipped baseline; mace keeps Ground_Pound
  // (the Large slam's 2.83s overruns the mace window; Goliath-only).
};

/**
 * Resolve the donor clip for this fighter moment, or null for shipped.
 * A clip is only returned when present in `clipNames` (donor loaded and
 * retargeted onto this body); otherwise the caller falls back.
 */
export function resolveKayKitClip(
  input: KayKitResolveInput,
  clipNames: readonly string[],
): string | null {
  const pick = (clip: string | undefined): string | null =>
    clip && clipNames.includes(clip) ? clip : null;

  if (input.cue) return pick(KAYKIT_CUE_CLIPS[input.cue]);

  switch (input.action) {
    case 'attack_light':
    case 'attack_heavy': {
      const slot = input.action === 'attack_light' ? 'light' : 'heavy';
      const signature = input.fighterName
        ? SIGNATURE_ATTACKS[input.fighterName]?.[slot]
        : undefined;
      return (
        pick(signature) ??
        pick(input.weaponType ? WEAPON_ATTACKS[input.weaponType]?.[slot] : undefined)
      );
    }
    case 'block':
      // Hold-block loop, distinct from Defend/Sword_Block.
      return pick('Melee_Blocking');
    case 'hit':
      // Block impact reaction first; a staggering blow gets the heavy
      // stagger; an ordinary hit keeps the shipped reaction.
      if (input.isBlocking) return pick('Melee_Block_Hit');
      if (input.staggered) return pick('Hit_B');
      return null;
    case 'dodge':
      // Completes the dodge set (shipped: Roll/Dodge_back/Dodge_left).
      // Player steps right off the line; the opponent drives forward.
      return pick(input.isPlayer ? 'Dodge_Right' : 'Dodge_Forward');
    default:
      return null;
  }
}

/** Every donor clip this wiring can select — pinned by test to the donor set. */
export function kayKitWiredClips(): string[] {
  const clips = new Set<string>(Object.values(KAYKIT_CUE_CLIPS));
  for (const table of [SIGNATURE_ATTACKS, WEAPON_ATTACKS]) {
    for (const entry of Object.values(table)) {
      if (entry.light) clips.add(entry.light);
      if (entry.heavy) clips.add(entry.heavy);
    }
  }
  clips.add('Melee_Blocking');
  clips.add('Melee_Block_Hit');
  clips.add('Hit_B');
  clips.add('Dodge_Right');
  clips.add('Dodge_Forward');
  return [...clips].sort();
}
