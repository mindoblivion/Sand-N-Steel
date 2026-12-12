/**
 * MESH-WIRING (Dec 11 2026) — registry for the mesh-wave GLBs.
 *
 * Source: sand-and-steel/mesh-wave-2026-12-11 (56 GLBs, original work,
 * commercial-safe, no attribution required). Wired here: 23 rigged keeper
 * figures (Idle + Gesture clips, signature prop embedded as a second skinned
 * mesh — the 23 separate static *Prop.glb files are therefore NOT shipped,
 * they would duplicate the embedded props) and 5 arena props, all
 * meshopt-optimized with gltf-transform (decoder contract: useGameGLTF).
 *
 * NOT wired: the 5 horse tiers. Their baked coat textures are washed pale
 * (T5 near-white; pre-existing in every pack — mesh-wave horses/REPORT.md).
 * They stay out of public/ until the coat is re-baked or Walter accepts the
 * in-engine de-pale material override recorded in HORSE_TIERS below.
 * Shipping them raw would also add 8,779,076 bytes against the payload pins.
 */

export interface KeeperModel {
  /** Keeper registry id (data/keepers.ts), or a tavern-server slug. */
  keeperId: string;
  buildingId: string;
  path: string;
  /** Interior component that places this figure today, if any. */
  placedIn?: string;
}

const keeper = (
  keeperId: string,
  buildingId: string,
  file: string,
  placedIn?: string,
): KeeperModel => ({ keeperId, buildingId, path: `/models/keepers/${file}`, placedIn });

export const KEEPER_MODELS: KeeperModel[] = [
  keeper('sextus_ferratus', 'smithing_forge', 'KeeperFerratus.glb', 'ForgeInterior'),
  keeper('salvia_coriaria', 'armor_workshop', 'KeeperSalvia.glb'),
  keeper('pasion_of_alexandria', 'general_store', 'KeeperPasion.glb'),
  keeper('gaius_norbanus_sura', 'merchant_house', 'KeeperSura.glb'),
  keeper('antiochis_of_pergamon', 'arena_medical_house', 'KeeperAntiochis.glb'),
  keeper('barates_of_palmyra', 'caravanserai', 'KeeperBarates.glb'),
  keeper('hanno_of_carthage', 'stable', 'KeeperHanno.glb'),
  keeper('decimus_rotarius', 'chariot_workshop', 'KeeperRotarius.glb'),
  keeper('aulus_galerius_rufus', 'gladiator_academy', 'KeeperRufus.glb', 'GladiatorAcademyInterior'),
  keeper('aelia_prisca', 'tavern', 'KeeperAelia.glb', 'TavernInterior'),
  keeper('dionysios_of_athens', 'records_house', 'KeeperDionysios.glb'),
  keeper('scribonia', 'bounty_hall', 'KeeperScribonia.glb', 'BountyHallInterior'),
  keeper('cornelius_felix', 'bounty_hall', 'KeeperCornelius.glb', 'BountyHallInterior'),
  keeper('postumia', 'shrine_temple', 'KeeperPostumia.glb'),
  keeper('quintus_caecilius_niger', 'colosseum', 'KeeperQuintus.glb', 'ColosseumInterior'),
  keeper('gnaeus_octavius_mappa', 'east_circus_arena', 'KeeperMappa.glb'),
  keeper('straton_of_corinth', 'bathhouse', 'KeeperStraton.glb', 'BathhouseInterior'),
  keeper('gaius_pontius', 'veteran_gladiator_hall', 'KeeperPontius.glb'),
  keeper('belibni_of_babylon', 'town_gate', 'KeeperBelibni.glb'),
  keeper('titus_aufidius', 'gladiator_barracks', 'KeeperAufidius.glb'),
  // Golden Palm servers — figures exist, no KEEPERS registry entry (by design).
  keeper('chloe_server', 'tavern', 'KeeperChloe.glb', 'TavernInterior'),
  keeper('flavia_server', 'tavern', 'KeeperFlavia.glb', 'TavernInterior'),
  keeper('myrrha_server', 'tavern', 'KeeperMyrrha.glb', 'TavernInterior'),
];

export function keeperModelPath(keeperId: string): string | undefined {
  return KEEPER_MODELS.find((m) => m.keeperId === keeperId)?.path;
}

export interface ArenaPropModel {
  id: string;
  path: string;
  /** Looping clip baked into the GLB, if any. */
  clip?: string;
  placedIn: string;
}

export const ARENA_PROP_MODELS: ArenaPropModel[] = [
  { id: 'weapon_rack', path: '/models/props/prp_weapon_rack.glb', placedIn: 'ForgeInterior' },
  { id: 'training_dummy', path: '/models/props/prp_training_dummy.glb', clip: 'dummy_sway', placedIn: 'GladiatorAcademyInterior' },
  { id: 'laurel_wreath_stand', path: '/models/props/prp_laurel_wreath_stand.glb', placedIn: 'BountyHallInterior + ColosseumInterior' },
  { id: 'brazier_arena_lit', path: '/models/props/prp_brazier_arena_lit.glb', clip: 'brazier_flame_flicker', placedIn: 'GladiatorAcademyInterior + ColosseumInterior' },
  { id: 'chariot_wheel_spare', path: '/models/props/prp_chariot_wheel_spare.glb', placedIn: 'ColosseumInterior' },
];

/**
 * Horse tiers — FLAGGED, NOT WIRED. `wired: false` is load-bearing: the
 * pale-coat defect must be fixed (re-bake from the procedural materials, or
 * the de-pale override below applied in-engine) and Walter must make the
 * appearance call before any of these files enter public/. De-pale colours
 * are the render-proven blender-wave2 recipe (linear RGB, mane
 * 0.05/0.035/0.025, coat roughness 0.5, unlink the Coat/Mane baked textures and
 * the white KHR sheen).
 */
export const HORSE_TIERS = [
  { tier: 1, file: 'Tier1_FrailNag.glb', wired: false, defect: 'pale-coat-bake', depaleCoatLinear: [0.32, 0.3, 0.28] },
  { tier: 2, file: 'Tier2_LeanPlow.glb', wired: false, defect: 'pale-coat-bake', depaleCoatLinear: [0.36, 0.22, 0.12] },
  { tier: 3, file: 'Tier3_SoundCharger.glb', wired: false, defect: 'pale-coat-bake', depaleCoatLinear: [0.42, 0.24, 0.11] },
  { tier: 4, file: 'Tier4_WarStallion.glb', wired: false, defect: 'pale-coat-bake', depaleCoatLinear: [0.16, 0.09, 0.05] },
  { tier: 5, file: 'Tier5_JackedGOAT.glb', wired: false, defect: 'pale-coat-bake', depaleCoatLinear: [0.75, 0.72, 0.68] },
] as const;
