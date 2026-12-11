import React, { useState, useEffect, useRef, useCallback, useMemo, Suspense } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Sparkles, Html, Environment, Lightformer } from '@react-three/drei';
import { preloadGameGLTF } from '../../utils/gameGLTF';
import * as THREE from 'three';
import { PlayerProfile, OpponentConfig, FighterState, DuelStatistics, DamageNumber, BoutMode, WeaponType } from '../../types/game';
import { DuelArena } from '../3d/DuelArena';
import { ArenaHazards3D } from '../3d/ArenaHazards3D';
import { planHazardHit } from '../../utils/arenaHazards';
import { GladiatorMesh, type ImpactState } from '../3d/GladiatorMesh';
import { ImpactParticles, type ImpactParticlesHandle } from '../3d/ImpactParticles';
import { CombatHUD } from '../ui/CombatHUD';
import { CombatActionType, CombatLogEntry, AttackTarget } from '../ui/TurnActionPanel';
import { nextCounterWindupStep } from '../../utils/counterWindup';
// PHASE1-SMOOTH — the duel fighters walk instead of popping: the pure step
// helper and render state this scene's per-frame driver uses. The state
// position stays authoritative; this only moves what the mesh shows.
import {
  fighterStepForDelta,
  stepFighterRender,
  type FighterRenderState,
} from '../../utils/duelMovement';
// PHASE1-CAMGUARD — the duel camera guard: the shipped CAM-COLLIDE resolver
// the city cameras already use, the duel arena's occluder set, and the
// separation-aware distance floor. The rig is the only caller of all three.
import { resolveCameraCollision } from '../../utils/cameraCollision';
import { DUEL_ARENA_COLLIDERS } from '../../utils/duelArenaColliders';
import { duelCameraFloorDistance } from '../../utils/duelCameraGuard';
import { getWeaponHitStopMs, getWeaponResolutionMs, getWeaponWindupMs } from '../../utils/duelWeaponFeel';
import { cancelDuelResult, scheduleDuelResult } from '../../utils/duelResultTimer';
import { WebGLContextErrorBoundary } from '../ui/WebGLContextErrorBoundary';
import { ThreeComponentErrorBoundary } from '../ui/ThreeComponentErrorBoundary';
import { WebGLReadyGuard } from '../ui/WebGLReadyGuard';
import { CanvasWebGLMonitor } from '../ui/CanvasWebGLMonitor';
import { logCanvasWebGLCreated, setupCanvasContextRestoration } from '../../utils/webglContext';
import { calculateTotalStats } from '../../services/storage';
import { resolveTemperLevel, getEffectiveWeaponStats, getEffectiveArmorStats } from '../../utils/tempering';
import { calculateDuelGold } from '../../utils/duelRewards';
// C-8.70C — the crowd's tuning and its live rule. ONE config, ONE rule module;
// `combatCalculations.ts` is not touched by this slice (see the two notes at the
// embolden input and the rage multiplier).
import { CROWD_CONFIG } from '../../data/crowdConfig';
// C-8.70C — the bout mode, read as data: the composed profile, the crowd's start
// and cooling tier, the telegraph floor and the mode-adjusted reward bases.
import {
  clampBoutProfileValue,
  DEFAULT_BOUT_MODE,
  modeCrowdDecayMultiplier,
  modeCrowdDecayTier,
  modeCrowdStartHype,
  modeRewardBases,
  resolveBoutOpponent,
  resolveBoutProfile,
  steelDeltaFor,
} from '../../data/boutModes';
import {
  advanceCrowdRageCharge,
  applyCrowdHypeDecay,
  crowdDuelReward,
  crowdEmboldenedAggression,
  crowdEmboldenShift,
  crowdIsPassive,
  crowdOffensiveAction,
  crowdRageDamageMultiplier,
  crowdRageFeedApplies,
  crowdTurnsNow,
  readCrowdHypeState,
} from '../../utils/crowdDynamics';
import { getWeaponByType, weaponSupportsOffhandShield } from '../../data/itemsDB';
import { getWeightCombatProfile } from '../../utils/gladiatorWeight';
import { resolveFateBonuses } from '../../utils/fateBonuses';
import {
  fateConditionalDamageMultiplier,
  fateWeaponMasteryMultiplier,
} from '../../utils/fateBonuses';
import {
  DEATH_DEFIER_BANNER_TEXT,
  DEATH_DEFIER_SLIVER_HP,
  shouldDeathDefy,
} from '../../utils/deathDefier';
import {
  getWeaponRange,
  getStaminaCost,
  calculateHitChance,
  calculateAttackDamage,
  applyStaminaRegen,
  chooseAIStandardAction,
  chooseAIOutOfRangeAction,
  RAGE_DAMAGE_MULTIPLIER,
  shouldActivateRage,
  applyComboEvent,
  applyPalmaEvent,
  updateHypePeak,
} from '../../utils/combatCalculations';
// COMBAT-1 — stagger, knockback and the forced recovery turn: the pure rules
// (see `src/utils/combatStagger.ts`), read here where the hit lands and the
// turn is handed over.
import {
  STAGGER_TURNS_ON_LAND,
  isCorneredKnockback,
  isStaggered,
  knockbackPositionZ,
  shouldStaggerHit,
} from '../../utils/combatStagger';
// COMBAT-3 — regulars announce their power: the pure rule (see
// `src/utils/regularTelegraph.ts`), read here where the ladder's chosen power
// is announced instead of thrown silently.
import { regularTelegraphLogLine, shouldAnnounceRegularPower } from '../../utils/regularTelegraph';
// REGULARS-1 — named regulars fight distinctly: the pure hook (see
// `src/utils/regularBehavior.ts`), read here where the ladder's chosen
// action is adjusted before the telegraph overrides.
import { applyRegularBehavior, type OpponentLastAction } from '../../utils/regularBehavior';
import { affordableAIAction, applyAISituationalRead } from '../../utils/aiSituational';
// TIER-8 — the Second Rising's predicate and rise HP: pure, so the rise
// branch and the tests call the SAME function.
import { secondRisingHealth, shouldSecondRise } from '../../utils/secondRising';
// COMBAT-5 — the sidestep (gap 5) and the scaled received shake (gap 6): the
// pure rules (see `src/utils/combatSidestep.ts` and `src/utils/combatShake.ts`),
// read here where the fighter moves, where a telegraphed heavy is announced
// and lands, and where a blow the player takes shakes the camera.
import {
  SIDESTEP_DISTANCE_M,
  sidestepDodgesHeavy,
  sidestepPositionX,
} from '../../utils/combatSidestep';
import { receivedShakeTrauma } from '../../utils/combatShake';
import {
  RIPOSTE_READY_TEXT,
  applyRiposteDamage,
  isRiposteReady,
  shouldQueueRiposte,
} from '../../utils/combatCounter';
import { getBracePresentation } from '../../utils/bracePresentation';
import {
  buildOpponentModifiers,
  buildPlayerModifiers,
  critChanceFor,
  effectiveBlockReduction,
  hitAgilityFor,
  passiveEvadeChance,
  recordHitType,
  resolveTraitMult,
  staminaCostWithModifiers,
} from '../../utils/combatModifiers';
import {
  canCastNet,
  decrementEntangle,
  entangledHitChance,
  isEntangled,
  netCritBonusModifiers,
  resolveNetCast,
  rollBonusStrike,
  shouldAICastNet,
  twinFangsApplies,
  twinFangsBaseDamage,
  twinFangsComboEvent,
  TWIN_FANGS_LANDED_HYPE,
} from '../../utils/statefulDoctrinae';
import {
  applyPitBellowerDrain,
  applyPyreBrandHeal,
  carriesBossPalma,
  pitBellowerStaminaDrain,
  pyreBrandHealAmount,
} from '../../utils/bossPalmae';
import { sounds } from '../../audio/soundEffects';
import { BOSS_RAGE_TRAUMA, SECOND_RISING_BANNER_TEXT, SECOND_RISING_TRAUMA, bossPresentsMoment, presentsTelegraphGlow } from '../../utils/bossPresentation';
// D-2 — the beast hunt. Every rule, fence and word lives in that module; this
// scene only calls it, which is what keeps a non-boss opponent from ever
// fielding a beast.
import {
  BEAST_CROUCH_TELEGRAPH,
  BEAST_FLIGHT_WORDS,
  BLOOD_SCENT_DAMAGE_MULT,
  beastConfigFor,
  beastCrouches,
  beastEpilogueLine,
  beastFleesWithMaster,
  beastNetted,
  beastPounces,
  beastSkipsCadence,
  beastWounded,
  createBeastState,
  masterAloneAggression,
  openBossSlot,
  planBeastSlot,
  type BeastDuelState,
} from '../../utils/beastHunt';
// D-3 — Varro's false telegraph and Gnaeus's unbroken panoply. Every rule, fence
// and word lives in those two modules; this scene only calls them, which is what
// keeps a non-boss opponent from ever lying or wearing a panoply.
import {
  createFalseTelegraphState,
  falseTelegraphAction,
  falseTelegraphConfigFor,
  followUpMultiplier,
  initiateHeavy,
  resolveHeavy,
  type FalseTelegraphState,
  type TelegraphKind,
} from '../../utils/falseTelegraph';
import {
  PANOPLY_HUMILIATED_WORDS,
  consumeVainheartAttack,
  crackPanoply,
  createPanoplyState,
  panoplyAggression,
  panoplyBlockChance,
  panoplyConfigFor,
  panoplyDamageTakenMult,
  type PanoplyState,
} from '../../utils/panoply';
import { bossSceneDeltas } from '../../data/bossPresentationStates';
// Day/Night T1 — the phase table, the duel's own mapping of it, and the shared sky dome.
import { resolveTimeState } from '../../utils/timeState';
import { resolveDuelPhaseLight } from '../../utils/duelPhaseLight';
import { PhaseSkyDome } from '../3d/PhaseSkyDome';
// D-4 — the Cotta pair. Every rule, fence and word lives in that module; this
// scene only calls it, which is what keeps a non-pair row from ever fielding two
// men, a second HP pool or a second result flow.
import {
  CROSSING_RECOVERY_WORDS,
  CROSSING_TELEGRAPH_WORDS,
  brotherAggression,
  brotherBlockChance,
  brotherPresentation,
  brotherProfile,
  brotherWeapon,
  completeBrothersSlot,
  createBrothersState,
  crossingAnswerFor,
  flankSide,
  frontWithdrawalDue,
  planBrothersSlot,
  resolveCrossingAnswer,
  survivorDamageMult,
  withdrawFront,
  yokedBrothersConfigFor,
  type BrothersDuelState,
  type BrothersRole,
  type BrothersSlotKind,
  type BrothersStage,
  type CrossingAnswer,
} from '../../utils/yokedBrothers';
// ── D-5 — HERMAS'S LONG MEMORY ──────────────────────────────────────────────
// Every rule, fence and word lives in `utils/longMemory.ts`; this scene counts
// the player's own attacks in the module's live counter, calls it at each HP
// threshold, reads the resulting blockChance into the AI's chooser, and hands the
// result screen the module's in-memory lines. It builds no second combat log.
import {
  applyLongMemoryRead,
  createLongMemoryState,
  dueLongMemoryReads,
  longMemoryBaseProfile,
  longMemoryBlockChance,
  longMemoryConfigFor,
  longMemoryResultLines,
  notePlayerAction,
  type LongMemoryState,
} from '../../utils/longMemory';
// ── C-8.70C — GRUDGE BOUTS ──────────────────────────────────────────────────
// The rematch is generated from a roster row by `utils/grudgeBouts.ts`, so this
// scene needs nothing new to FIGHT one (its adjusted aggression/blockChance are
// the ordinary fields the AI already reads). What it does add is the result-time
// READ: the same D-5 live counter, summarised as quick | power | even and put on
// the in-memory statistics object, which App persists on the first victory over a
// regular opponent.
import { dominantClassOfMix } from '../../utils/grudgeBouts';
// ── C-8.70C Slice C-D — BOSS PHASES ─────────────────────────────────────────
// The four ladder bosses' two phases, as data: Phase 1 is today's behaviour, and
// Phase 2 only selects parameters the mechanic this file already runs accepts.
// `bossTelegraphHoldMs` is the floor enforcement at the point of use — it reads
// Slice C-C's `TELEGRAPH_FLOOR_SECONDS` and defines no second floor.
import {
  bossChainHeavies,
  bossCounterWindowTurns,
  bossPhaseAt,
  bossPhaseLadderFor,
  bossPhaseProfileFor,
  bossRageChargeThreshold,
  bossSecondRisingProfileFor,
  bossTelegraphChance,
  bossTelegraphHoldMs,
  rageChargeAtThreshold,
} from '../../data/bossPhases';
// ── C-8.70C Slice C-D — "why you fell" ──────────────────────────────────────
// Three factual lines on a defeat, from this duel's own tallies (no save, no
// second mix counter).
import { whyYouFellLines } from '../../utils/whyYouFell';
// Pitch A6 — the victory card's winner-remaining-health reading (in memory only;
// the card's margin, never a combat input).
import { winnerHealthFraction } from '../../utils/victoryCard';
import { BrothersPair } from '../3d/BrothersPair';
import { BeastFigure, LION_MODEL_URL, beastFacingYaw } from '../3d/BeastFigure';
import { crowdHypeTier, detectCrowdHypeCrossing } from '../../utils/crowdHype';
import { CORE_3D_ASSETS } from '../../utils/preloadAssets';
import { useCameraDrag, CAMERA_DRAG_BASE_YAW_SENSITIVITY, CAMERA_DRAG_BASE_PITCH_SENSITIVITY } from '../../hooks/useCameraDrag';
import { useDuelPinchZoom } from '../../hooks/useDuelPinchZoom';
import { SceneBrightness } from '../3d/SceneBrightness';
import { useSettings } from '../../hooks/useSettings';
import { useAdaptiveDpr, CITY_TIERS, POST_TRANSITION_MS, type QualityPreset } from '../../hooks/useAdaptiveDpr';
import {
  getCameraSensitivityScale,
  getCameraShakeMultiplier,
  getSettings,
  subscribeSettings,
} from '../../services/settings';
import { vibrate, HAPTIC_HIT_LANDED_MS, HAPTIC_DEFEAT_PATTERN } from '../../utils/haptics';
import { WithdrawConfirmModal } from './WithdrawConfirmModal';
import { withdrawFromDuel } from '../../utils/duelWithdrawal';
import { CoachCard } from '../ui/CoachCard';
import {
  BEAT_EXPIRY_ACTIONS,
  beatDismissesOn,
  evaluateBeats,
  getCoachCard,
  resolveSeenState,
  type CombatSnapshot,
  type PlayerStrikeResult,
  type SeenState,
} from '../../utils/coachMarks';

// The duel uses the same player-selected pixel budget as the city. The governor
// lives inside this Canvas so it measures the duel's actual frame time; its parent
// owns the DPR value passed back to the Canvas.
const DuelAdaptiveDpr: React.FC<{
  tier: QualityPreset;
  suspendedRef: { readonly current: boolean };
  onDprChange: (dpr: number) => void;
}> = ({ tier, suspendedRef, onDprChange }) => {
  useAdaptiveDpr({ tier, suspendedRef, onDprChange });
  return null;
};

// Preload 3D assets for instant duel startup
try {
  CORE_3D_ASSETS.forEach((asset) => preloadGameGLTF(asset));
} catch (e) {
  // Silent fallback
}

// ── Impact feedback: hit-stop durations and shake trauma by outcome ───────────
// A landed blow stops the fighters' animation for a few frames (hit-stop) and
// kicks the camera (scaled screen shake), so a hit reads as physical. Both are
// carried on ONE shared ref — `impactRef`, created by DuelScene and read by the
// camera rig and every GladiatorMesh inside its own frame loop — so the feedback
// is refs-only and re-renders nothing. No timer, damage value, hit chance, combo
// or hype outcome is involved.
const HIT_STOP_MS = {
  /** Quick attack. */
  quick: 60,
  /** Power attack. */
  power: 110,
  /** Critical blow (a power attack that crit). */
  crit: 170,
  /** Any strike stopped by a shield — the shortest hold. */
  blocked: 40,
  /**
   * CH-3b — the dimachaerus' Twin Fangs bonus strike. It reuses the light
   * attack's own animation (the attacker is already mid-`attack_light`); this
   * shorter hold is what makes the second bite read as a separate, lighter beat.
   */
  twin: 35,
  /** The boss's telegraphed overhead smash — the heaviest impact in the game. */
  telegraphedHeavy: 200,
} as const;

// Shake trauma added at hit resolution, in the very branches that set
// `hitFlashTimer`. The player's own strikes scale with what they landed;
// COMBAT-5 — a blow the player RECEIVES scales the same way, through
// `receivedShakeTrauma` (`src/utils/combatShake.ts`): the flat `playerHit`
// is gone, so a jab and a telegraphed heavy no longer shake the camera alike.
const SHAKE_TRAUMA = {
  quick: 0.25,
  power: 0.45,
  crit: 0.7,
} as const;

// The camera rig's shake response. The rig squares trauma before scaling it, so
// these are the peak offsets at trauma 1. Two incommensurate frequencies keep the
// wobble from settling into a visible loop.
const CAMERA_SHAKE_POSITION_AMPLITUDE = 0.18; // world units
const CAMERA_SHAKE_LOOK_DEGREES = 0.6; // lateral look-at shift, in degrees of view
const CAMERA_SHAKE_TRAUMA_DECAY = 1.6; // trauma units per second
const CAMERA_SHAKE_OMEGA_A = 2 * Math.PI * 31; // ≈31 Hz
const CAMERA_SHAKE_OMEGA_B = 2 * Math.PI * 47; // ≈47 Hz

// ── CF-5 — TURN PACING BY ACTION WEIGHT ─────────────────────────────────────
// These numbers are FEEL PACING, NOT GAME LOGIC. Every outcome of a turn —
// damage, hit chance and crits, stamina, combo, hype, entanglement, the purse —
// is already computed before the resolution timer below is scheduled; the timer
// only decides how long the result sits on the sand before the action animations
// reset and the turn is handed over. So the table can be tuned for weight and
// readability without touching a single rule: a heavy blow gets time to land, a
// step or a guard gets just enough to read, and a killing turn gets the longest
// beat of all so the fall is never cut off. Nothing here feeds back into combat.
const TURN_RESOLUTION_MS: Record<CombatActionType, number> = {
  /** Quick attack — the lightest strike, readable but brief. */
  quick_attack: 880,
  /** Power attack — the wind-up and its aftermath need the extra hold. */
  power_attack: 1300,
  /** The boss's announced overhead smash — the longest read in the fight. */
  telegraph: 1450,
  /** Every positional, defensive and utility action shares one short beat. */
  advance: 800,
  retreat: 800,
  /**
   * COMBAT-5 — the sidestep is a utility action on the same beat: one lateral
   * move, no new clip, no rule beyond the dodge it buys.
   */
  sidestep: 800,
  shield_block: 800,
  dodge: 800,
  taunt: 800,
  rest: 800,
  /**
   * CH-3b's net throw postdates the CF-5 design, so it carried no weight of its
   * own. Director ruling: it takes the quick_attack weight (880 ms). The throw
   * is an offensive action with a throw animation and a land/miss resolution,
   * not an 800 ms utility beat (advance / retreat / block / dodge / taunt /
   * rest), so it belongs with quick_attack.
   */
  cast_net: 880,
  /**
   * D-2 — the beast's crouch postdates CF-5 too. It announces a pounce the player
   * has one full action to answer, so it takes the weight of a read rather than a
   * resolution: 1000 ms sits between the quick attack's 880 and the wind-up's
   * 1300, and the pounce itself resolves on the next slot at the quick profile's
   * own weight. Pacing only — no rule reads this number.
   */
  beast_crouch: 1000,
  /**
   * D-4 — the Cotta pair's Exposed recovery. AUTHORED pacing: the pair has
   * overreached and the player is handed a free tempo beat, so it takes the same
   * read weight as the beast's crouch (1000 ms) rather than a utility beat's 800
   * — long enough for "they've overreached" to land. Pacing only; the recovery
   * resolves nothing and no rule reads this number.
   */
  brothers_recovery: 1000,
  /**
   * COMBAT-1 — the forced recovery turn. A staggered fighter's turn, spent
   * reeling: the `hit` action shows briefly, then `idle`, with the RECOVERING
   * tag. It takes the same read weight as the pair's Exposed recovery (1000
   * ms) — long enough for the reel to read, short enough to keep the tempo.
   * Pacing only; the recovery resolves nothing and no rule reads this number.
   */
  recover: 1000,
};

/** A turn that leaves a fighter at 0 health holds this long, whatever it was. */
const TURN_RESOLUTION_DEATH_MS = 1600;

/**
 * C-8.70C — the boss telegraph holds the floor applies to: the announced heavy
 * (`telegraph`) and the beast's crouch (`beast_crouch`, a boss-only telegraph).
 * Every other action keeps its shipped weight in every mode.
 */
const TELEGRAPH_HOLD_ACTIONS: readonly CombatActionType[] = ['telegraph', 'beast_crouch'];

/**
 * The resolution hold for one turn: the action's weight, or the death beat.
 *
 * C-8.70C — a boss telegraph hold is the one duration a mode may shorten: on
 * Steel/Invictus it is clamped DOWN TO the 0.8s charter floor and no further, a
 * hold already at or below the floor is untouched, and Sand (the default)
 * returns every shipped value exactly. The quick/heavy resolution pacing a
 * feint or a true heavy is answered with is never re-based by this.
 */
export const turnResolutionMs = (
  actionType: CombatActionType,
  fightEnded = false,
  mode: BoutMode = DEFAULT_BOUT_MODE,
  playerRecoveryMultiplier = 1,
  weaponType?: WeaponType,
): number => {
  if (fightEnded) return TURN_RESOLUTION_DEATH_MS;
  const shipped = TURN_RESOLUTION_MS[actionType];
  // Slice C-D — the floor is enforced for EVERY boss telegraph, in every phase
  // and every mode, at this one point of use: Slice C-C's own resolver first
  // (Steel/Invictus shorten a longer hold TO the floor; Sand keeps it exactly),
  // then the floor read from `TELEGRAPH_FLOOR_SECONDS` — no second constant, and
  // a hold can only ever be raised back up to it.
  if (TELEGRAPH_HOLD_ACTIONS.includes(actionType)) {
    return bossTelegraphHoldMs(mode, shipped);
  }
  // COMBAT-1 — the 15 Nov cut removed weight-affects-speed from the design, so
  // the duel passes a neutral 1 here: body weight scales nothing any more.
  // The parameter stays (and the shipped scaling is still unit-tested) so the
  // function keeps its contract; the only live call site passes 1. Utility
  // actions, special telegraphs, AI turns and the death hold stay fixed.
  if (actionType === 'quick_attack' || actionType === 'power_attack') {
    const scale = Number.isFinite(playerRecoveryMultiplier)
      ? Math.max(0.85, Math.min(1.15, playerRecoveryMultiplier))
      : 1;
    // PHASE1-WEAPONFEEL — the hold is per-weapon now: the map's value
    // replaces the shipped weight for the two attack actions (other actions
    // keep their shipped weight above; the death beat and the telegraph hold
    // are untouched). The recovery scale still applies on top, exactly as
    // before — a heavy fighter's hold stretches the same way it did. An
    // absent weapon reads as the sword & shield baseline inside the map.
    return Math.round(
      getWeaponResolutionMs(weaponType, actionType === 'quick_attack') * scale,
    );
  }
  return shipped;
};

// The opponent's think time. Unchanged at 750 ms, except on the AI turn that
// follows a resolved telegraphed heavy, which waits 900 ms so that fight's
// heaviest beat can be read before the opponent moves again.
const AI_TURN_DELAY_MS = 750;
const AI_TURN_DELAY_AFTER_TELEGRAPH_MS = 900;

/** The AI's think time for one turn. */
export const aiTurnDelayMs = (afterTelegraphedHeavy: boolean): number =>
  afterTelegraphedHeavy ? AI_TURN_DELAY_AFTER_TELEGRAPH_MS : AI_TURN_DELAY_MS;

interface DuelSceneProps {
  playerProfile: PlayerProfile;
  opponent: OpponentConfig;
  onMatchComplete: (stats: DuelStatistics, didWin: boolean) => void;
  onOpenArmory: () => void;
  onOpenHelp: () => void;
  onToggleMute: () => void;
  isMuted: boolean;
  isLeftyMode?: boolean;
  onOpenSettings?: () => void;
  /** CL-3 — App's one seen-write (the same `markSeen` path the hub card uses). */
  onMarkCardSeen?: (id: string) => void;
  /**
   * C-8.70C — the bout mode chosen on the pre-fight card. Session-only: it is
   * passed in, never saved, and a caller that omits it gets Sand exactly as the
   * game shipped before the modes existed.
   */
  boutMode?: BoutMode;
}

// Camera controller inside Canvas with hold-and-drag orbit support
const DuelCameraRig: React.FC<{
  playerPos: [number, number, number];
  opponentPos: [number, number, number];
  cameraMode: string;
  impactRef: React.MutableRefObject<ImpactState>;
  shakeMultiplierRef: React.MutableRefObject<number>;
  disabled?: boolean;
}> = ({ playerPos, opponentPos, cameraMode, impactRef, shakeMultiplierRef, disabled = false }) => {
  const { camera, gl } = useThree();
  // Reuse the camera target scratch vector; this rig runs every rendered frame.
  const targetCamPos = useMemo(() => new THREE.Vector3(), []);
  // C-8.70B §SET-1 — the Camera Sensitivity row scales this orbit, through the
  // settings subscription (a change re-renders the rig; the frame loop is the same).
  const sensitivityScale = getCameraSensitivityScale(useSettings());
  const { yawOffsetRef, pitchOffsetRef } = useCameraDrag(false, {
    yawSensitivity: CAMERA_DRAG_BASE_YAW_SENSITIVITY * sensitivityScale,
    pitchSensitivity: CAMERA_DRAG_BASE_PITCH_SENSITIVITY * sensitivityScale,
    disabled,
  });

  // PHASE1-TOUCH — the pinch offset: the distance the pinch has added to the
  // mode's base distance, so a pinch that ends leaves the camera where the
  // fingers left it instead of snapping back. The frame loop writes the live
  // base distance into baseDistanceRef every frame, so the hook's anchor is
  // always the camera's actual distance, and the offset it sets always
  // resolves to the distance the pinch asked for — whatever the drag pitch
  // is doing at the time. The mode's base (8.5, cinematic) is the fallback
  // before the first frame runs.
  const pinchOffsetRef = useRef(0);
  const baseDistanceRef = useRef(8.5);
  useDuelPinchZoom(gl.domElement, {
    disabled,
    getCurrentDistance: () => baseDistanceRef.current + pinchOffsetRef.current,
    onZoomChange: (desired) => {
      pinchOffsetRef.current = desired - baseDistanceRef.current;
    },
  });

  useFrame((state, delta) => {
    const midX = (playerPos[0] + opponentPos[0]) / 2;
    const midZ = (playerPos[2] + opponentPos[2]) / 2;

    const dragYaw = yawOffsetRef.current;
    const dragPitch = pitchOffsetRef.current;

    let baseDist = 8.5;
    let baseHeight = 5.2;

    if (cameraMode === 'over_shoulder') {
      baseDist = 4.2;
      baseHeight = 2.8;
    } else if (cameraMode === 'isometric') {
      baseDist = 11.0;
      baseHeight = 9.0;
    }

    const currentHeight = Math.max(1.5, Math.min(14, baseHeight + dragPitch));
    // PHASE1-TOUCH — the pinch offset rides on the mode's base distance, so
    // the pinch composes with the drag pitch (and the mode cycle) instead of
    // replacing either. The clamp below is the shipped 3.5–16 range, and the
    // CAMGUARD floor after it still only ever raises the distance.
    baseDistanceRef.current = baseDist + dragPitch * 0.4;
    const currentDist = Math.max(3.5, Math.min(16, baseDistanceRef.current + pinchOffsetRef.current));

    // PHASE1-CAMGUARD — floor, then resolve, then the existing lerp. The
    // floor only ever raises the distance, and only out of spear range; the
    // resolver can only pull the target in. The lerp below eases toward the
    // safe position, so a pull-in reads as a smooth slide, never a snap.
    // The ray origin is the look target, so the guard guarantees the line of
    // sight is clear and a pull-in preserves framing.
    const flooredDist = duelCameraFloorDistance(
      currentDist,
      Math.abs(playerPos[2] - opponentPos[2]),
    );

    const camX = midX + Math.sin(dragYaw) * flooredDist;
    const camZ = midZ + Math.cos(dragYaw) * flooredDist;

    targetCamPos.set(camX, currentHeight, camZ);
    const safeCamPos = resolveCameraCollision(
      { x: midX, y: 1.2, z: midZ },
      { x: targetCamPos.x, y: targetCamPos.y, z: targetCamPos.z },
      DUEL_ARENA_COLLIDERS,
    );
    targetCamPos.set(safeCamPos.x, safeCamPos.y, safeCamPos.z);

    camera.position.lerp(targetCamPos, Math.min(1, delta * 6));

    // ── Scaled screen shake ──────────────────────────────────────────────
    // Trauma decays every frame whether or not an offset is applied, so Camera
    // Shake = Off (multiplier 0) still winds the state down instead of leaving it
    // stuck. `trauma²` makes the knock fall away sharply, as a real one does, and
    // the multiplier is the settings module's own reader — read from a ref, so
    // this frame loop touches no React state. Trauma is only ever added while an
    // action is executing, and 1.6/s of decay empties even a crit (0.7) in 0.44s
    // — inside the shortest 800 ms resolution window (CF-5) — so the rig can only
    // shake during, or in the tail of, a resolution, never on a quiet player turn.
    const impact = impactRef.current;
    impact.trauma = Math.max(0, impact.trauma - CAMERA_SHAKE_TRAUMA_DECAY * delta);
    const shake = impact.trauma * impact.trauma * shakeMultiplierRef.current;

    let lookX = midX;
    let lookY = 1.2;
    if (shake > 0) {
      const phase = state.clock.elapsedTime;
      // Two incommensurate frequencies (~31 Hz and ~47 Hz), each axis a bounded
      // sum of the two, so the wobble never settles into a visible loop. The
      // weights sum to 1, so the peak displacement is the amplitude itself.
      const posAmp = shake * CAMERA_SHAKE_POSITION_AMPLITUDE;
      const oscA = Math.sin(phase * CAMERA_SHAKE_OMEGA_A);
      const oscB = Math.cos(phase * CAMERA_SHAKE_OMEGA_B);
      const oscC = Math.cos(phase * CAMERA_SHAKE_OMEGA_A);
      const oscD = Math.sin(phase * CAMERA_SHAKE_OMEGA_B);
      camera.position.x += posAmp * (oscA * 0.6 + oscB * 0.4);
      camera.position.y += posAmp * (oscC * 0.6 + oscD * 0.4);
      camera.position.z += posAmp * oscD * 0.4;
      // Rotational shake: the same energy as a small lateral shift of the look-at
      // target, sized in degrees of view at the current framing distance.
      const viewDistance = Math.hypot(
        camera.position.x - midX,
        camera.position.y - 1.2,
        camera.position.z - midZ,
      );
      const lookShift = shake * Math.tan((CAMERA_SHAKE_LOOK_DEGREES * Math.PI) / 180) * viewDistance;
      lookX = midX + lookShift * oscA;
      lookY = 1.2 + lookShift * 0.6 * oscC;
    }

    camera.lookAt(lookX, lookY, midZ);
  });

  return null;
};

// PHASE1-SMOOTH — the duel fighters walk instead of popping. A tiny in-Canvas
// driver, colocated with the camera rig: each frame it steps each fighter's
// rendered position (the ref array the mount's `positionRef` points at)
// toward the fighter's STATE position at a constant walking speed, and
// reports movement changes only — the BrothersPair pattern, so a `setState`
// fires only when a fighter starts or stops moving, never every frame.
// `useFrame` ordering is not a dependency: whether this runs before or after
// the meshes' own `useFrame` copies, the result converges within one frame.
// Hit-stop does not stop translation: the hit-stop holds the animation
// mixer's time scale, not this position loop, so a knockback glide continuing
// through a 60–200 ms hit-stop reads as impact, not a bug.
const DuelFighterSmoothing: React.FC<{
  player: FighterState;
  opp: FighterState;
  playerPosRef: React.MutableRefObject<[number, number, number]>;
  oppPosRef: React.MutableRefObject<[number, number, number]>;
  onMovingChange: (moving: { player: boolean; opp: boolean }) => void;
}> = ({ player, opp, playerPosRef, oppPosRef, onMovingChange }) => {
  // The render state wraps each position ref's array, so the step helper
  // mutates exactly what the mesh copies each frame. Created once per mount
  // (the array identity never changes, so the mesh never sees a new array);
  // a Canvas remount re-creates the state with `lastId: null`, so the first
  // frame snaps to the current state position instead of gliding from a
  // stale spot.
  const playerRenderRef = useRef<FighterRenderState>({
    rendered: playerPosRef.current,
    lastId: null,
  });
  const oppRenderRef = useRef<FighterRenderState>({
    rendered: oppPosRef.current,
    lastId: null,
  });
  const movingRef = useRef({ player: false, opp: false });

  useFrame((_, delta) => {
    const step = fighterStepForDelta(delta);
    const playerMoving = stepFighterRender(
      playerRenderRef.current,
      player.position,
      player.id,
      step,
    );
    const oppMoving = stepFighterRender(
      oppRenderRef.current,
      opp.position,
      opp.id,
      step,
    );
    if (playerMoving !== movingRef.current.player || oppMoving !== movingRef.current.opp) {
      movingRef.current = { player: playerMoving, opp: oppMoving };
      onMovingChange(movingRef.current);
    }
  });

  return null;
};

// 3D Floating Combat Damage & Status Overlay
const FloatingDamage3D: React.FC<{ damages: DamageNumber[] }> = ({ damages }) => {
  return (
    <>
      {damages.map((dmg) => (
        <Html key={dmg.id} position={dmg.position} center className="pointer-events-none select-none">
          <div
            className={`font-serif font-black text-sm sm:text-xl animate-bounce drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)] whitespace-nowrap ${
              dmg.type === 'crit'
                ? 'text-yellow-300 text-lg sm:text-2xl scale-125 font-mono'
                : dmg.type === 'blocked'
                ? 'text-cyan-300 text-xs sm:text-sm'
                : dmg.type === 'dodge'
                ? 'text-purple-300 text-xs sm:text-sm'
                : dmg.type === 'hype'
                ? 'text-orange-400 text-xs sm:text-sm'
                : 'text-red-500'
            }`}
          >
            {dmg.text}
          </div>
        </Html>
      ))}
    </>
  );
};

export const DuelScene: React.FC<DuelSceneProps> = ({
  playerProfile,
  opponent,
  onMatchComplete,
  onOpenArmory,
  onOpenHelp,
  onToggleMute,
  isMuted,
  isLeftyMode = false,
  onOpenSettings,
  onMarkCardSeen,
  boutMode = DEFAULT_BOUT_MODE,
}) => {
  const pStats = calculateTotalStats(playerProfile);

  // C-8.70C — the mode as DATA. It resolves the two profile values the AI reads
  // (and nothing else: `resolveBoutProfile` never touches `stats`, gear or the
  // reward row), the crowd's opening hype and cooling tier, and the mode-adjusted
  // bases every reward line is computed from.
  const modeProfile = useMemo(() => resolveBoutProfile(boutMode, opponent), [boutMode, opponent]);
  // BET-1 — Fortuna's Omen is cut: no shrine effect hardens the bout. The mode's
  // own composed profile IS the bout profile, byte for byte.
  const boutProfile = modeProfile;
  const modeReward = useMemo(() => modeRewardBases(boutMode, opponent), [boutMode, opponent]);
  const openingHype = useMemo(() => modeCrowdStartHype(boutMode), [boutMode]);
  const crowdDecayTier = useMemo(
    () => modeCrowdDecayTier(boutMode, opponent.tier),
    [boutMode, opponent.tier],
  );
  const crowdDecayMultiplier = useMemo(
    () => modeCrowdDecayMultiplier(boutMode, opponent.tier),
    [boutMode, opponent.tier],
  );

  // CH-3a — each fighter's merged armatura/palma block, built ONCE per duel (the
  // profile and the opponent config cannot change mid-fight). `TurnActionPanel`
  // receives these SAME objects through the HUD, so its cost/hit/damage estimates
  // and the resolution below read one block and can never drift apart.
  const playerMods = useMemo(() => buildPlayerModifiers(playerProfile), [playerProfile]);
  // Body mass is a combat-style trade-off, never a weapon eligibility gate.
  // Resolve once per saved weight so the HUD and every combat branch share it.
  const playerWeightProfile = useMemo(
    () => getWeightCombatProfile(playerProfile.appearance.bodyWeightLb),
    [playerProfile.appearance.bodyWeightLb],
  );
  // PHASE2-FATECON-1 — the player's Fate bonus bundle, resolved once per
  // saved Fate state. The dodge charge, the sidestep, the hype gains and the
  // result flow all read this one memo, so the branches can never disagree.
  const fateBonuses = useMemo(
    () => resolveFateBonuses(playerProfile.records?.fate),
    [playerProfile.records?.fate],
  );
  // C-TRAIT — the mode's trait grant (C3b) travels on the row's `palmae`, so the
  // modifiers are built from the MODE-RESOLVED row: Sand resolves to the row
  // itself, Steel/Invictus append the extra palma, and a grudge row already
  // carries its evolved trait from generation.
  const opponentMods = useMemo(
    () => buildOpponentModifiers(resolveBoutOpponent(boutMode, opponent)),
    [boutMode, opponent],
  );

  // D1 fix: the opponent fights with ITS OWN configured weapon, never the
  // player's equipped gear. An explicit per-opponent loadout (if one is ever
  // supplied) wins; otherwise the configured `weaponType` is resolved through
  // the canonical weapon registry in data/itemsDB.ts. Either way the result is
  // independent of `playerProfile.equipped`.
  const opponentWeapon = opponent.loadout?.weapon ?? getWeaponByType(opponent.weaponType);

  // P1 tempering: the player fights with the EFFECTIVE stats of their equipped
  // weapon at its current temper level (+8 % damage per level, from
  // `getEffectiveWeaponStats`). The saved item object is never modified — only
  // this in-duel copy carries the bonus, so the attack resolution below and
  // TurnActionPanel's damage preview both read the tempered numbers. The
  // opponent has no save and no temper record, so its weapon stays base.
  const playerWeapon = getEffectiveWeaponStats(
    playerProfile.equipped.weapon,
    resolveTemperLevel(playerProfile, playerProfile.equipped.weapon.id)
  );

  const [player, setPlayer] = useState<FighterState>({
    id: 'player',
    name: playerProfile.name,
    title: playerProfile.title,
    isPlayer: true,
    position: [0, 0, 3.5],
    rotationY: Math.PI,
    health: pStats.healthMax,
    stamina: pStats.staminaMax,
    action: 'idle',
    actionTimer: 0,
    isBlocking: false,
    isInvulnerable: false,
    hitFlashTimer: 0,
    stats: pStats,
    loadout: {
      weapon: playerWeapon,
      ...(weaponSupportsOffhandShield(playerWeapon.type) && playerProfile.equipped.shield
        ? { shield: getEffectiveArmorStats(playerProfile.equipped.shield, resolveTemperLevel(playerProfile, playerProfile.equipped.shield.id)) }
        : {}),
    },
    comboCount: 0,
    bodyWeightLb: playerProfile.appearance.bodyWeightLb,
    physique: playerProfile.appearance.physique,
    injury: playerProfile.injury,
    skinColor: playerProfile.appearance.skinColor,
    hairColor: playerProfile.appearance.hairColor,
    tunicColor: playerProfile.appearance.tunicColor,
    crestColor: playerProfile.appearance.crestColor,
    clothingStyle: playerProfile.appearance.clothingStyle,
    characterModel: playerProfile.appearance.characterModel || 'roman_warrior',
    isLeftyMode: isLeftyMode,
    // CH-3b — transient duel state only. The net belongs to the retiarius
    // doctrina; the entangle counter starts clear and nothing here is saved.
    netAvailable: playerMods.armaturaId === 'retiarius',
    entangledTurns: 0,
    // COMBAT-1 — the stagger counter starts clear, like the entangle's.
    staggeredTurns: 0,
    // COMBAT-2 — no Riposte window is open at the first bell.
    riposteReady: false,
  });

  // Keep player handedness in sync if changed dynamically
  useEffect(() => {
    setPlayer((prev) => ({ ...prev, isLeftyMode }));
  }, [isLeftyMode]);

  const [opp, setOpp] = useState<FighterState>({
    id: opponent.id,
    name: opponent.name,
    title: opponent.title,
    isPlayer: false,
    position: [0, 0, -3.5],
    rotationY: 0,
    health: opponent.stats.healthMax,
    stamina: opponent.stats.staminaMax,
    action: 'idle',
    actionTimer: 0,
    isBlocking: false,
    isInvulnerable: false,
    hitFlashTimer: 0,
    stats: opponent.stats,
    loadout: { ...opponent.loadout, weapon: opponentWeapon },
    comboCount: 0,
    skinColor: opponent.skinColor,
    hairColor: opponent.hairColor,
    tunicColor: opponent.tunicColor,
    meshScale: opponent.meshScale,
    characterModel: opponent.characterModel || 'roman_warrior',
    // CH-3b — an AI retiarius carries its net when its own armatura resolves to
    // retiarius (the opponent config lands in CH-4; the read is already here).
    netAvailable: opponentMods.armaturaId === 'retiarius',
    entangledTurns: 0,
    // COMBAT-1 — the stagger counter starts clear, like the entangle's.
    staggeredTurns: 0,
    // COMBAT-2 — the AI never holds a Riposte window.
    riposteReady: false,
    // STORY-4b — Director ruling R5: a LEFT-HANDED opponent (the board's Rung II)
    // is the shipped lefty stance, read from the row's own flag. `GladiatorMesh`
    // falls back to this field for the opponent mesh (it is rendered without an
    // explicit `isLeftyMode` prop), so the sword and shield swap hands. No stat,
    // formula or reward reads it.
    isLeftyMode: opponent.leftHanded === true,
  });

  // PHASE1-SMOOTH — the duel fighters walk instead of popping. Each mount
  // reads its position from a ref the driver steps toward the state position
  // every frame; the state position stays authoritative and is never touched
  // here. The refs start at the spawn positions (the same literals as the
  // state initializers above), so the first frame is already at rest — no
  // slide-in from the arena centre.
  const playerPosRef = useRef<[number, number, number]>([0, 0, 3.5]);
  const oppPosRef = useRef<[number, number, number]>([0, 0, -3.5]);
  // PHASE1-SMOOTH — whether each fighter's mesh is still travelling toward
  // its state position. Set by the driver only when a value changes, never
  // every frame (the BrothersPair pattern); the mounts read it for the
  // idle-on-arrival clip switch.
  const [fighterMoving, setFighterMoving] = useState({ player: false, opp: false });

  // Swords & Sandals Turn-Based State Machine
  const [isPlayerTurn, setIsPlayerTurn] = useState<boolean>(true);
  const [isExecuting, setIsExecuting] = useState<boolean>(false);
  const [combatLog, setCombatLog] = useState<CombatLogEntry[]>([]);
  const [damageNumbers, setDamageNumbers] = useState<DamageNumber[]>([]);

  // C-8.70C — Sand/Steel open at the venue's shipped 25; Invictus opens hot at 40.
  const [crowdHype, setCrowdHype] = useState(openingHype);

  // CF-6 — the boss rage vignette's ONE pulse: a timestamp CombatHUD keys its
  // 700 ms CSS animation on. Undefined until a boss's rage ignites, and only a
  // boss can ever set it (see the rage effect below), so a standard duel leaves
  // the HUD exactly as it was.
  const [bossVignettePulse, setBossVignettePulse] = useState<number | undefined>(undefined);

  // C-8 (Phase 39C): a ref mirrors the committed hype value so the updater can
  // compute the exact next value from an authoritative current value without
  // reading stale React state. The ref is updated synchronously inside
  // updateCrowdHype, so two calls batched in the same React render cycle each
  // see the result of the previous one — no stale-closure bug. The peak is
  // updated outside the state updater, keeping setCrowdHype pure. Under Strict
  // Mode the updater is no longer a function, so double-invocation does not
  // double-mutate the ref or peak.
  const crowdHypeRef = useRef(openingHype);

  // CF-3 — the crowd's celebration counter. UpdateCrowdHype bumps it on every
  // UPWARD tier crossing and DuelArena reads it once per frame; a ref, so a
  // celebration never re-renders the scene.
  const crowdPulseRef = useRef(0);

  // C-8.70C — the crowd's own clock and its two latches.
  //   • `lastOffensiveActionAtRef` is the passive window's only input: the last
  //     quick/power attack by EITHER fighter (stamped at the top of
  //     executeCombatTurn).
  //   • `crowdTurnedRef` latches the one-shot "the crowd has turned" verdict, so
  //     the result flow reads it without depending on a render.
  //   • `rageChargeRef` is Aurelius's rage accumulation (0…1) — the NEW rate this
  //     slice adds (the shipped CF-6 rage is a trigger; see the rage effect and
  //     the report). It ramps the EXISTING RAGE_DAMAGE_MULTIPLIER input.
  const lastOffensiveActionAtRef = useRef(Date.now());
  const crowdTurnedRef = useRef(false);
  const rageChargeRef = useRef(0);

  const updateCrowdHype = useCallback((updater: (prev: number) => number) => {
    const prev = crowdHypeRef.current;
    const next = updater(prev);
    crowdHypeRef.current = next;
    setCrowdHype(next);
    statsRef.current.crowdHypePeak = updateHypePeak(statsRef.current.crowdHypePeak, next);

    // CF-3 — the one place the crowd reacts to hype. The tier thresholds are
    // CombatHUD's own strict `> 40` / `> 75`, so the crowd and the meter the
    // player is watching change together; the hype numbers above are untouched.
    // An upward crossing is the celebration (level + swell + bounce); a
    // downward one only lowers the bed's level.
    const crossing = detectCrowdHypeCrossing(prev, next);
    if (crossing) {
      sounds.setCrowdLevel(crossing.level);
      if (crossing.upward) {
        sounds.playCrowdSwell();
        crowdPulseRef.current += 1;
      }
    }
  }, []);

  // ── CL-3 — the Doctore's guided beats ───────────────────────────────────────
  // The engine (`evaluateBeats`) is pure: it is handed a snapshot of the state
  // this scene already holds and the profile's resolved `seen` record, and it
  // answers the one beat to show. Nothing here pauses the simulation, blocks an
  // action or intercepts a touch — the card is non-modal by construction.
  const [playerTurnCount, setPlayerTurnCount] = useState(1);
  const [resolvedActionCount, setResolvedActionCount] = useState(0);
  const [lastPlayerStrike, setLastPlayerStrike] = useState<
    { result: PlayerStrikeResult; seq: number } | null
  >(null);
  const strikeSeqRef = useRef(0);
  const [activeBeat, setActiveBeat] = useState<string | null>(null);
  const activeBeatRef = useRef<string | null>(null);
  /** Resolved actions since the card was shown — the 2-action expiry. */
  const beatActionsRef = useRef(0);
  /** This duel's own seen record, seeded from the profile and written on dismissal. */
  const seenBeatsRef = useRef<SeenState>(resolveSeenState(playerProfile));

  /**
   * Record one resolved player strike. The sequence makes two identical outcomes
   * two distinct pieces of state, so a repeated miss still re-runs the evaluator.
   */
  const notePlayerStrike = useCallback((result: PlayerStrikeResult) => {
    strikeSeqRef.current += 1;
    setLastPlayerStrike({ result, seq: strikeSeqRef.current });
  }, []);

  /**
   * Dismiss the card that is actually on screen and record it seen. Called ONLY
   * from a real dismissal (the ✕, the action the beat teaches, or the 2-action
   * expiry), so a beat is never recorded before it has rendered.
   */
  const dismissBeat = useCallback(
    (id: string) => {
      if (activeBeatRef.current !== id) return;
      activeBeatRef.current = null;
      beatActionsRef.current = 0;
      seenBeatsRef.current = { ...seenBeatsRef.current, [id]: true };
      setActiveBeat(null);
      onMarkCardSeen?.(id);
    },
    [onMarkCardSeen],
  );

  const [matchTimer, setMatchTimer] = useState(0);
  const [withdrawConfirmOpen, setWithdrawConfirmOpen] = useState(false);
  const [cameraMode, setCameraMode] = useState<'cinematic' | 'over_shoulder' | 'isometric'>('cinematic');
  const [frameloopMode, setFrameloopMode] = useState<'demand' | 'always'>('demand');

  // Match the duel Canvas to the player's global quality preset. Ignore the
  // mount/asset-compilation warm-up so transient startup frames cannot lower DPR.
  const settings = useSettings();
  const qualityPreset = settings.qualityPreset;
  const duelSparklesCount = Math.round((CITY_TIERS[qualityPreset].sparkles / 90) * 50);
  const [duelDpr, setDuelDpr] = useState<number>(() => CITY_TIERS[qualityPreset].dpr.start);
  const duelAdaptationSuspendedRef = useRef(true);

  useEffect(() => {
    setDuelDpr(CITY_TIERS[qualityPreset].dpr.start);
  }, [qualityPreset]);

  useEffect(() => {
    duelAdaptationSuspendedRef.current = true;
    const timer = setTimeout(() => {
      duelAdaptationSuspendedRef.current = false;
    }, POST_TRANSITION_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setFrameloopMode('always');
    }, 200);
    return () => clearTimeout(timer);
  }, []);

  // CF-3 — the crowd's noise bed lives exactly as long as the duel: started on
  // mount at the tier the mode's opening hype is in and stopped on unmount, so
  // leaving the arena never leaves noise behind. The engine itself no-ops while
  // muted and restores the bed when it is unmuted.
  useEffect(() => {
    sounds.startCrowdBed();
    sounds.setCrowdLevel(crowdHypeTier(crowdHypeRef.current));
    return () => sounds.stopCrowdBed();
  }, []);

  const statsRef = useRef<DuelStatistics>({
    damageDealt: 0,
    damageTaken: 0,
    hitsLanded: 0,
    perfectBlocks: 0,
    dodgesPerformed: 0,
    maxCombo: 0,
    // STORY-2 — the stamina low-water mark starts at full: the duel opens on
    // `pStats.staminaMax` (see the player factory above), so nothing has been
    // spent until the first action does.
    lowestStaminaFraction: 1,
    // STORY-4b — the health low-water mark (see the effect below), 1 = never dropped.
    lowestHealthFraction: 1,
    crowdHypePeak: openingHype,
    durationSeconds: 0,
    // C-8.70C — the row's own base, already multiplied by the mode (×1.00 on
    // Sand, so a Sand duel reads exactly what it always did).
    goldEarned: modeReward.goldBase,
    fameEarned: modeReward.fameBase,
    xpEarned: opponent.rewardXp,
  });

  const isMatchOver = useRef(false);
  // If a knockout resolves while the confirmation is open, the result takes precedence.
  // biome-ignore lint/correctness/useExhaustiveDependencies: player.health/opp.health are deliberate triggers: re-check match-over on every health change.
  useEffect(() => {
    if (isMatchOver.current) setWithdrawConfirmOpen(false);
  }, [player.health, opp.health]);
  // Own the active turn-resolution timer so leaving the duel cannot fire a stale state update.
  const turnResolutionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const executeCombatTurnRef = useRef<((actor: 'player' | 'opponent', actionType: CombatActionType, target: AttackTarget, afterWindup: boolean) => void) | null>(null);
  const attackWindupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aiTurnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resultTransitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Track transient floating-damage labels so their delayed state updates cannot outlive the duel.
  const damageNumberTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  // Cancel an in-flight recovery callback when the arena scene is exited.
  useEffect(() => () => {
    if (attackWindupTimerRef.current !== null) {
      clearTimeout(attackWindupTimerRef.current);
      attackWindupTimerRef.current = null;
    }
    if (turnResolutionTimerRef.current !== null) {
      clearTimeout(turnResolutionTimerRef.current);
      turnResolutionTimerRef.current = null;
    }
    resultTransitionTimerRef.current = cancelDuelResult(resultTransitionTimerRef.current);
    damageNumberTimersRef.current.forEach((timer) => clearTimeout(timer));
    damageNumberTimersRef.current.clear();
  }, []);
  const phaseSwitchedRef = useRef(false);
  const pendingHeavyAttackRef = useRef(false);
  const pendingCounterRef = useRef(false);
  // REGULARS-1 — the runtime-only refs the regular-behavior hook reads:
  // the opponent's last AI-slot action (and whether it landed cleanly), and
  // whether he blocked a player attack since his last slot. REGULARS-2 adds
  // a third, in the same shape: whether the player's attack landed cleanly
  // on him since his last slot. All three live for one duel only — no save
  // field — and reset with the other refs below.
  const oppLastActionRef = useRef<OpponentLastAction | null>(null);
  const oppBlockedPlayerAttackRef = useRef(false);
  const oppTookCleanHitRef = useRef(false);
  // A queued Valéria counter gets one readable turn before its ordinary quick-attack resolution.
  const pendingCounterWindupRef = useRef(false);
  const handleConfirmWithdrawal = useCallback(() => {
    withdrawFromDuel({
      isMatchOver,
      stats: statsRef.current,
      pending: {
        cancelEnemyStrike: () => {
          pendingHeavyAttackRef.current = false;
          pendingCounterRef.current = false;
          pendingCounterWindupRef.current = false;
          oppLastActionRef.current = null;
          oppBlockedPlayerAttackRef.current = false;
          oppTookCleanHitRef.current = false;
          risenRef.current = false;
          // PHASE2-FATECON-2 — the Fate flags and the once-per-bout latch
          // reset with the other duel refs.
          afterOpponentMissedRef.current = false;
          afterSuccessfulDodgeRef.current = false;
          deathDefiedRef.current = false;
          setOpp((prev) => ({ ...prev, telegraphText: undefined }));
        },
        // Player actions resolve synchronously; return the fighter to idle before
        // the result transition so no stale pose reads as a pending strike.
        cancelPlayerStrike: () => setPlayer((prev) => ({ ...prev, action: 'idle' })),
        clearTurnTimer: () => {
          if (attackWindupTimerRef.current !== null) {
            clearTimeout(attackWindupTimerRef.current);
            attackWindupTimerRef.current = null;
          }
          if (turnResolutionTimerRef.current !== null) {
            clearTimeout(turnResolutionTimerRef.current);
            turnResolutionTimerRef.current = null;
          }
          setIsExecuting(false);
          if (aiTurnTimerRef.current !== null) {
            clearTimeout(aiTurnTimerRef.current);
            aiTurnTimerRef.current = null;
          }
        },
      },
      settle: onMatchComplete,
    });
    setWithdrawConfirmOpen(false);
  }, [onMatchComplete]);

  const rageActivatedRef = useRef(false);

  // TIER-8 — Scaevola's Second Rising: once per duel, the first fatal blow
  // does not kill him. Runtime-only, like `rageActivatedRef`; reset with the
  // other refs at withdrawal cancel, victory and defeat — and read by the
  // risen profile below, never by the HP-derived phase lookup.
  const risenRef = useRef(false);
  // PHASE2-FATECON-2 — Fate event flags and the once-per-bout latch. The
  // flags are latched in one dispatch and consumed by the player's next
  // attack in another, exactly like pendingCounterRef and risenRef: they
  // live for one duel only — no save field — and reset with the other
  // refs at withdrawal cancel, victory and defeat.
  const afterOpponentMissedRef = useRef(false);
  const afterSuccessfulDodgeRef = useRef(false);
  const deathDefiedRef = useRef(false);

  // ── C-8.70C Slice C-D — the phase slice's own duel-session state ───────────
  //   • `phaseAnnouncedRef` latches the ONE phase change, so the banner and the
  //     intensified presentation cannot fire twice.
  //   • `chainedHeavyPendingRef` / `chainedHeavyArmedRef` are Goliath's Phase-2
  //     chain: the first heavy of a burst queues one more, and the chained heavy
  //     is flagged so a burst is exactly two.
  //   • `counterWindowLeftRef` is the turns left in Valéria's Phase-2 counter
  //     window (0 in Phase 1 and every other bout).
  //   • `damageTakenByClassRef` and `mechanicLandingsRef` are the defeat
  //     breakdown's tallies, read at result time and never persisted.
  const phaseAnnouncedRef = useRef(false);
  const chainedHeavyPendingRef = useRef(false);
  const chainedHeavyArmedRef = useRef(false);
  const counterWindowLeftRef = useRef(0);
  const damageTakenByClassRef = useRef<{ quick: number; power: number }>({ quick: 0, power: 0 });
  const mechanicLandingsRef = useRef(0);
  // The second the crowd turned (Slice C-B's latch is the verdict; this is when).
  const crowdTurnedAtRef = useRef<number | undefined>(undefined);

  // ── D-2 — THE BEAST HUNT (Marcellin the Beastmaster's Ferrum) ──────────────
  // The fence is `utils/beastHunt.ts`'s: this scene asks it for a config and gets
  // `null` for every opponent that is not a boss feature bout carrying that
  // mechanic, so no beast state can exist in a standard duel. The state itself is
  // duel-session only — a ref for the rules, React state for what the HUD draws —
  // and is never written to a save.
  const beastCfg = useMemo(() => beastConfigFor(opponent), [opponent]);
  const [beast, setBeast] = useState<BeastDuelState>(() => createBeastState());
  const beastRef = useRef<BeastDuelState>(beast);
  const commitBeast = useCallback((next: BeastDuelState) => {
    beastRef.current = next;
    setBeast(next);
  }, []);
  useEffect(() => {
    if (beastCfg) {
      preloadGameGLTF(LION_MODEL_URL);
    }
  }, [beastCfg]);
  // Marks the ONE opponent resolution that is the beast's pounce rather than
  // Marcellin's own blow: read-and-cleared at the top of executeCombatTurn, so a
  // missed or evaded pounce can never mark a later strike.
  const beastPounceRef = useRef(false);
  // Blood-Scent — the master's next attack carries the palma's +20 % and expires
  // unused. Set when the pounce draws blood, read-and-cleared by that attack.
  const bloodScentRef = useRef(false);
  // CH-3a — Phoenix Nerves' "once per fight": the event stage reports whether a
  // miss may be shielded, this ref remembers that it already was.
  const comboShieldUsedRef = useRef(false);

  // ── D-3 — VARRO'S FALSE TELEGRAPH ─────────────────────────────────────────
  // The fence is `utils/falseTelegraph.ts`'s: this scene asks it for a config and
  // gets `null` for every opponent that is not a boss feature bout carrying that
  // mechanic, so no tell can exist in a standard duel. The tell and the kind are
  // published while the wind-up is live (the mesh and the HUD read them), and the
  // whole state is duel-session only — a ref for the rules, React state for what
  // the arena draws, and never a save field.
  const falseTelegraphCfg = useMemo(() => falseTelegraphConfigFor(opponent), [opponent]);
  const [falseTelegraph, setFalseTelegraph] = useState<FalseTelegraphState>(() =>
    createFalseTelegraphState()
  );
  const falseTelegraphRef = useRef<FalseTelegraphState>(falseTelegraph);
  const commitFalseTelegraph = useCallback((next: FalseTelegraphState) => {
    falseTelegraphRef.current = next;
    setFalseTelegraph(next);
  }, []);
  // The seeded roll's seed, drawn ONCE per duel: the same bout therefore always
  // tells the same sequence, and the test can drive it with a fixed number.
  const falseTelegraphSeedRef = useRef(Math.floor(Math.random() * 0x7fffffff));
  // Marks the announced-heavies resolution the AI is about to dispatch; read and
  // cleared at the top of executeCombatTurn, like every other resolution marker.
  const pendingTellKindRef = useRef<TelegraphKind | null>(null);

  // ── D-3 — GNAEUS'S UNBROKEN PANOPLY ───────────────────────────────────────
  // Same fence, same shape: the config is `null` for every opponent that is not
  // an `unbroken_panoply` feature bout, so the three pieces and their benefits
  // can only exist in Gnaeus's own duel. State is duel-session only.
  const panoplyCfg = useMemo(() => panoplyConfigFor(opponent), [opponent]);
  const [panoply, setPanoply] = useState<PanoplyState>(() => createPanoplyState(panoplyCfg));
  const panoplyRef = useRef<PanoplyState>(panoply);
  const commitPanoply = useCallback((next: PanoplyState) => {
    panoplyRef.current = next;
    setPanoply(next);
  }, []);

  // ── D-4 — THE COTTA BROTHERS (Lucius & Gaius) ─────────────────────────────
  // Same fence, same shape as D-2/D-3: the config is `null` for every opponent
  // that is not a `yoked_brothers` Feature Bout, so neither a second model nor a
  // Crossing can exist in any other duel. The state is duel-session only — a ref
  // for the rules, React state for what the HUD draws — and never a save field.
  const brothersCfg = useMemo(() => yokedBrothersConfigFor(opponent), [opponent]);
  const [brothers, setBrothers] = useState<BrothersDuelState>(() => createBrothersState());
  const brothersRef = useRef<BrothersDuelState>(brothers);
  const commitBrothers = useCallback((next: BrothersDuelState) => {
    brothersRef.current = next;
    setBrothers(next);
  }, []);
  // Which brother leads the resolution in flight (read-and-cleared at the top of
  // executeCombatTurn, like every other resolution marker).
  const brothersActorRef = useRef<BrothersRole | null>(null);
  // This resolution is the Crossing's telegraphed heavy (the front's).
  const crossingHeavyRef = useRef(false);
  // What the player answered it with, recorded during the resolution and read at
  // exchange end.
  const crossingAnswerRef = useRef<CrossingAnswer | null>(null);
  // The rear brother's flank strike is queued and takes the pair's next slot.
  const flankStrikeRef = useRef(false);

  // ── D-5 — HERMAS'S LONG MEMORY ────────────────────────────────────────────
  // Same fence, same shape as D-2/D-3/D-4: the config is `null` for every
  // opponent that is not a `the_long_memory` Feature Bout, so no mix is counted
  // and no threshold can fire in any other duel. The counter and the reads are
  // duel-session only and are never written to a save. A REF, not React state:
  // nothing draws the counter (his announcements are log lines, which re-render
  // anyway), so a count costs no render of its own.
  const longMemoryCfg = useMemo(() => longMemoryConfigFor(opponent), [opponent]);
  // C-8.70C — his live base is the MODE's composed guard, so Steel/Invictus
  // sharpen the block value his adaptations then move; Sand resolves the row's
  // value exactly (the composed profile equals the row's on Sand).
  const longMemoryBase = useMemo(
    () => longMemoryBaseProfile({ ...opponent, blockChance: boutProfile.blockChance }),
    [opponent, boutProfile.blockChance],
  );
  const longMemoryRef = useRef<LongMemoryState>(createLongMemoryState());
  const commitLongMemory = useCallback((next: LongMemoryState) => {
    longMemoryRef.current = next;
  }, []);

  // Shared impact feedback (the hit-stop clock and the shake energy) — see the
  // tables at the top of this file. Written once per hit resolution and read
  // every frame by the camera rig and both GladiatorMesh instances, so the
  // feedback costs no re-render and no React state.
  const impactRef = useRef<ImpactState>({ freezeUntil: 0, trauma: 0 });

  // Marks the ONE resolution that is a telegraphed heavy landing, so it can take
  // the longest hit-stop. Set by the AI branch that resolves the telegraph, then
  // read-and-cleared at the top of executeCombatTurn — a miss, an evade or an
  // out-of-range swing therefore cannot leave it set for a later attack.
  const telegraphLandingRef = useRef(false);
  // COMBAT-5 — the X the defender stood on when a telegraphed heavy was
  // announced: the heavy is aimed at that spot, so a defender ≥ 1.2 m off
  // it when the blow lands is not there to be hit. Set in the `telegraph`
  // branch for a real heavy only — never for a counter wind-up (a quick
  // attack), never for the beast crouch (a separate branch) — and re-recorded
  // by every new announcement, so a sidestep taken before any announcement
  // dodges nothing.
  const telegraphTargetXRef = useRef(0);
  // CF-5 — marks that a telegraphed heavy has RESOLVED, so the AI's next turn
  // waits its longer 900 ms beat (see aiTurnDelayMs above). Set beside the
  // landing marker below and cleared as that next AI turn is taken, so the turn
  // after it is back to 750 ms.
  const telegraphAftermathRef = useRef(false);
  // CH-4 — marks the ONE resolution that is Valéria's queued counterattack, so
  // Viper's Patience's +20 % lands on it and on nothing else. Set by the AI
  // branch that resolves `pendingCounterRef`, read-and-cleared beside the
  // telegraph marker above.
  const counterStrikeRef = useRef(false);

  // CF-4 — the impact-particle pool's imperative handle. One pooled THREE.Points
  // lives inside the Canvas below; `burst()` is called from the landed branches of
  // executeCombatTurn. A ref, so a burst re-renders nothing and no timer or combat
  // value is involved.
  const impactParticlesRef = useRef<ImpactParticlesHandle>(null);

  // C-8.70B §SET-1 — the Camera Shake row's consumer contract. The rig reads the
  // multiplier from this ref every frame; it is refreshed through the settings
  // module's own cache and change listener (never React state, never per frame),
  // and it folds in the OS's reduced-motion preference, which the module leaves
  // for the platform to answer. Refs only: the value never re-renders a thing.
  const shakeMultiplierRef = useRef(1);
  useEffect(() => {
    const motionQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    const applyShakeMultiplier = () => {
      shakeMultiplierRef.current = getCameraShakeMultiplier(getSettings(), motionQuery?.matches ?? false);
    };
    applyShakeMultiplier();
    const unsubscribe = subscribeSettings(applyShakeMultiplier);
    motionQuery?.addEventListener('change', applyShakeMultiplier);
    return () => {
      unsubscribe();
      motionQuery?.removeEventListener('change', applyShakeMultiplier);
    };
  }, []);

  // Match timer
  useEffect(() => {
    const timer = setInterval(() => {
      if (!isMatchOver.current) {
        setMatchTimer((prev) => prev + 1);
        statsRef.current.durationSeconds += 1;

        // C-8.70C — one second of the crowd's own clock, in the same tick as the
        // match clock. The decay is the config's per-venue rate, doubled while
        // neither fighter has attacked inside the tier's passive window. The MODE
        // chooses which tier's curve applies: Sand/Steel the venue's own; Invictus
        // the next tier's (T4: its own rate × 1.25). The peak is NOT touched here:
        // it only ever rises, and only `updateCrowdHype` raises it. A downward
        // tier crossing is CF-3's: it lowers the bed's level and nothing else.
        const passive = crowdIsPassive(
          Date.now() - lastOffensiveActionAtRef.current,
          crowdDecayTier,
        );
        const decayed = applyCrowdHypeDecay({
          hype: crowdHypeRef.current,
          tier: crowdDecayTier,
          passive,
          dtSeconds: 1,
          rateMultiplier: crowdDecayMultiplier,
        });
        if (decayed !== crowdHypeRef.current) {
          const crossing = detectCrowdHypeCrossing(crowdHypeRef.current, decayed);
          crowdHypeRef.current = decayed;
          setCrowdHype(decayed);
          if (crossing) sounds.setCrowdLevel(crossing.level);
        }

        // The crowd turns once: cold, and late. The flag latches for the result.
        if (
          !crowdTurnedRef.current &&
          crowdTurnsNow(crowdHypeRef.current, statsRef.current.durationSeconds)
        ) {
          crowdTurnedRef.current = true;
          crowdTurnedAtRef.current = statsRef.current.durationSeconds;
        }

        // Aurelius's rage charge (the trigger below is what sets `rageActivatedRef`).
        if (rageActivatedRef.current) {
          rageChargeRef.current = advanceCrowdRageCharge(
            rageChargeRef.current,
            crowdHypeRef.current,
            1,
          );
        }
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [crowdDecayTier, crowdDecayMultiplier]);

  // Update maxCombo from the actual player combo count (C-9).
  // Uses Math.max so maxCombo only ever increases, never decreases when
  // the current combo resets. Runs after every comboCount change.
  useEffect(() => {
    statsRef.current.maxCombo = Math.max(statsRef.current.maxCombo, player.comboCount);
  }, [player.comboCount]);

  // STORY-2 — the stamina low-water mark, tracked exactly the way maxCombo is:
  // a Math.min over the duel, so it only ever falls, and it reads the player's
  // live stamina against the maximum he entered with. A reading of the fight,
  // never a rule of it: no formula above consults this value.
  useEffect(() => {
    const max = player.stats.staminaMax;
    if (!Number.isFinite(max) || max <= 0) return;
    const fraction = Math.max(0, Math.min(1, player.stamina / max));
    statsRef.current.lowestStaminaFraction = Math.min(
      statsRef.current.lowestStaminaFraction,
      fraction
    );
  }, [player.stamina, player.stats.staminaMax]);

  // STORY-4b — the health low-water mark, tracked exactly as the stamina one is:
  // a Math.min over the duel, so it only ever falls, against the maximum the player
  // entered with. The Unscarred's "never below half" twist is its one consumer, and
  // it is a READING of the fight — no formula above consults it.
  useEffect(() => {
    const max = player.stats.healthMax;
    if (!Number.isFinite(max) || max <= 0) return;
    const fraction = Math.max(0, Math.min(1, player.health / max));
    statsRef.current.lowestHealthFraction = Math.min(
      statsRef.current.lowestHealthFraction ?? 1,
      fraction
    );
  }, [player.health, player.stats.healthMax]);

  // Distance in 3D arena
  const currentDistance = Math.abs(player.position[2] - opp.position[2]);

  // C-8.70C — what the HUD draws about the crowd: the embolden band (with the
  // current shift, so the words can carry the number) and whether the roar is
  // feeding Aurelius's rage. Read from the RENDERED hype value, so the line
  // appears and clears with the meter the player is watching.
  const crowdHypeState = readCrowdHypeState(crowdHype, CROWD_CONFIG);

  // CL-3 — evaluate after every resolved action (and on the opening turn). One
  // card at a time: while one is up, the evaluator is not consulted, so several
  // coinciding triggers show the lowest-numbered beat first and the rest follow
  // in later evaluations.
  // biome-ignore lint/correctness/useExhaustiveDependencies: resolvedActionCount/activeBeat are deliberate re-evaluation triggers (after every resolved action, and when a beat clears).
  useEffect(() => {
    if (activeBeatRef.current || isMatchOver.current) return;

    const snapshot: CombatSnapshot = {
      phase: 'fight',
      opponentId: opponent.id,
      isBoss: opponent.isBoss === true,
      playerTurn: playerTurnCount,
      playerActing: isPlayerTurn && !isExecuting,
      inReach: currentDistance <= getWeaponRange(player.loadout.weapon),
      playerStamina: player.stamina,
      playerStaminaMax: player.stats.staminaMax,
      quickStaminaCost: staminaCostWithModifiers(
        getStaminaCost(player.loadout.weapon, true),
        true,
        playerMods,
        playerWeightProfile.staminaCostMultiplier,
      ),
      powerStaminaCost: staminaCostWithModifiers(
        getStaminaCost(player.loadout.weapon, false),
        false,
        playerMods,
        // COMBAT-1 — the 15 Nov cut: body weight scales no combat cost.
        1,
      ),
      lastPlayerStrike: lastPlayerStrike?.result ?? null,
      opponentHealth: opp.health,
      opponentHealthMax: opp.stats.healthMax,
      hype: crowdHype,
      telegraph: Boolean(opp.telegraphText),
    };

    const next = evaluateBeats(snapshot, seenBeatsRef.current);
    if (!next) return;
    activeBeatRef.current = next;
    beatActionsRef.current = 0;
    setActiveBeat(next);
  }, [
    opponent.id,
    opponent.isBoss,
    playerTurnCount,
    isPlayerTurn,
    isExecuting,
    currentDistance,
    player.stamina,
    player.stats.staminaMax,
    player.loadout.weapon,
    playerMods,
    lastPlayerStrike,
    opp.health,
    opp.stats.healthMax,
    opp.telegraphText,
    crowdHype,
    playerWeightProfile.staminaCostMultiplier,
    resolvedActionCount,
    activeBeat,
  ]);

  // Helper: Append log
  const addLog = useCallback((text: string, type: 'player' | 'opponent' | 'system' | 'crit' = 'system') => {
    const entry: CombatLogEntry = {
      id: Math.random().toString(),
      text,
      type,
      timestamp: new Date().toLocaleTimeString([], { hour12: false, minute: '2-digit', second: '2-digit' }),
    };
    setCombatLog((prev) => [...prev.slice(-12), entry]);
  }, []);

  // Helper: Spawn 3D floating damage text
  const spawnDamageText = useCallback((text: string, type: DamageNumber['type'], pos: [number, number, number]) => {
    const dmgItem: DamageNumber = {
      id: Math.random().toString(),
      text,
      type,
      position: [pos[0], pos[1] + 1.8, pos[2]],
      createdAt: Date.now(),
    };
    setDamageNumbers((prev) => [...prev, dmgItem]);
    let timer: ReturnType<typeof setTimeout>;
    timer = setTimeout(() => {
      damageNumberTimersRef.current.delete(timer);
      setDamageNumbers((prev) => prev.filter((d) => d.id !== dmgItem.id));
    }, 1400);
    damageNumberTimersRef.current.add(timer);
  }, []);

  // D-2 — the arena's presentation deltas for this opponent (`dawn` for
  // Marcellin, nothing for anyone else). Property values only: no light, mesh or
  // material is added, so the draw-call count is unchanged.
  const sceneDeltas = useMemo(() => bossSceneDeltas(opponent), [opponent]);
  // Day/Night T2 — the duel's scaled read of the phase table, resolved ONCE at entry from
  // the clock the player carries and then FROZEN for the bout: the result write advances
  // that clock while this scene is still mounted behind the result modal, and the arena's
  // light must not change mid-duel. A BOSS bout is the Night Spectacle at any phase; a
  // regular bout is Torchlit only at `night`; every other case is the row's day mapping
  // (fog 25…65).
  const [entryPhase] = useState(() => resolveTimeState(playerProfile).phase);
  const duelLight = useMemo(
    () => resolveDuelPhaseLight(entryPhase, opponent.isBoss === true),
    [entryPhase, opponent.isBoss],
  );
  // D-2's authored presentation state still wins on the values it authors (its fog
  // colour included); everything it says nothing about comes from the phase row.
  const fogArgs = useMemo<[string, number, number]>(
    () => [sceneDeltas?.fogColor ?? duelLight.fogColor, duelLight.fogNear, duelLight.fogFar],
    [sceneDeltas, duelLight],
  );

  // Core Turn Execution Function
  const executeCombatTurn = useCallback(
    (
      actor: 'player' | 'opponent',
      actionType: CombatActionType,
      // D-2 — which fighter a PLAYER attack is aimed at. The panel only offers
      // 'beast' while the crouch is live; anything else reads as the master.
      target: AttackTarget = 'master',
      afterWindup = false,
    ) => {
      const isActorPlayer = actor === 'player';
      const isAttackAction = actionType === 'quick_attack' || actionType === 'power_attack';
      if (isMatchOver.current || (!afterWindup && (isExecuting || attackWindupTimerRef.current !== null))) {
        return;
      }

      // The visible strike animation starts now, but no stamina, hit roll or
      // damage is resolved until its pre-impact tell has completed. The ref
      // re-enters this same pipeline with an explicit bypass of the busy guard.
      if (isAttackAction && !afterWindup) {
        setIsExecuting(true);
        const action = actionType === 'quick_attack' ? 'attack_light' : 'attack_heavy';
        if (isActorPlayer) {
          setPlayer((prev) => ({ ...prev, action }));
        } else {
          setOpp((prev) => ({ ...prev, action }));
        }
        // PHASE1-WEAPONFEEL — the windup is per-weapon now: read the
        // attacker's LIVE weapon at the gate, so an Ignis phase switch that
        // swaps loadout.weapon mid-duel changes the next windup too. A Cotta
        // turn reads the pair's published weapon here — the acting brother is
        // only named at resolution, where his own weapon drives the hold and
        // the hit-stop below.
        const attackerWeaponType = (isActorPlayer ? player : opp).loadout.weapon.type;
        attackWindupTimerRef.current = setTimeout(() => {
          attackWindupTimerRef.current = null;
          if (isMatchOver.current) {
            setIsExecuting(false);
            return;
          }
          executeCombatTurnRef.current?.(actor, actionType, target, true);
        }, getWeaponWindupMs(attackerWeaponType));
        return;
      }

      setIsExecuting(true);

      // REGULARS-1 — record the opponent's AI-slot action for the behavior
      // hook: the action itself now, `landed` below where the blow resolves
      // (section 3). A forced recovery is not an AI slot — it must neither
      // record nor consume the previous slot's record, so it is skipped here,
      // and the same for the pair's Exposed recovery.
      if (
        !isActorPlayer &&
        actionType !== 'recover' &&
        actionType !== 'brothers_recovery'
      ) {
        oppLastActionRef.current = { action: actionType, landed: false };
      }

      // C-8.70C — an OFFENSIVE action is either fighter's quick or power attack;
      // it is the crowd's passive window's only input, and it is stamped at the
      // single dispatch both fighters resolve through. A block, a dodge, a taunt,
      // a rest, an advance or a net is not offensive.
      if (crowdOffensiveAction(actionType)) lastOffensiveActionAtRef.current = Date.now();

      // ── D-5 — THE LIVE OFFENSIVE MIX ─────────────────────────────────────
      // One count per PLAYER attack, taken from the dispatch that resolves the
      // turn (the same source the combat log is written from — no second log is
      // built). A strike aimed at a beast is not this bout's mix, and a block, a
      // dodge, an advance, a taunt, a rest or a net is not an offensive action at
      // all, so the counter is a count of exactly the two attacks.
      // C-8.70C — the counter runs in EVERY duel (it was Hermas-only). The ref
      // costs no render, and the grudge record reads it at result time instead of
      // counting a second time.
      if (isActorPlayer && target === 'master') {
        commitLongMemory(notePlayerAction(longMemoryRef.current, actionType));
      }

      // CL-3 — a shown beat is dismissed by the action it teaches, or once
      // BEAT_EXPIRY_ACTIONS further actions have resolved. Either way it is
      // recorded seen here, after it has rendered, never at evaluation time.
      const shownBeat = activeBeatRef.current;
      if (shownBeat) {
        const taughtAction = isActorPlayer && beatDismissesOn(shownBeat, actionType);
        beatActionsRef.current += 1;
        if (taughtAction || beatActionsRef.current >= BEAT_EXPIRY_ACTIONS) {
          dismissBeat(shownBeat);
        }
      }

      // Read-and-clear the telegraphed-heavy marker for THIS resolution, before
      // any branch can return, so a miss, an evade or an out-of-range swing
      // cannot leave it set for a later attack.
      const isTelegraphedHeavy = !isActorPlayer && telegraphLandingRef.current;
      telegraphLandingRef.current = false;
      // CH-4 — the same read-and-clear for Valéria's counterattack.
      const isCounterAttack = !isActorPlayer && counterStrikeRef.current;
      counterStrikeRef.current = false;

      // D-2 — the beast's pounce, read-and-cleared exactly like the two markers
      // above: it is the one opponent resolution whose attacker numbers come from
      // the beast's row instead of Marcellin's.
      const isBeastPounce = !isActorPlayer && beastPounceRef.current && beastCfg !== null;
      beastPounceRef.current = false;
      // D-2 — Blood-Scent: the master's next attack after the beast drew blood.
      // Read-and-cleared here, so the +20 % can land on exactly one blow and
      // expires unused if the fight ends first.
      const isBloodScentAttack = !isActorPlayer && !isBeastPounce && bloodScentRef.current;
      if (isBloodScentAttack) bloodScentRef.current = false;
      // D-2 — an attack the player aimed at the crouching beast. It is the
      // attack action with the other target, not a new action: below it consumes
      // the same `calculateHitChance` a strike at a fighter does (the beast's row
      // agility as the defender), and the beast is driven off by WOUNDS, not HP.
      const isBeastStrike =
        isActorPlayer &&
        target === 'beast' &&
        beastCfg !== null &&
        (actionType === 'quick_attack' || actionType === 'power_attack') &&
        beastRef.current.pose === 'crouch';

      // COMBAT-2 — the Riposte window lapses on any non-attack action: advance,
      // retreat, rest, taunt, net, block or dodge all let it go with no effect.
      // An attack spends it instead — captured in section 3, where the blow
      // resolves. A strike at the beast (section 2e) is a strike at the beast,
      // not the master, so it neither spends nor lapses the window. Returning
      // the same reference when the window is already closed lets React bail
      // out of a re-render, like the stance pre-clear below.
      if (isActorPlayer && !isAttackAction) {
        setPlayer((prev) => (prev.riposteReady ? { ...prev, riposteReady: false } : prev));
      }

      // ── D-3 — VARRO'S ANNOUNCED HEAVY RESOLVES ────────────────────────────
      // Read-and-cleared like the markers above. A feint counts HERE, whatever
      // the blow then becomes (a landed hit, a block, a miss, an evade or a
      // swing that fell short all spend the lie), so the tell can never outlive
      // the wind-up and the one-time words fire exactly once.
      const falseTelegraphKind: TelegraphKind | null =
        !isActorPlayer && falseTelegraphCfg ? pendingTellKindRef.current : null;
      pendingTellKindRef.current = null;
      // Two Faces is read BEFORE the settle clears the arming, so this heavy —
      // the one the feint promised — is the one that carries the +15 %.
      const followUpMult =
        falseTelegraphKind && falseTelegraphCfg
          ? followUpMultiplier(falseTelegraphRef.current, falseTelegraphCfg, falseTelegraphKind)
          : 1;
      if (falseTelegraphKind && falseTelegraphCfg) {
        const settled = resolveHeavy(falseTelegraphRef.current, falseTelegraphKind);
        commitFalseTelegraph(settled.state);
        if (settled.words) addLog(settled.words, 'system');
      }

      // ── D-3 — GNAEUS'S VAINHEART ─────────────────────────────────────────
      // One armed attack is spent on this blow — hit, block or miss — and the
      // +12 % rides it. Read-and-spent exactly as Blood-Scent is, and never on
      // the beast's pounce (a different fighter's arm).
      const isVainheartAttack =
        !isActorPlayer &&
        !isBeastPounce &&
        panoplyCfg !== null &&
        (actionType === 'quick_attack' || actionType === 'power_attack') &&
        panoplyRef.current.vainheartArmedAttacks > 0;
      if (isVainheartAttack) commitPanoply(consumeVainheartAttack(panoplyRef.current).state);

      // ── D-4 — WHICH BROTHER THREW THIS BLOW ─────────────────────────────
      // Read-and-cleared exactly like the beast's pounce marker: the pair's slot
      // planner names the brother before dispatch, and the resolution below uses
      // HIS published weapon for reach, stamina and base damage. A standard
      // opponent never sets the marker, so nothing changes for it.
      const brothersActor = !isActorPlayer && brothersCfg ? brothersActorRef.current : null;
      if (!isActorPlayer) brothersActorRef.current = null;
      const isCrossingHeavy = !isActorPlayer && crossingHeavyRef.current;
      crossingHeavyRef.current = false;
      const isFlankStrike = !isActorPlayer && flankStrikeRef.current;
      flankStrikeRef.current = false;

      const attacker = isActorPlayer ? player : opp;
      const defender = isActorPlayer ? opp : player;
      // CH-3a — the two blocks every stage below reads, resolved for this turn's
      // actor and defender (the same objects the HUD estimates with).
      const attackerMods = isActorPlayer ? playerMods : opponentMods;
      const defenderMods = isActorPlayer ? opponentMods : playerMods;

      // CF-5 — did this turn's damage leave a fighter at 0? Only the resolution
      // that ends the fight holds for the longest beat (TURN_RESOLUTION_DEATH_MS).
      // The two assignments below READ the same subtraction the damage branches
      // apply; no outcome, formula, stamina value or state changes here.
      let fightEnded = false;
      // COMBAT-1 — set by the out-of-range branch below: a swing that fell short
      // consumes neither stamina (guarded at dispatch) nor turn, so the shared
      // turn toggle in section 4 is skipped for it. Read once, in the timer
      // callback, and never reset — one dispatch, one resolution.
      let outOfRangeWhiff = false;

      // Taking a new action ends any lingering defensive stance (block or
      // dodge invulnerability) from a previous turn. Both stances persist
      // across the turn boundary (see the turn-end reset below) so the
      // opposing attack can interact with them; they are consumed here
      // when the fighter acts again. Returning the same reference when
      // nothing changes lets React bail out of a re-render.
      if (isActorPlayer) {
        setPlayer((prev) =>
          prev.isInvulnerable || prev.isBlocking
            ? { ...prev, isInvulnerable: false, isBlocking: false }
            : prev,
        );
      } else {
        setOpp((prev) =>
          prev.isInvulnerable || prev.isBlocking
            ? { ...prev, isInvulnerable: false, isBlocking: false }
            : prev,
        );
      }

      const dist = Math.abs(player.position[2] - opp.position[2]);
      // D-4 — a brother strikes with the weapon HIS half of the pair carries;
      // every other fighter strikes with the weapon on its own roster row.
      const brothersWeapon =
        brothersActor && brothersCfg ? brotherWeapon(brothersCfg, brothersActor) : null;
      const attackerWeapon = brothersWeapon ?? attacker.loadout.weapon;
      const effectiveRange = getWeaponRange(attackerWeapon);

      // 1. MOVEMENT ACTIONS
      if (actionType === 'advance') {
        sounds.playDodge();
        if (isActorPlayer) {
          const targetZ = Math.max(opp.position[2] + 1.2, player.position[2] - 1.8);
          setPlayer((prev) => ({
            ...prev,
            position: [prev.position[0], 0, targetZ],
            action: 'walk',
            stamina: applyStaminaRegen(prev.stamina, prev.stats.staminaMax, prev.stats.staminaRegen),
          }));
        } else {
          const targetZ = Math.min(player.position[2] - 1.2, opp.position[2] + 1.8);
          setOpp((prev) => ({
            ...prev,
            position: [prev.position[0], 0, targetZ],
            action: 'walk',
            stamina: applyStaminaRegen(prev.stamina, prev.stats.staminaMax, prev.stats.staminaRegen),
          }));
        }
        addLog(`${attacker.name} advances 1.8m toward their opponent.`, isActorPlayer ? 'player' : 'opponent');
      } else if (actionType === 'retreat') {
        sounds.playDodge();
        if (isActorPlayer) {
          const targetZ = Math.min(7.5, player.position[2] + 1.8);
          setPlayer((prev) => ({
            ...prev,
            position: [prev.position[0], 0, targetZ],
            action: 'walk',
            stamina: applyStaminaRegen(prev.stamina, prev.stats.staminaMax, prev.stats.staminaRegen),
          }));
        } else {
          const targetZ = Math.max(-7.5, opp.position[2] - 1.8);
          setOpp((prev) => ({
            ...prev,
            position: [prev.position[0], 0, targetZ],
            action: 'walk',
            stamina: applyStaminaRegen(prev.stamina, prev.stats.staminaMax, prev.stats.staminaRegen),
          }));
        }
        addLog(`${attacker.name} retreats back 1.8m.`, isActorPlayer ? 'player' : 'opponent');
      }
      // COMBAT-5 — SIDESTEP: one lateral move off the line of a telegraphed
      // heavy. It costs the turn, resolves on the utility beat (800 ms),
      // regenerates stamina exactly like advance/retreat, and plays the
      // `walk` action — no new clip. It lapses the Riposte window like any
      // other non-attack action (the generic lapse above) and spends nothing.
      // The AI never dispatches it — the player never telegraphs — but the
      // branch handles both fighters symmetrically like advance/retreat, so
      // the opponent's X stays 0 in practice. Z is untouched: distance stays
      // |ΔZ|, so a sidestep never changes reach or any distance band.
      else if (actionType === 'sidestep') {
        sounds.playDodge();
        // PHASE2-FATECON-1 — Evasive Instinct stretches the player's step
        // (1.8 → 1.944 m at 1 stack); the opponent keeps the flat 1.8 m.
        const nextX = sidestepPositionX(
          attacker.position[0],
          isActorPlayer
            ? SIDESTEP_DISTANCE_M * fateBonuses.dodgeDistanceMultiplier
            : SIDESTEP_DISTANCE_M,
        );
        if (isActorPlayer) {
          setPlayer((prev) => ({
            ...prev,
            position: [nextX, 0, prev.position[2]],
            action: 'walk',
            stamina: applyStaminaRegen(prev.stamina, prev.stats.staminaMax, prev.stats.staminaRegen),
          }));
        } else {
          setOpp((prev) => ({
            ...prev,
            position: [nextX, 0, prev.position[2]],
            action: 'walk',
            stamina: applyStaminaRegen(prev.stamina, prev.stats.staminaMax, prev.stats.staminaRegen),
          }));
        }
        addLog(`${attacker.name} steps sideways off the line.`, isActorPlayer ? 'player' : 'opponent');
      }

      // 2. DEFENSIVE / UTILITY ACTIONS
      else if (actionType === 'shield_block') {
        sounds.playBlock();
        if (isActorPlayer) {
          setPlayer((prev) => ({
            ...prev,
            action: 'block',
            isBlocking: true,
            stamina: applyStaminaRegen(prev.stamina, prev.stats.staminaMax, prev.stats.staminaRegen),
          }));
        } else {
          setOpp((prev) => ({
            ...prev,
            action: 'block',
            isBlocking: true,
            stamina: applyStaminaRegen(prev.stamina, prev.stats.staminaMax, prev.stats.staminaRegen),
          }));
        }
        addLog(`${attacker.name} ${getBracePresentation(
          attacker.loadout.weapon.type,
          Boolean(attacker.loadout.shield || attacker.loadout.weapon.shieldModelPath),
        ).combatLog}`, isActorPlayer ? 'player' : 'opponent');
        spawnDamageText('BRACED!', 'blocked', attacker.position);
      } else if (actionType === 'dodge') {
        sounds.playDodge();
        if (isActorPlayer) {
          setPlayer((prev) => ({
            ...prev,
            action: 'dodge',
            isInvulnerable: true,
            // PHASE2-FATECON-1 — Arena Runner discounts the player's dodge
            // (12 → 11 SP at 1 stack, 10 at 2); the opponent pays the flat 12.
            stamina: Math.max(0, prev.stamina - fateBonuses.dodgeCost),
          }));
          statsRef.current.dodgesPerformed += 1;
        } else {
          setOpp((prev) => ({
            ...prev,
            action: 'dodge',
            isInvulnerable: true,
            stamina: Math.max(0, prev.stamina - 12),
          }));
        }
        addLog(`${attacker.name} enters an evasion stance!`, isActorPlayer ? 'player' : 'opponent');
        spawnDamageText('DODGE STANCE', 'dodge', attacker.position);
      } else if (actionType === 'taunt') {
        sounds.playVictory();
        if (isActorPlayer) {
          setPlayer((prev) => ({
            ...prev,
            action: 'idle',
            stamina: Math.min(prev.stats.staminaMax, prev.stamina + 25),
          }));
        } else {
          setOpp((prev) => ({
            ...prev,
            action: 'idle',
            stamina: Math.min(prev.stats.staminaMax, prev.stamina + 25),
          }));
        }
        // CH-3a event stage — First Palm of the Crowd adds its hype to a taunt.
        const tauntHype = 20 + applyPalmaEvent(attackerMods.block, 'taunt').hypeAdd;
        // PHASE2-FATECON-1 — Showman multiplies a PLAYER-caused hype gain
        // (×1.08 per stack); an opponent's taunt is unmultiplied, and the log
        // and banner print the amount actually awarded.
        const fateTauntHype = isActorPlayer ? Math.round(tauntHype * fateBonuses.crowdHypeMultiplier) : tauntHype;
        updateCrowdHype((prev) => Math.min(100, prev + fateTauntHype));
        addLog(`${attacker.name} flexes & taunts! The arena roars (+${fateTauntHype}% Hype)!`, isActorPlayer ? 'player' : 'opponent');
        spawnDamageText(`TAUNT! +${fateTauntHype}% HYPE`, 'hype', attacker.position);
      } else if (actionType === 'rest') {
        // CH-3a event stage — Second Wind: rest restores 40 + `restStaminaAdd`.
        const restGain = 40 + applyPalmaEvent(attackerMods.block, 'rest').staminaAdd;
        if (isActorPlayer) {
          setPlayer((prev) => ({
            ...prev,
            action: 'idle',
            stamina: Math.min(prev.stats.staminaMax, prev.stamina + restGain),
          }));
        } else {
          setOpp((prev) => ({
            ...prev,
            action: 'idle',
            stamina: Math.min(prev.stats.staminaMax, prev.stamina + restGain),
          }));
        }
        addLog(`${attacker.name} catches breath (+${restGain} Stamina).`, isActorPlayer ? 'player' : 'opponent');
        spawnDamageText(`+${restGain} SP`, 'hype', attacker.position);
      }

      // 2b. TELEGRAPH ACTION (boss heavy_telegraph, Varro's feint, Valéria's
      // counter wind-up — and, since COMBAT-3, a regular's announced power).
      // The opponent spends this turn announcing a devastating overhead
      // smash. The player gets a full turn to respond (dodge, block,
      // or reposition) before the attack resolves on the opponent's next
      // turn via the AI effect reading pendingHeavyAttackRef.
      else if (actionType === 'telegraph') {
        const isCounterWindup = pendingCounterWindupRef.current;
        if (isCounterWindup) sounds.playWeaponDraw();
        else sounds.playHeavyImpact();
        pendingHeavyAttackRef.current = true;
        // COMBAT-5 — a telegraphed heavy is aimed at the spot the defender
        // stands on when it is announced: record the defender's X, so a
        // sidestep taken before the landing can leave the line. A counter
        // wind-up is a quick attack, not a heavy, so it never records — and
        // the beast crouch is a separate branch that never touches the ref.
        // A staggered heavy that waits a turn keeps its recorded X (the
        // banner stays up), and each new announcement re-records it.
        if (!isCounterWindup) {
          telegraphTargetXRef.current = defender.position[0];
        }
        // D-3 — Varro's wind-up is decided HERE, on the announce, so its feet
        // tell can be shown for the whole turn the player is given. A counter
        // wind-up is a separate quick-attack tell and must not roll this heavy feint.
        if (falseTelegraphCfg && !isCounterWindup) {
          const begun = initiateHeavy(
            falseTelegraphRef.current,
            falseTelegraphCfg,
            falseTelegraphSeedRef.current,
          );
          commitFalseTelegraph(begun.state);
        }
        // D-4 — the Cotta pair's Crossing is announced with the pair's own
        // banner: the front brother's heavy is the trap, and naming it as a
        // crossing is what makes the rear's flank the second half of one tell.
        if (isCounterWindup) {
          setOpp((prev) => ({ ...prev, telegraphText: 'COUNTER ATTACK INCOMING' }));
        } else {
          setOpp((prev) => ({
            ...prev,
            telegraphText: brothersCfg ? CROSSING_TELEGRAPH_WORDS : 'HEAVY ATTACK INCOMING',
          }));
        }
        addLog(
          brothersCfg
            ? `The brothers cross — ${brotherProfile(brothersCfg, 'front').name} winds up while ${brotherProfile(
                brothersCfg,
                'rear',
              ).name} circles to the flank!`
            : isCounterWindup
              ? `${attacker.name} reads your opening and prepares a counterattack!`
              : opponent.isBoss === true
                ? `${attacker.name} winds up a devastating overhead smash!`
                : // COMBAT-POLISH — a regular's heavy is a power attack, not a
                  // boss smash; the line names the guaranteed answers.
                  regularTelegraphLogLine(attacker.name),
          'opponent',
        );
        spawnDamageText(isCounterWindup ? '\u26A0 COUNTER!' : '\u26A0 HEAVY!', 'crit', attacker.position);
        // CH-4 — Pit Bellower: the bellow behind the wind-up also drains stamina
        // (floored at 0). Palmae ADD to the mechanic — the announce, the pending
        // heavy and its landing below are untouched.
        const bellowerDrain = isCounterWindup ? 0 : pitBellowerStaminaDrain(attackerMods);
        if (bellowerDrain > 0) {
          const drainStamina = (prev: FighterState) => ({
            ...prev,
            stamina: applyPitBellowerDrain(prev.stamina, bellowerDrain),
          });
          if (isActorPlayer) {
            setOpp(drainStamina);
          } else {
            setPlayer(drainStamina);
          }
          addLog(
            `${attacker.name}'s pit bellow drains ${bellowerDrain} stamina from ${defender.name}.`,
            'system',
          );
        }
      }

      // 2c. STATEFUL DOCTRINA — CAST THE NET (retiarius, CH-3b)
      // Once per fight, no stamina cost. The net is SPENT by the cast whether it
      // lands, misses or meets a secutor's Snag-Proof Pursuit — that immunity is
      // read at resolution, so `entangledTurns` can never be written to a secutor.
      else if (actionType === 'cast_net') {
        // D-2 — THE NET AT THE BEAST. Only the player's own throw, only with the
        // crouch live, and only when the panel was pointed at the beast.
        //
        // RULING: Secutor's Snag-Proof Pursuit does NOT apply to the beast. That
        // doctrina is a secutor's helm — a man trained to slip a net — and a lion
        // is not a secutor: the beast carries no class at all. The cast is
        // therefore resolved with NO target class, so nothing can refuse it, and
        // it reuses `resolveNetCast`'s own roll and entangle length rather than a
        // second net rule. A landed net cancels the pounce and buys two cadences.
        const isBeastNet =
          isActorPlayer &&
          target === 'beast' &&
          beastCfg !== null &&
          beastRef.current.pose === 'crouch';
        if (!canCastNet(attacker.netAvailable)) {
          addLog(`${attacker.name} has no net left to throw.`, 'system');
        } else if (isBeastNet && beastCfg) {
          setPlayer((prev) => ({ ...prev, netAvailable: false }));
          sounds.playSlash();
          const net = resolveNetCast({});
          if (net.landed) {
            sounds.playDodge();
            commitBeast(beastNetted(beastRef.current));
            setOpp((prev) => ({ ...prev, telegraphText: undefined }));
            addLog(
              `The net falls over ${beastCfg.name} — it thrashes in the cords and cannot spring!`,
              'player',
            );
            spawnDamageText('BEAST NETTED', 'crit', opp.position);
          } else {
            addLog(
              `The net flies wide of ${beastCfg.name} — it is still crouched!`,
              'system',
            );
            spawnDamageText('NET MISSED', 'dodge', opp.position);
          }
        } else {
          if (isActorPlayer) {
            setPlayer((prev) => ({ ...prev, netAvailable: false }));
          } else {
            setOpp((prev) => ({ ...prev, netAvailable: false }));
          }
          // The throw itself: the existing slash hook.
          sounds.playSlash();
          const net = resolveNetCast({ targetArmaturaId: defenderMods.armaturaId });
          if (net.landed) {
            // The snare reads on the dodge hook (the other existing sound).
            sounds.playDodge();
            if (isActorPlayer) {
              setOpp((prev) => ({ ...prev, entangledTurns: net.entangledTurns }));
            } else {
              setPlayer((prev) => ({ ...prev, entangledTurns: net.entangledTurns }));
            }
            addLog(
              `${attacker.name} hurls the net — ${defender.name} is ENTANGLED for ${net.entangledTurns} turns!`,
              isActorPlayer ? 'player' : 'opponent',
            );
            spawnDamageText('ENTANGLED', 'crit', defender.position);
          } else if (net.immune) {
            addLog(
              `${defender.name} is Snag-Proof — the net finds no hold. The cast is spent.`,
              'system',
            );
            spawnDamageText('SNAG-PROOF!', 'blocked', defender.position);
          } else {
            sounds.playDodge();
            addLog(`${attacker.name}'s net flies wide. The cast is spent.`, 'system');
            spawnDamageText('NET MISSED', 'dodge', defender.position);
          }
        }
      }

      // 2d. BEAST HUNT — THE CROUCH (Marcellin's Ferrum; boss-only, fenced)
      // The beast spends the boss's action slot gathering itself. Nothing is
      // resolved — no hit roll, no damage, no stamina — and the telegraph banner
      // stays up for the whole of the player's next action, which is the one
      // window against the crouch. If that window passes untouched, the pounce is
      // the boss's NEXT slot (see the AI effect).
      else if (actionType === 'beast_crouch' && beastCfg) {
        sounds.playDodge();
        setOpp((prev) => ({ ...prev, action: 'idle', telegraphText: BEAST_CROUCH_TELEGRAPH }));
        addLog(`${beastCfg.name} drops low and gathers itself — it will spring next!`, 'opponent');
        spawnDamageText('THE BEAST CROUCHES', 'dodge', opp.position);
      }

      // 2d-bis. D-4 — THE EXPOSED RECOVERY (the Cotta pair; boss-only, fenced)
      // The pair overreached on a dodged Crossing, so this slot is a recovery and
      // not an attack: nothing is resolved — no hit roll, no damage, no stamina —
      // and the player's turn comes straight back. The Exposed words themselves
      // were written where the dodge was read.
      else if (actionType === 'brothers_recovery' && brothersCfg) {
        sounds.playDodge();
        setOpp((prev) => ({ ...prev, action: 'idle', telegraphText: undefined }));
        addLog(CROSSING_RECOVERY_WORDS, 'system');
      }

      // 2d-ter. COMBAT-1 — THE FORCED RECOVERY (stagger). The fighter's turn is
      // spent reeling: no hit roll, no damage, no stamina — the `hit` action
      // shows briefly, then `idle`, with the RECOVERING tag. The flag is
      // cleared here, so the stagger costs exactly one turn, for either
      // fighter. The turn then passes back through the shared transition in
      // section 4, exactly like every other resolved action.
      else if (actionType === 'recover') {
        sounds.playDodge();
        if (isActorPlayer) {
          setPlayer((prev) => ({ ...prev, action: 'hit', staggeredTurns: 0 }));
        } else {
          setOpp((prev) => ({ ...prev, action: 'hit', staggeredTurns: 0 }));
        }
        addLog(`${attacker.name} is RECOVERING — the blow left them reeling!`, isActorPlayer ? 'player' : 'opponent');
        spawnDamageText('RECOVERING', 'dodge', attacker.position);
      }

      // 2e. BEAST HUNT — STRIKING THE CROUCHING BEAST (Marcellin's Ferrum only)
      // The attack action with the other target. It rides the SAME hit formula a
      // strike at a fighter rides — the beast's own row agility as the defender —
      // costs the same stamina, and applies no damage: the beast is driven off by
      // wounds, and at its last wound it flees the arena.
      else if (isBeastStrike && beastCfg) {
        const isQuick = actionType === 'quick_attack';
        const staminaCost = staminaCostWithModifiers(
          getStaminaCost(player.loadout.weapon, isQuick),
          isQuick,
          playerMods,
          playerWeightProfile.staminaCostMultiplier,
        );
        setPlayer((prev) => ({
          ...prev,
          action: isQuick ? 'attack_light' : 'attack_heavy',
          stamina: Math.max(0, prev.stamina - staminaCost),
        }));
        sounds.playSlash();
        const woundPct = entangledHitChance(
          calculateHitChance(
            isQuick,
            hitAgilityFor(player.stats.agility, playerMods),
            beastCfg.agility,
          ),
          isQuick,
          isEntangled(player.entangledTurns),
        );
        if (Math.random() * 100 <= woundPct) {
          const struck = beastWounded(beastRef.current, beastCfg);
          commitBeast(struck);
          // The pounce is dead the moment the beast is hit, so its banner goes.
          setOpp((prev) => ({ ...prev, telegraphText: undefined }));
          spawnDamageText(`FERRUM WOUNDED ${struck.wounds}/${beastCfg.maxWounds}`, 'crit', opp.position);
          if (struck.pose === 'fled') {
            // D-2 — a hype event, through the crowd's existing plumbing: the same
            // award shape the taunt and a crit use, so the meter and the crowd's
            // own level react exactly as they do to any other raise.
            updateCrowdHype((prev) => Math.min(100, prev + beastCfg.flightHype));
            sounds.playCrowdSwell();
            addLog(
              `${beastCfg.name} is struck a third time — it clears the wall and the crowd roars!`,
              'crit',
            );
            addLog(BEAST_FLIGHT_WORDS, 'system');
          } else {
            addLog(
              `${beastCfg.name} is wounded (${struck.wounds}/${beastCfg.maxWounds}) — the pounce dies in its throat.`,
              'player',
            );
          }
          vibrate(HAPTIC_HIT_LANDED_MS);
        } else {
          sounds.playDodge();
          addLog(`${beastCfg.name} twists away from ${player.name}'s strike — still crouched!`, 'system');
          spawnDamageText('THE BEAST SLIPS AWAY', 'dodge', opp.position);
        }
      }

      // 3. OFFENSIVE ATTACK ACTIONS
      else if (actionType === 'quick_attack' || actionType === 'power_attack') {
        const isQuick = actionType === 'quick_attack';
        // COMBAT-2 — the Riposte: the player's very next attack after blocking
        // a power attack. Read here, at the fighter-attack resolution (a
        // strike at the beast in 2e never reaches this branch), and spent on
        // exactly this blow — a swing at air spends it too, since the window
        // is the very next attack, not the very next landed one. The flag is
        // cleared below, next to the stamina charge, so the banner the panel
        // reads stays up through the wind-up.
        const isRiposte = isActorPlayer && isRiposteReady(player.riposteReady);
        // CH-3a weapon stage — the block's staminaCostMult (a POWER-attack
        // discount: secutor 0.85, Heavy Hand 0.90). No multiplier = the base cost.
        const staminaCost = staminaCostWithModifiers(
          getStaminaCost(attackerWeapon, isQuick),
          isQuick,
          attackerMods,
          isActorPlayer ? playerWeightProfile.staminaCostMultiplier : 1,
        );

        // Set the attack animation at dispatch, but charge the player's stamina
        // only when the strike is in range. The action panel normally blocks an
        // out-of-range tap; this guard also protects stale or direct dispatches.
        if (isActorPlayer) {
          setPlayer((prev) => ({
            ...prev,
            action: isQuick ? 'attack_light' : 'attack_heavy',
            stamina: dist > effectiveRange
              ? prev.stamina
              : Math.max(0, prev.stamina - staminaCost),
            // COMBAT-2 — the Riposte is spent on this blow, hit or whiff.
            ...(isRiposte ? { riposteReady: false } : {}),
          }));
        } else {
          setOpp((prev) => ({
            ...prev,
            action: isQuick ? 'attack_light' : 'attack_heavy',
            // COMBAT-AUDIT — the fair-range rule is symmetric: an opponent
            // swing that falls short (a telegraphed heavy answered by a
            // retreat) spends no stamina, exactly as the player's does.
            stamina: dist > effectiveRange
              ? prev.stamina
              : Math.max(0, prev.stamina - staminaCost),
          }));
        }

        // D-2 — who the blow is named after in the log. The beast's pounce rides
        // this same branch; only the name and the numbers below differ.
        const attackerLabel =
          isBeastPounce && beastCfg
            ? beastCfg.name
            : brothersActor && brothersCfg
            ? brotherProfile(brothersCfg, brothersActor).name
            : attacker.name;
        // D-2 — the agility this blow rolls against: the beast's own row value for
        // a pounce, the fighter's modified agility otherwise.
        const strikeAgility =
          isBeastPounce && beastCfg
            ? beastCfg.agility
            : hitAgilityFor(attacker.stats.agility, attackerMods);

        // Check weapon range
        if (dist > effectiveRange) {
          sounds.playSlash();
          addLog(`${attackerLabel} strikes with ${isQuick ? 'Quick Slash' : 'Power Slash'}, but is OUT OF RANGE!`, 'system');
          spawnDamageText('OUT OF RANGE!', 'blocked', defender.position);
          // COMBAT-1 — a swing that fell short consumes neither stamina (guarded
          // at dispatch above) nor turn: the toggle in section 4 is skipped, so
          // the turn stays with the attacker.
          outOfRangeWhiff = true;
          // D-4 — a Crossing that never reached him is still spent: the exchange
          // resolves as an open answer, so the pair's trap closes cleanly instead
          // of leaving `announced` standing for the rest of the fight.
          if (isCrossingHeavy) crossingAnswerRef.current = 'open';
          if (isActorPlayer) notePlayerStrike('missed_out_of_reach');
        } else {
          // Check Evasion / Hit Probability
          // CH-3a hit stage — effective AGI = AGI + hitAgiAdd on both sides.
          // CH-3b — an ENTANGLED attacker loses 25 percentage points off the
          // RESULT, floored at the formula's own clamp (the formula is untouched).
          const hitPct = entangledHitChance(
            calculateHitChance(
              isQuick,
              strikeAgility,
              hitAgilityFor(defender.stats.agility, defenderMods),
            ),
            isQuick,
            isEntangled(attacker.entangledTurns),
          );

          const roll = Math.random() * 100;
          // A dodge sets isInvulnerable; the stance persists across the turn
          // boundary (it is NOT cleared in the end-of-turn reset) so the
          // attacker's strike can be evaded. Reading action === 'dodge' here
          // would always be false — the dodger's action is reset to 'idle'
          // before the opposing turn begins.
          // COMBAT-2 — a Riposte cannot be evaded: the stance's 75% roll is
          // skipped entirely (the draw is not consumed either), and the two
          // passive paths below are gated the same way.
          const isEvaded = !isRiposte && defender.isInvulnerable && Math.random() < 0.75;

          // ── D-4 — WHAT THE PLAYER ANSWERED THE CROSSING WITH ────────────────
          // Read off the stances the front heavy actually met: the evasion stance
          // (which also carries the 75% roll above) takes BOTH blades, a shield
          // stops only the front one, and neither sends the flank through the
          // standard pipeline. Recorded here, resolved at exchange end.
          if (isCrossingHeavy) {
            crossingAnswerRef.current = crossingAnswerFor({
              playerInDodge: defender.isInvulnerable,
              frontBlocked: defender.isBlocking,
            });
          }

          // Passive evasion (Valéria counter_dodge): when the player
          // attacks a counter_dodge boss who is NOT in an active
          // dodge stance, roll against the boss's configured
          // dodgeChance for a passive evade. Does not stack with
          // the active-dodge evasion above.
          const isPassiveEvaded =
            !isRiposte &&
            !isEvaded &&
            isActorPlayer &&
            opponent.bossMechanic === 'counter_dodge' &&
            !defender.isInvulnerable &&
            Math.random() < opponent.dodgeChance;

          // CH-3a evasion stage — the palma/doctrina passive evade (Untouchable's
          // 4 %). It mirrors the counter_dodge passive above: a defender-side
          // branch that applies only while the defender is NOT in a dodge stance,
          // so it never stacks with the stance's own 75 %. The draw is skipped
          // entirely when the chance is 0, so a fighter with no palmae consumes
          // exactly the same random sequence as before this slice.
          const palmaEvadeChance = isActorPlayer
            ? 0
            : passiveEvadeChance(defenderMods, defender.isInvulnerable);
          const isPalmaEvaded =
            !isRiposte && !isEvaded && palmaEvadeChance > 0 && Math.random() < palmaEvadeChance;

          // COMBAT-5 — the sidestepped heavy: a telegraphed heavy is aimed at
          // the spot the defender stood on when it was announced, so a
          // defender ≥ 1.2 m off that line when it lands is not there to be
          // hit. It takes the existing evade path — the dodge sound, a log
          // line, `SIDESTEPPED!` — with no damage, no trauma and no hit-stop;
          // the attacker's stamina was already spent at dispatch, exactly as
          // on a dodge-evade. A sidestep taken BEFORE any announcement dodges
          // nothing: each announcement re-records the defender's X. Varro's
          // feints punish over-commitment by design — a feint resolves as a
          // quick attack (no landing marker), so stepping aside for it spends
          // the turn and the quick still lands.
          const isSidestepped =
            !isActorPlayer &&
            isTelegraphedHeavy &&
            sidestepDodgesHeavy(defender.position[0], telegraphTargetXRef.current);

          // REGULARS-1 — the blow's clean landing, for the behavior hook:
          // connected means the roll beat the hit chance AND the blow was
          // neither evaded, sidestepped nor blocked. A miss, an evade, a
          // sidestep and a block all leave `landed` false, exactly as the
          // hook's `hit_and_run` (a landed quick only) needs it.
          if (
            !isActorPlayer &&
            (actionType === 'quick_attack' || actionType === 'power_attack')
          ) {
            oppLastActionRef.current = {
              action: actionType,
              landed:
                !isSidestepped &&
                !isEvaded &&
                !isPassiveEvaded &&
                !isPalmaEvaded &&
                roll <= hitPct &&
                !defender.isBlocking,
            };
          }

          // PHASE2-FATECON-2 — Fate event flags: the player's NEXT attack
          // consumes them, so read-and-clear here, at the head of the
          // attack's outcome resolution (in range — an out-of-range whiff
          // resolves nothing, so it spends nothing). The snapshot rides
          // into the traitMult chain below; a miss, an evade and a
          // sidestep all consume the flags, exactly as a landed blow does
          // — the attack happened either way. The opponent's own attacks
          // never touch them.
          const fateAfterOpponentMissed = isActorPlayer && afterOpponentMissedRef.current;
          const fateAfterSuccessfulDodge = isActorPlayer && afterSuccessfulDodgeRef.current;
          if (isActorPlayer) {
            afterOpponentMissedRef.current = false;
            afterSuccessfulDodgeRef.current = false;
          }

          if (isSidestepped) {
            sounds.playDodge();
            addLog(`${defender.name} steps off the line — ${attackerLabel}'s heavy swings through empty sand!`, 'system');
            spawnDamageText('SIDESTEPPED!', 'dodge', defender.position);
          } else if (isEvaded || isPassiveEvaded || isPalmaEvaded) {
            sounds.playDodge();
            addLog(`${defender.name} swiftly EVADED ${attackerLabel}'s strike!`, 'system');
            spawnDamageText('EVADED!', 'dodge', defender.position);
            // PHASE2-FATECON-2 — Adrenaline Surge: the player's NEXT attack
            // deals more damage after a successful dodge — the stance evade
            // only (`isEvaded`: the player chose and paid for the dodge
            // stance; a passive palma evade is not a dodge performed, and
            // a sidestep is Evasive Instinct's action, not a dodge). Set
            // only when the OPPONENT's attack was evaded, i.e. the player
            // is the defender.
            if (!isActorPlayer && isEvaded) afterSuccessfulDodgeRef.current = true;
            // Queue a counterattack for Valéria's next AI turn.
            // Only when the player is the attacker against a
            // counter_dodge boss — a player evading Valéria's own
            // counter must NOT chain into another counter.
            if (isActorPlayer && opponent.bossMechanic === 'counter_dodge') {
              pendingCounterRef.current = true;
              // Slice C-D — the counter's WINDOW: 0 in Phase 1 (today: her very
              // next turn), her phase's published turns in Phase 2.
              counterWindowLeftRef.current = bossCounterWindowTurns(
                opponent,
                opp.health,
                opp.stats.healthMax,
              );
              // CF-6 — boss moment (bosses only): the Viper's slip kicks up the
              // sand she left behind. CF-4's pool, the same point convention the
              // landed blows use, and fire-and-forget — a burst cannot influence
              // the counterattack queued above.
              if (bossPresentsMoment(opponent, 'counter_dodge')) {
                impactParticlesRef.current?.burst('sand', [
                  defender.position[0],
                  defender.position[1] + 1.2,
                  defender.position[2],
                ]);
              }
            }
          } else if (roll <= hitPct) {
            // HIT LANDED! Calculate damage & crits
            // D-2 — a pounce's base damage is the beast's own row value; every
            // other blow reads the weapon it was struck with.
            const baseDmg =
              isBeastPounce && beastCfg
                ? beastCfg.pounceDamage
                : isQuick
                ? attackerWeapon.damageLight
                : attackerWeapon.damageHeavy;
            // CH-3a hit stage — 0.25 + critChanceAdd, clamped ≤ 0.60. With no
            // crit-chance palma the value IS 0.25, so the draw is unchanged.
            // CH-3b — the net's +0.25 rider is folded into that SAME critChanceAdd
            // while the target stays entangled (see `netCritBonusModifiers`).
            const isCrit =
              !isBeastPounce &&
              !isQuick &&
              Math.random() <
                critChanceFor(netCritBonusModifiers(attackerMods, isEntangled(defender.entangledTurns)));
            const isBlocked = defender.isBlocking;
            // COMBAT-1 — does this landed blow stagger? Power, crit and a
            // telegraphed heavy all ride the power profile (a crit can only come
            // from a power attack); quick never staggers, and a blocked power is
            // the answer to a heavy. Read here, applied with the damage below.
            const shouldStagger = shouldStaggerHit({
              isQuick,
              isCrit,
              isTelegraphedHeavy,
              isBlocked,
            });
            // C-8.70C — Aurelius's rage now BUILDS: the charge ramps the
            // multiplier VALUE the shipped formula already accepts, from 1.0 to
            // the unchanged RAGE_DAMAGE_MULTIPLIER as it fills. The formula
            // (`calculateAttackDamage`) and its `rageMultiplier` parameter are
            // untouched; only a raged attacker can reach this branch, and only
            // `rage_mode_colossus` can rage.
            // Slice C-D — Phase 2 lowers the CHARGE this published multiplier
            // needs (1 = today's full charge); the curve itself is Slice C-B's,
            // unchanged.
            const rageMult =
              !isActorPlayer && attacker.isRaged && !isBeastPounce
                ? crowdRageDamageMultiplier(
                    rageChargeAtThreshold(
                      rageChargeRef.current,
                      bossRageChargeThreshold(
                        opponent,
                        attacker.health,
                        attacker.stats.healthMax,
                      ),
                    ),
                  )
                : 1.0;
            // CH-3a weapon stage — the defender's own blockReduction plus the
            // block's add (capped at 0.90 by applyBlockReduction), less the
            // attacker's class penetration (thraex's Hook the Rim, 0.40).
            const blockReduction = effectiveBlockReduction(
              defender.loadout.shield?.blockReduction ?? defender.loadout.weapon.blockReduction,
              defenderMods,
              attackerMods,
              isBlocked,
            );
            // CH-3a damage stage — attacker damageDealtMult × defender
            // damageTakenMult, with every condition (health thresholds, the boss
            // flag, attack type, Mirror Drill's ledger, Spearman's Ground's
            // distance bands) evaluated at this call site.
            // D-2 — Blood-Scent rides this SAME `traitMult` parameter (the
            // Characters P3a mechanism): the palma's own +20 % multiplies the
            // resolved pair for the one master's blow that follows the beast's
            // wound, and the marker is already spent by the time this returns.
            // PHASE2-FATECON-2 — the player's Fate damage factor: the
            // unconditional damage kinds, the mastery of the weapon in
            // hand, and the live conditionals (the flag snapshot above,
            // the health both fighters are at now). One number, computed
            // here where the flag state lives; the panel reads the same
            // number through its prop, so the estimates and the resolution
            // can never disagree. The opponent's blows and the beast's
            // pounce never inherit it.
            const fateDamageMult = isActorPlayer
              ? fateBonuses.damageMultiplier *
                fateWeaponMasteryMultiplier(fateBonuses.ownedCardIds, attackerWeapon.type) *
                fateConditionalDamageMultiplier(fateBonuses.ownedCardIds, {
                  afterOpponentMisses: fateAfterOpponentMissed,
                  afterSuccessfulDodge: fateAfterSuccessfulDodge,
                  attackerHealth: attacker.health,
                  attackerHealthMax: attacker.stats.healthMax,
                  defenderHealth: defender.health,
                  defenderHealthMax: defender.stats.healthMax,
                })
              : 1;
            const traitMult = resolveTraitMult(attackerMods, defenderMods, {
              isQuick,
              distance: dist,
              effectiveRange,
              attackerHealth: attacker.health,
              attackerHealthMax: attacker.stats.healthMax,
              defenderHealth: defender.health,
              defenderHealthMax: defender.stats.healthMax,
              defenderIsBoss: opponent.isBoss === true,
              defenderTypesHit: defender.mirrorDrillTypes,
              // CH-4 — Viper's Patience reads this: true only on the attack
              // that follows a triggered counter.
              isCounterAttack,
            // D-3 — Varro's Two Faces: the TRUE heavy promised by the last
            // feint carries the palma's +15 %, and nothing else does.
            }) * (isBloodScentAttack ? BLOOD_SCENT_DAMAGE_MULT : 1)
              * followUpMult
              // D-3 — Gnaeus's Vainheart: one of the two attacks a break armed.
              * (isVainheartAttack && panoplyCfg ? panoplyCfg.vainheartDamageMult : 1)
              // D-3 — the pauldron's gilt plate: what HE takes, while it shines.
              * (panoplyCfg && isActorPlayer ? panoplyDamageTakenMult(panoplyCfg, panoplyRef.current) : 1)
              // D-4 — the survivor's Oath: once one brother is down, every blow
              // the remaining one lands carries the pair's +15 %.
              * (brothersCfg && !isActorPlayer ? survivorDamageMult(brothersCfg, brothersRef.current) : 1)
              // Body mass adds impact only to the player's outgoing blows.
              * (isActorPlayer ? playerWeightProfile.impactMultiplier : 1)
              // PHASE2-FATECON-2 — the player's Fate damage factor (damage,
              // mastery, live conditionals); 1 for the opponent and the beast.
              * fateDamageMult;
            // COMBAT-2 — a Riposte multiplies the resolved damage by 1.5: the
            // punish is the point, and the multiplier rides the final number
            // (after block mitigation), never the formula's inputs.
            // PHASE2-FATECON-2 — Shield Savant: the damage the player TAKES
            // is reduced post-formula (0.98 per stack), Riposte-style,
            // after the formula returns and after block mitigation — never
            // inside the traitMult chain (brief §2). The reduction rides on `rawDamage` itself, so
            // the fight-ended read, the logs, the HP write and the
            // statistics all see the damage that actually landed. Only
            // blows at the player are reduced; the player's own blows keep
            // the full number. `calculateAttackDamage` returns an integer,
            // so the wrap is identity at ×1.
            const rawDamage = Math.round(
              applyRiposteDamage(
                calculateAttackDamage(
                  baseDmg,
                  // D-2 — the pounce's strength is the beast's row value; every other
                  // blow is the weapon-holder's own.
                  isBeastPounce && beastCfg ? beastCfg.strength : attacker.stats.strength,
                  isCrit,
                  defender.stats.defense,
                  isBlocked,
                  blockReduction,
                  rageMult,
                  // COMBAT-1 — the 15 Nov cut: body weight scales no combat damage.
                  traitMult,
                ),
                isRiposte,
              ) * (!isActorPlayer ? fateBonuses.damageTakenMultiplier : 1),
            );

            // COMBAT-POLISH — the arena-hazard rider on a landed power
            // attack, planned here (knockback destination when shoved, no
            // hazard on an already-killing blow) so its damage folds into
            // the fight-ended read, the HP/stamina write and the stats
            // below as part of THIS blow. Standard hazard geometry is
            // currently unreachable in a duel (see arenaHazards.ts), so
            // this is null in live play until that design call is made.
            const hazardHit = planHazardHit({
              isPowerAttack: actionType === 'power_attack',
              isShoved: shouldStagger,
              defender,
              attackerZ: attacker.position[2],
              rawDamage,
            });
            const hazardDamage = hazardHit?.damage ?? 0;
            const hazardStaminaDrain = hazardHit?.staminaDrain ?? 0;

            // CF-5 — the same subtraction the damage branch below applies, read
            // here so the resolution hold can know the fight ended on this blow.
            fightEnded = defender.health - rawDamage - hazardDamage <= 0;

            // CF-4 — the impact point and the cone's axis for this landed blow.
            // The fighters only ever separate along Z, so the axis is the sign of
            // that offset: the blow's own direction, from the attacker toward the
            // defender, which makes the spark spray read as away from the attacker.
            const impactPoint: [number, number, number] = [
              defender.position[0],
              defender.position[1] + 1.2,
              defender.position[2],
            ];
            const impactDir: [number, number, number] = [
              0,
              0,
              Math.sign(defender.position[2] - attacker.position[2]) || 1,
            ];

            if (isBlocked) {
              sounds.playBlock();
              if (!isActorPlayer) statsRef.current.perfectBlocks += 1;
              // CH-3a event stage — Fish-Scale Wall: whoever blocks recovers the
              // block's `onBlockStamina` (+6 for a Murmillo), clamped to maximum.
              const blockStamina = applyPalmaEvent(defenderMods.block, 'block').staminaAdd;
              if (blockStamina > 0) {
                if (isActorPlayer) {
                  setOpp((prev) => ({
                    ...prev,
                    stamina: Math.min(prev.stats.staminaMax, prev.stamina + blockStamina),
                  }));
                } else {
                  setPlayer((prev) => ({
                    ...prev,
                    stamina: Math.min(prev.stats.staminaMax, prev.stamina + blockStamina),
                  }));
                }
              }
              addLog(
                `${attackerLabel}'s strike was BLOCKED by ${defender.name}'s shield (-${rawDamage} HP)!`,
                'system'
              );
              spawnDamageText(`BLOCKED -${rawDamage}`, 'blocked', defender.position);
              if (isActorPlayer) notePlayerStrike('blocked');
              // REGULARS-1 — the Anvil's trigger: the opponent blocked a
              // player attack. Read into the hook's input on his next AI slot
              // and cleared there, so one block arms exactly one answer.
              if (isActorPlayer) oppBlockedPlayerAttackRef.current = true;
              // COMBAT-2 — the Riposte queue: the player blocked a power attack,
              // so their very next attack is a Riposte (+50%, cannot be evaded).
              // A blocked quick attack queues nothing (the safe poke is not
              // punishable); a dodged or missed power never reaches this branch;
              // a killing blow queues nothing — the fight is over.
              if (
                shouldQueueRiposte({
                  defenderIsPlayer: !isActorPlayer,
                  isBlocked,
                  isQuick,
                }) &&
                !fightEnded
              ) {
                setPlayer((prev) => ({ ...prev, riposteReady: true }));
                addLog(`${defender.name} turns the blow aside — ${RIPOSTE_READY_TEXT}`, 'player');
                spawnDamageText(RIPOSTE_READY_TEXT, 'crit', defender.position);
              }
              // CF-4 — a shield stops the blow: sparks, no dust.
              impactParticlesRef.current?.burst('spark', impactPoint, impactDir);
            } else {
              if (isCrit) {
                sounds.playHeavyImpact();
                // CF-3 — a critical blow is the crowd's cue, whoever landed it.
                sounds.playCrowdSwell();
                addLog(`CRITICAL BLOW! ${attackerLabel} struck ${defender.name} for ${rawDamage} DAMAGE!`, 'crit');
                // COMBAT-2 — a riposte crit names itself in the damage text.
                spawnDamageText(isRiposte ? `-${rawDamage} RIPOSTE CRIT!` : `-${rawDamage} CRIT!`, 'crit', defender.position);
                // CF-4 — a crit gets the larger spark burst plus the gold flakes,
                // in place of the plain sand dust.
                impactParticlesRef.current?.burst('crit', impactPoint, impactDir);
              } else {
                sounds.playSlash();
                // COMBAT-2 — a landed Riposte names itself in the log and the
                // damage text, so the punish reads as its own beat.
                addLog(
                  isRiposte
                    ? `RIPOSTE! ${attackerLabel} struck ${defender.name} for ${rawDamage} damage!`
                    : `${attackerLabel} struck ${defender.name} for ${rawDamage} damage.`,
                  isActorPlayer ? 'player' : 'opponent',
                );
                spawnDamageText(isRiposte ? `-${rawDamage} RIPOSTE!` : `-${rawDamage}`, 'damage', defender.position);
                // CF-4 — an unblocked, non-crit hit kicks up sand.
                impactParticlesRef.current?.burst('sand', impactPoint, impactDir);
              }
              if (isActorPlayer) notePlayerStrike('landed');
              // C-8.70B §SET-1 — the player's blade landed: one short buzz, on the
              // device's own haptics and only when the Vibration row is on.
              if (isActorPlayer) vibrate(HAPTIC_HIT_LANDED_MS);
            }

            // REGULARS-2 — the Wall's trigger: the player's attack landed
            // cleanly on him. This branch is only entered on a hit the roll
            // allowed and no evade or sidestep took, so not-blocked here IS
            // a clean landing — and a killing blow sets nothing, the fight
            // is over. Read into the hook's input on his next AI slot and
            // cleared there, so one clean hit arms exactly one brace.
            if (isActorPlayer && !isBlocked && !fightEnded) oppTookCleanHitRef.current = true;

            // ── D-2 — the pounce's own consequences ──────────────────────
            // The crouch is spent and its banner comes down; and if the beast
            // drew blood, the master's NEXT attack carries Blood-Scent. A blocked
            // pounce still draws blood (the formula floors a landed blow at 1), so
            // the palma's condition is "the pounce wounded", which this is.
            if (isBeastPounce) {
              // The banner and the spring's own line were written when the
              // pounce was dispatched (see the AI's `plan === 'pounce'` branch),
              // so an unanswered crouch can never outlive the leap. Only the
              // Master's Blood-Scent rides the blow itself.
              if (carriesBossPalma(opponentMods, 'blood_scent')) {
                bloodScentRef.current = true;
              }
            }

            // ── D-3 — THE PANOPLY CRACKS ──────────────────────────────────
            // A player POWER attack that LANDS — hit or blocked, both of which
            // this branch is — puts one crack on the first unbroken piece, in the
            // row's own order. A quick attack, a miss, an evade and a swing that
            // fell short never reach here, so they crack nothing.
            if (panoplyCfg && isActorPlayer && actionType === 'power_attack') {
              const cracked = crackPanoply(panoplyRef.current, panoplyCfg);
              commitPanoply(cracked.state);
              if (cracked.broken) {
                // PHASE2-FATECON-1 — Showman multiplies the break's hype gain.
                const fateBreakHype = Math.round(panoplyCfg.breakHype * fateBonuses.crowdHypeMultiplier);
                updateCrowdHype((prev) => Math.min(100, prev + fateBreakHype));
                addLog(cracked.words, 'player');
                if (cracked.humiliatedNow) addLog(PANOPLY_HUMILIATED_WORDS, 'crit');
              }
            }

            // COMBAT-POLISH — hazard rider presentation only; its damage and
            // stamina drain are applied inside the blow's own write below
            // (no stale-snapshot absolute write clobbering a block gain).
            if (hazardHit) {
              addLog(hazardHit.logMessage, 'system');
              spawnDamageText(`-${hazardHit.damage} HAZARD!`, 'crit', hazardHit.checkPosition);
              impactParticlesRef.current?.burst('spark', [hazardHit.checkPosition[0], hazardHit.checkPosition[1] + 1.2, hazardHit.checkPosition[2]]);
            }

            // Track stats
            if (isActorPlayer) {
              statsRef.current.hitsLanded += 1;
              statsRef.current.damageDealt += rawDamage + hazardDamage;
              // CH-3a event stage — First Palm of the Crowd adds its hype to a
              // crit (taunts and crits only, per its own descriptor).
              const critHype = applyPalmaEvent(playerMods.block, 'crit').hypeAdd;
              // PHASE2-FATECON-1 — Showman multiplies the hit's hype gain.
              const fateHitHype = Math.round((isCrit ? 18 + critHype : 8) * fateBonuses.crowdHypeMultiplier);
              updateCrowdHype((prev) => Math.min(100, prev + fateHitHype));
            } else {
              statsRef.current.damageTaken += rawDamage + hazardDamage;
              // Slice C-D — the class of the blow that landed, for the defeat
              // breakdown (the SAME point that records the damage; no new count
              // of the player's own attacks, which stays D-5's counter).
              if (isQuick) damageTakenByClassRef.current.quick += rawDamage;
              else damageTakenByClassRef.current.power += rawDamage + hazardDamage;
              // …and the signature mechanic, when THIS resolution was its landing.
              if (isTelegraphedHeavy || isCounterAttack) mechanicLandingsRef.current += 1;
            }

            // ── Impact feedback: hit-stop + screen shake ──────────────────
            // The same point that sets `hitFlashTimer` below — every outcome is
            // already known here, and none of it, nor any timer, is touched. A
            // blocked strike is the shortest hold; the boss's telegraphed overhead
            // smash the longest; a crit reads off the power attack that produced it.
            const freezeMs = isBlocked
              ? HIT_STOP_MS.blocked
              : isTelegraphedHeavy
              ? HIT_STOP_MS.telegraphedHeavy
              : isCrit
              ? HIT_STOP_MS.crit
              : isQuick
              // PHASE1-WEAPONFEEL — the quick/power hold is the ATTACKER's
              // weapon's own (brothers-aware: the acting brother's weapon,
              // via attackerWeapon). Blocked, telegraphed-heavy and crit
              // keep their priority above, exactly as before.
              ? getWeaponHitStopMs(attackerWeapon.type, true)
              : getWeaponHitStopMs(attackerWeapon.type, false);
            // COMBAT-5 — the player's own strikes scale with the blow they
            // landed; a blow the player RECEIVES now scales the same way, by
            // what hit them — blocked 0.10, telegraphed heavy 0.85, crit 0.70,
            // quick 0.25, power 0.45 (`receivedShakeTrauma`). Blocked wins
            // the priority, exactly as in the hit-stop chain above, so
            // blocking stays the answer to heavies.
            const trauma = isActorPlayer
              ? isCrit
                ? SHAKE_TRAUMA.crit
                : isQuick
                ? SHAKE_TRAUMA.quick
                : SHAKE_TRAUMA.power
              : receivedShakeTrauma({ isBlocked, isTelegraphedHeavy, isCrit, isQuick });
            impactRef.current.freezeUntil = performance.now() + freezeMs;
            impactRef.current.trauma = Math.min(1, impactRef.current.trauma + trauma);

            // Apply HP damage to defender + combo tracking (C-9)
            if (isActorPlayer) {
              setOpp((prev) => {
                const nextHp = Math.max(0, prev.health - rawDamage - hazardDamage);
                return {
                  ...prev,
                  health: nextHp,
                  // COMBAT-POLISH — hazard stamina drain rides this write,
                  // so a same-blow block stamina gain (queued above) stands.
                  ...(hazardStaminaDrain > 0
                    ? { stamina: Math.max(0, prev.stamina - hazardStaminaDrain) }
                    : {}),
                  action: nextHp <= 0 ? 'death' : 'hit',
                  hitFlashTimer: 0.3,
                  // CH-3a — the FIRST hit of a type resolved at full damage, so
                  // the type is recorded as taken only now (Mirror Drill).
                  ...(defenderMods.armaturaId === 'provocator'
                    ? { mirrorDrillTypes: recordHitType(prev.mirrorDrillTypes, isQuick) }
                    : {}),
                  // COMBAT-1 — the staggering blow: the victim reels for one
                  // turn and is knocked back 1.2 m away from the attacker. A
                  // killing blow staggers nothing.
                  ...(shouldStagger && nextHp > 0
                    ? {
                        staggeredTurns: STAGGER_TURNS_ON_LAND,
                        position: [
                          prev.position[0],
                          prev.position[1],
                          knockbackPositionZ(attacker.position[2], prev.position[2]),
                        ] as [number, number, number],
                      }
                    : {}),
                };
              });
              // Player's attack resolved: update combo based on outcome.
              // Not blocked → increment; blocked with chip damage → no change;
              // fully blocked (0 damage, never occurs due to Math.max(1,...))
              // → reset.
              if (!isBlocked) {
                setPlayer((prev) => ({ ...prev, comboCount: applyComboEvent(prev.comboCount, 'landed') }));
              } else if (rawDamage <= 0) {
                setPlayer((prev) => ({ ...prev, comboCount: applyComboEvent(prev.comboCount, 'fully_blocked') }));
              }
            } else {
              // Opponent damaged the player → reset player's combo.
              setPlayer((prev) => {
                const nextHp = Math.max(0, prev.health - rawDamage - hazardDamage);
                return {
                  ...prev,
                  health: nextHp,
                  // COMBAT-POLISH — hazard stamina drain rides this write,
                  // so a same-blow block stamina gain (queued above) stands.
                  ...(hazardStaminaDrain > 0
                    ? { stamina: Math.max(0, prev.stamina - hazardStaminaDrain) }
                    : {}),
                  action: nextHp <= 0 ? 'death' : 'hit',
                  hitFlashTimer: 0.3,
                  // CH-3a — Mirror Drill's ledger (see the setOpp branch above).
                  ...(defenderMods.armaturaId === 'provocator'
                    ? { mirrorDrillTypes: recordHitType(prev.mirrorDrillTypes, isQuick) }
                    : {}),
                  // COMBAT-1 — the staggering blow (see the setOpp branch above).
                  ...(shouldStagger && nextHp > 0
                    ? {
                        staggeredTurns: STAGGER_TURNS_ON_LAND,
                        position: [
                          prev.position[0],
                          prev.position[1],
                          knockbackPositionZ(attacker.position[2], prev.position[2]),
                        ] as [number, number, number],
                      }
                    : {}),
                  comboCount: applyComboEvent(prev.comboCount, 'player_damaged'),
                };
              });
            }

            // COMBAT-1 — the stagger announces itself: the tag on the victim and
            // one log line. A killing blow staggers nothing — `fightEnded` was
            // read on this blow, before the twin blades below.
            if (shouldStagger && !fightEnded) {
              // COMBAT-POLISH — say whether the knockback had room to read:
              // driven back a full step, or pinned where the clamps ate it.
              const pinned = isCorneredKnockback(attacker.position[2], defender.position[2]);
              addLog(
                pinned
                  ? `${defender.name} is STAGGERED — pinned against the arena's edge, nowhere to reel!`
                  : `${defender.name} is STAGGERED — driven back, reeling from the blow!`,
                'system',
              );
              spawnDamageText(pinned ? 'STAGGERED — PINNED!' : 'STAGGERED!', 'crit', defender.position);
            }

            // ── CH-3b — TWIN FANGS (dimachaerus) ─────────────────────────────
            // After a LANDED quick attack, one bonus strike follows at 50 % of
            // the weapon's light damage. It makes its OWN hit roll against the
            // same hit chance, costs no stamina, can never crit and can never
            // fork into another twin (`twinFangsApplies(..., true)` is false).
            if (twinFangsApplies(attackerMods.armaturaId, isQuick)) {
              const bonusHit = rollBonusStrike(hitPct);
              if (bonusHit) {
                // PHASE2-FATECON-2 — Shield Savant, same post-formula
                // reduction as the main blow above: the second blade at the
                // player is reduced, the player's own second blade is not.
                const bonusDamage = Math.round(
                  calculateAttackDamage(
                    twinFangsBaseDamage(attacker.loadout.weapon.damageLight),
                    attacker.stats.strength,
                    false,
                    defender.stats.defense,
                    isBlocked,
                    blockReduction,
                    rageMult,
                    // COMBAT-1 — the 15 Nov cut: body weight scales no combat damage.
                    traitMult,
                  ) * (!isActorPlayer ? fateBonuses.damageTakenMultiplier : 1),
                );

                // CF-5 — the second blade can be the killing blow.
                fightEnded = fightEnded || defender.health - rawDamage - hazardDamage - bonusDamage <= 0;
                sounds.playSlash();
                addLog(
                  `${attacker.name}'s second blade lands for ${bonusDamage} damage!`,
                  isActorPlayer ? 'player' : 'opponent',
                );
                spawnDamageText(`-${bonusDamage} TWIN!`, 'damage', defender.position);
                // The same light-attack animation, on a SHORTER hold.
                impactRef.current.freezeUntil = Math.max(
                  impactRef.current.freezeUntil,
                  performance.now() + HIT_STOP_MS.twin,
                );
                if (isActorPlayer) {
                  setOpp((prev) => {
                    const nextHp = Math.max(0, prev.health - bonusDamage);
                    return {
                      ...prev,
                      health: nextHp,
                      action: nextHp <= 0 ? 'death' : 'hit',
                      hitFlashTimer: 0.3,
                    };
                  });
                  statsRef.current.damageDealt += bonusDamage;
                  setPlayer((prev) => ({
                    ...prev,
                    comboCount: applyComboEvent(prev.comboCount, twinFangsComboEvent(true)),
                  }));
                  // PHASE2-FATECON-1 — Showman multiplies the twin-fangs hype gain.
                  const fateTwinHype = Math.round(TWIN_FANGS_LANDED_HYPE * fateBonuses.crowdHypeMultiplier);
                  updateCrowdHype((prev) => Math.min(100, prev + fateTwinHype));
                } else {
                  setPlayer((prev) => {
                    const nextHp = Math.max(0, prev.health - bonusDamage);
                    return {
                      ...prev,
                      health: nextHp,
                      action: nextHp <= 0 ? 'death' : 'hit',
                      hitFlashTimer: 0.3,
                      comboCount: applyComboEvent(prev.comboCount, 'player_damaged'),
                    };
                  });
                  statsRef.current.damageTaken += bonusDamage;
                  damageTakenByClassRef.current.quick += bonusDamage;
                }
              } else {
                sounds.playSlash();
                addLog(`${attacker.name}'s second blade whistles past.`, 'system');
                spawnDamageText('TWIN MISS!', 'dodge', defender.position);
                if (isActorPlayer) {
                  setPlayer((prev) => ({
                    ...prev,
                    comboCount: applyComboEvent(prev.comboCount, twinFangsComboEvent(false)),
                  }));
                }
              }
            }

            // ── TIER-8 — THE SECOND RISING ───────────────────────────────
            // The first blow that would kill Scaevola does not. The death
            // beat above played exactly as today — the damage numbers,
            // hit-stop and crowd all fired, and `fightEnded` read the death
            // hold — and the rise fires HERE, in the same synchronous
            // dispatch as the killing blow's own HP write, before any
            // victory write can run: the victory effect reads `opp.health`
            // after this commit, and the rise leaves it at 50 % of maximum,
            // so no victory is ever written for the first fatal blow. The
            // second fatal blow finds `risenRef` set and kills like any
            // boss. The death pose itself never renders — the batched write
            // below supersedes it with the hit reaction in the same commit —
            // which is the price of winning the race to the result flow.
            if (
              shouldSecondRise({
                bossMechanic: opponent.bossMechanic,
                isBoss: opponent.isBoss === true,
                isActorPlayer,
                risen: risenRef.current,
                fightEnded,
              })
            ) {
              risenRef.current = true;
              // The rise IS Scaevola's phase change, so the phase-announce
              // effect must not ALSO announce Phase II: latch it here.
              phaseAnnouncedRef.current = true;
              setOpp((prev) => ({
                ...prev,
                health: secondRisingHealth(prev.stats.healthMax),
                stamina: prev.stats.staminaMax,
                action: 'hit',
                isPhase2: true,
              }));
              // Slice C-D — the signature mechanic landed (it is the rise).
              mechanicLandingsRef.current += 1;
              addLog(`${opp.name} rises from the sand — ${SECOND_RISING_BANNER_TEXT}!`, 'crit');
              spawnDamageText(SECOND_RISING_BANNER_TEXT, 'crit', opp.position);
              // CF-6 — boss moment (bosses only): the arena FEELS the rise.
              if (bossPresentsMoment(opponent, 'second_rising')) {
                impactRef.current.trauma = Math.min(1, impactRef.current.trauma + SECOND_RISING_TRAUMA);
                sounds.playCrowdSwell();
                setBossVignettePulse(Date.now());
              }
            }

            // ── PHASE2-FATECON-2 — DEATH DEFIER ──────────────────────────
            // Once per bout, a fatal blow the PLAYER takes does not kill
            // them. Same site and same race as the Second Rising above:
            // this fires in the same synchronous dispatch as the killing
            // blow's own HP write, before any defeat write can run — the
            // defeat effect reads `player.health` after this commit, and
            // the defiance leaves it at 1 HP, so no defeat is ever written
            // for the first fatal blow. The second fatal blow finds
            // `deathDefiedRef` set and kills like any blow. The predicate
            // READS `fightEnded`, never recomputes it.
            if (
              shouldDeathDefy({
                ownsDeathDefier: fateBonuses.ownedCardIds.includes('death_defier'),
                isActorPlayer,
                deathDefied: deathDefiedRef.current,
                fightEnded,
              })
            ) {
              deathDefiedRef.current = true;
              setPlayer((prev) => ({
                ...prev,
                health: DEATH_DEFIER_SLIVER_HP,
                action: 'hit',
                hitFlashTimer: 0.3,
              }));
              addLog(`${defender.name} refuses the sand — ${DEATH_DEFIER_BANNER_TEXT}!`, 'crit');
              spawnDamageText(DEATH_DEFIER_BANNER_TEXT, 'crit', defender.position);
              sounds.playCrowdSwell();
            }
          } else {
            // MISSED
            sounds.playSlash();
            addLog(`${attackerLabel}'s attack MISSED!`, 'system');
            spawnDamageText('MISSED!', 'dodge', defender.position);
            // PHASE2-FATECON-2 — Opening Strike: the player's NEXT attack
            // deals more damage after the opponent misses. Set only when
            // the OPPONENT's attack missed, i.e. the player is the
            // defender (the player's own miss arms nothing).
            if (!isActorPlayer) afterOpponentMissedRef.current = true;
            // Player missed: reset combo (opponent miss does not affect player combo)
            if (isActorPlayer) {
              // CH-3a event stage — Phoenix Nerves: once per fight, a miss does
              // not reset the combo. The once-per-fight memory is this scene's.
              const comboShield = applyPalmaEvent(playerMods.block, 'miss').comboShield;
              if (comboShield && !comboShieldUsedRef.current) {
                comboShieldUsedRef.current = true;
                addLog(`${attacker.name}'s Phoenix Nerves hold the rhythm — the combo is kept.`, 'player');
              } else {
                setPlayer((prev) => ({ ...prev, comboCount: applyComboEvent(prev.comboCount, 'miss') }));
              }
            }
          }
        }
      }

      // 4. ANIMATION RESOLUTION & TURN TRANSITION (CF-5 — weight-scaled hold)
      // The hold is the ONLY thing this timer decides: every outcome above is
      // already resolved, and the callback below only resets the animations,
      // ticks the entangle and hands the turn over. See TURN_RESOLUTION_MS.
      turnResolutionTimerRef.current = setTimeout(() => {
        turnResolutionTimerRef.current = null;
        // Reset action animations back to idle
        if (isActorPlayer) {
          setPlayer((prev) => ({
            ...prev,
            action: 'idle',
            // Both isBlocking and isInvulnerable are intentionally NOT cleared
            // here: a block or dodge stance must survive into the opponent's
            // turn so the incoming attack can interact with it. Each is
            // consumed when the fighter next acts (pre-clear at the top of
            // executeCombatTurn). This mirrors the isInvulnerable lifecycle
            // and fixes the C-8.5 defect where shield_block was always
            // cleared before the opponent's attack could be blocked.
            // CH-3b — an entangle ticks down on the entangled fighter's OWN
            // action, AFTER it resolved, so the penalty above applied while it
            // was still live. At 0 the entangle is over (the crit rider with it).
            ...(isEntangled(prev.entangledTurns)
              ? { entangledTurns: decrementEntangle(prev.entangledTurns) }
              : {}),
          }));
        } else {
          setOpp((prev) => ({
            ...prev,
            action: 'idle',
            // isBlocking intentionally NOT cleared here — same lifecycle as
            // the player's block. Consumed via pre-clear at the top of
            // executeCombatTurn when the opponent next acts.
            // CH-3b — the same entangle tick as the player's branch.
            ...(isEntangled(prev.entangledTurns)
              ? { entangledTurns: decrementEntangle(prev.entangledTurns) }
              : {}),
          }));
        }

        setIsExecuting(false);
        setResolvedActionCount((count) => count + 1);

        // ── D-4 — THE EXCHANGE ENDS (the Crossing resolves here) ────────────
        // A dodge auto-misses the rear's flank and leaves the pair EXPOSED (their
        // next action is the recovery, said once); a block or an open answer
        // queues the flank strike through the standard quick-attack pipeline. The
        // flank takes the pair's NEXT slot, so the turn is not handed back until
        // it has landed.
        let flankPending = false;
        if (brothersCfg && !isActorPlayer) {
          if (isFlankStrike) {
            // The flank was the exchange's last strike; the Crossing's leader led
            // the slot, so the next ordinary slot belongs to the rear brother.
            commitBrothers(completeBrothersSlot(brothersRef.current, 'front'));
          } else {
            const answer = crossingAnswerRef.current;
            if (answer) {
              crossingAnswerRef.current = null;
              const resolved = resolveCrossingAnswer(brothersRef.current, answer);
              commitBrothers(resolved.state);
              if (resolved.words) addLog(resolved.words, 'crit');
              if (resolved.flank === 'resolves') {
                flankPending = true;
                flankStrikeRef.current = true;
              } else {
                spawnDamageText('EXPOSED!', 'dodge', opp.position);
              }
            }
            if (!flankPending) {
              commitBrothers(completeBrothersSlot(brothersRef.current, brothersActor ?? 'front'));
            }
          }
        }

        // Check match end
        if (opp.health <= 0 || player.health <= 0) {
          return;
        }

        // Toggle turn — a completed opponent action opens the player's next turn.
        // D-4 — the pair's flank strike is still coming, so the pair keeps it.
        // COMBAT-1 — an out-of-range swing consumed no turn (see the flag set in
        // the out-of-range branch): the turn stays with the attacker, who may
        // act again — advance, or strike once in reach.
        if (flankPending) return;
        if (outOfRangeWhiff) return;
        if (!isActorPlayer) setPlayerTurnCount((count) => count + 1);
        setIsPlayerTurn(!isActorPlayer);
      // PHASE1-WEAPONFEEL — the resolution timer's fifth argument is the
      // acting fighter's live weapon (brothers-aware: the acting brother's
      // weapon, via attackerWeapon); it sets the attack hold inside the
      // resolver, while other actions keep their shipped weight.
      // PHASE2-FATECON-2 — the fourth argument multiplies the weight
      // recovery by the Fate factor (Quick Recovery); the clamp [0.85,
      // 1.15] inside the resolver stays as-is and eats ~0.95 points at
      // the extreme (lightest fighter, 3 stacks: 0.8405 → 0.85).
      }, turnResolutionMs(
        actionType,
        fightEnded,
        boutMode,
        isActorPlayer ? playerWeightProfile.recoveryMultiplier * fateBonuses.attackRecoveryMultiplier : 1,
        attackerWeapon.type,
      ));
    },
    [
      isExecuting,
      player,
      opp,
      addLog,
      spawnDamageText,
      updateCrowdHype,
      dismissBeat,
      notePlayerStrike,
      falseTelegraphCfg,
      commitFalseTelegraph,
      panoplyCfg,
      playerWeightProfile,
      fateBonuses,
      commitPanoply,
      brothersCfg,
      commitBrothers,
      beastCfg,
      commitBeast,
      commitLongMemory,
      opponent,
      opponentMods,
      playerMods,
      boutMode,
    ]
  );

  // Keep the latest dispatcher available to the pre-impact timer without
  // capturing a stale render or creating a self-referential callback dependency.
  executeCombatTurnRef.current = executeCombatTurn;

  // OPPONENT AI TURN STRATEGY ENGINE
  useEffect(() => {
    if (isPlayerTurn || isExecuting || isMatchOver.current || opp.health <= 0) return;

    // CF-5 — the opponent's think time (aiTurnDelayMs): 750 ms as it has always
    // been, except on the turn that follows a resolved telegraphed heavy, where
    // the fight's heaviest beat gets 900 ms. The marker is read here and cleared
    // as this turn is taken, so the turn after it is back to 750.
    const aiDelayMs = aiTurnDelayMs(telegraphAftermathRef.current);

    const aiTimer = setTimeout(() => {
      aiTurnTimerRef.current = null;
      if (isMatchOver.current) return;
      telegraphAftermathRef.current = false;
      const dist = Math.abs(player.position[2] - opp.position[2]);

      // COMBAT-1 — a staggered fighter recovers instead of choosing an action:
      // the forced recovery turn, through the same `recover` branch the player
      // takes. The flank is the tail of the previous exchange, so it still
      // resolves; every other slot is lost to the recovery, and the flag
      // clears in the branch itself. No change to the tactical ladder below —
      // a staggered fighter never reaches it.
      if (!flankStrikeRef.current && isStaggered(opp.staggeredTurns)) {
        executeCombatTurn('opponent', 'recover');
        return;
      }

      // ── D-4 — THE COTTA PAIR'S SLOT, PLANNED ONCE ────────────────────────
      // One slot, planned in the pure module: alternation, the Crossing's
      // cadence, the Exposed recovery. The callback runs exactly once per turn
      // (the effect clears and reschedules this timer on every re-render), so the
      // pair's slot counter cannot double-count.
      let brothersPlan: BrothersSlotKind | null = null;
      let brothersSlotActor: BrothersRole | null = null;
      // The flank strike is part of the Crossing's OWN exchange, not a slot of its
      // own, so it must not advance the pair's cadence counter (or plan a second
      // Crossing on top of the one it is finishing).
      if (brothersCfg && !flankStrikeRef.current) {
        const planned = planBrothersSlot(brothersRef.current, brothersCfg, {
          frontEntangled: isEntangled(opp.entangledTurns),
          pendingHeavy: pendingHeavyAttackRef.current,
          inRange: dist <= getWeaponRange(brotherWeapon(brothersCfg, 'front')),
        });
        commitBrothers(planned.state);
        brothersPlan = planned.plan;
        brothersSlotActor = planned.actor;
        brothersActorRef.current = planned.actor;
      }

      // D-4 — the slot's weapon is the ACTING brother's published one: reach,
      // stamina and base damage all follow the man who is fighting.
      const slotWeapon =
        brothersCfg && brothersSlotActor ? brotherWeapon(brothersCfg, brothersSlotActor) : opp.loadout.weapon;
      const effectiveRange = getWeaponRange(slotWeapon);
      // COMBAT-AUDIT — the AI gates on the costs resolution actually
      // charges, power-attack discount included (secutor doctrina, Heavy
      // Hand). Gating on the raw row cost let a regular whose stamina sat
      // between the discounted and raw heavy cost throw that heavy
      // unannounced, breaking the never-a-silent-heavy rule.
      const oppLightCost = staminaCostWithModifiers(
        getStaminaCost(slotWeapon, true),
        true,
        opponentMods,
      );
      const oppHeavyCost = staminaCostWithModifiers(
        getStaminaCost(slotWeapon, false),
        false,
        opponentMods,
      );

      // ── D-4 — THE PAIR'S FOUR SLOT KINDS ─────────────────────────────────
      if (brothersCfg) {
        // The rear brother's flank strike: the trap's second blade, answered by
        // the SAME quick-attack pipeline (range, hit roll, block, damage), with
        // Gaius's published weapon read at the resolution.
        if (flankStrikeRef.current) {
          brothersActorRef.current = 'rear';
          executeCombatTurn('opponent', 'quick_attack');
          return;
        }
        if (brothersPlan === 'crossing-resolution') {
          pendingHeavyAttackRef.current = false;
          setOpp((prev) => ({ ...prev, telegraphText: undefined }));
          telegraphLandingRef.current = true;
          telegraphAftermathRef.current = true;
          crossingHeavyRef.current = true;
          brothersActorRef.current = 'front';
          executeCombatTurn('opponent', 'power_attack');
          return;
        }
        if (brothersPlan === 'crossing') {
          brothersActorRef.current = 'front';
          executeCombatTurn('opponent', 'telegraph');
          return;
        }
        if (brothersPlan === 'recovery') {
          executeCombatTurn('opponent', 'brothers_recovery');
          return;
        }
      }

      // Resolve pending heavy-attack telegraph (Goliath). The attack
      // was announced on the previous AI turn; the player has since
      // taken their turn. Clear the telegraph warning and resolve
      // through the standard power_attack pipeline so damage, dodge,
      // and block all use existing code paths.
      //
      // The player's block (if they chose shield_block as their
      // response) persists through the turn-end cleanup (C-8.5 fix):
      // isBlocking is no longer cleared at turn end, so it is active
      // during this power_attack and applies the existing block
      // reduction via calculateAttackDamage. The block is consumed by
      // the pre-clear at the top of executeCombatTurn when the player
      // next acts — no explicit clear is needed here.
      // D-3 — VARRO'S ANNOUNCED HEAVY IS ANSWERED. The wind-up was rolled when
      // it was announced; here it resolves as what it really was: a feint is a
      // QUICK attack through the standard pipeline (quick hit profile, quick
      // damage, quick stamina), a true heavy is the normal power attack. The
      // telegraph's own duration is untouched either way — the player was given
      // the same full turn for both, which is the only honest way to lie.
      if (opponent.bossMechanic === 'false_telegraph' && pendingHeavyAttackRef.current) {
        const kind = falseTelegraphRef.current.kind ?? 'true';
        pendingHeavyAttackRef.current = false;
        pendingTellKindRef.current = kind;
        setOpp((prev) => ({ ...prev, telegraphText: undefined }));
        // The longest hit-stop belongs to a real overhead smash, never a feint.
        if (kind === 'true') telegraphLandingRef.current = true;
        telegraphAftermathRef.current = true;
        executeCombatTurn('opponent', falseTelegraphAction(kind));
        return;
      }

      if (opponent.bossMechanic === 'heavy_telegraph' && pendingHeavyAttackRef.current) {
        pendingHeavyAttackRef.current = false;
        setOpp((prev) => ({ ...prev, telegraphText: undefined }));
        // Slice C-D — Goliath's Phase-2 chain is armed HERE, on the landing: the
        // FIRST heavy of a burst queues one more (announced on his next slot, at
        // the same full hold); the chained heavy closes the burst, so it can
        // never run on. Phase 1's chain count is 1, so nothing is set there.
        const chainHeavies = bossChainHeavies(opponent, opp.health, opp.stats.healthMax);
        if (chainHeavies > 1) {
          if (chainedHeavyArmedRef.current) {
            chainedHeavyArmedRef.current = false;
          } else {
            chainedHeavyPendingRef.current = true;
          }
        }
        // Mark THIS resolution as the wind-up's landing, so it takes the longest
        // hit-stop. Cleared by executeCombatTurn as it resolves.
        telegraphLandingRef.current = true;
        // CF-5 — and mark the fight's heaviest beat as resolved, so the AI's next
        // turn waits aiTurnDelayMs' longer 900 ms (see that helper).
        telegraphAftermathRef.current = true;
        executeCombatTurn('opponent', 'power_attack');
        return;
      }

      // COMBAT-3 — RESOLVE A REGULAR'S ANNOUNCED HEAVY. A regular opponent
      // announced a power attack on the previous AI turn; the player has since
      // taken their turn. It resolves through the standard power_attack pipeline
      // exactly like Goliath's — same longest hit-stop, same 900 ms aftermath —
      // and slice 1's fair-range rule decides the whiff: a player who retreated
      // out of reach is not hit and the turn is not consumed, so retreating out
      // of a telegraph is a valid answer. The banner comes down here, whatever
      // the blow then becomes. (A staggered regular never reaches this branch:
      // the forced recovery at the top of the effect runs first, and the
      // pending heavy waits one more turn — the banner stays up, so the
      // promised blow is delayed, never silently cancelled.)
      if (opponent.isBoss !== true && pendingHeavyAttackRef.current) {
        pendingHeavyAttackRef.current = false;
        setOpp((prev) => ({ ...prev, telegraphText: undefined }));
        telegraphLandingRef.current = true;
        telegraphAftermathRef.current = true;
        executeCombatTurn('opponent', 'power_attack');
        return;
      }

      // ── C-8.70C Slice C-D — GOLIATH'S CHAINED HEAVY (Phase 2) ────────────
      // The queued second heavy is ANNOUNCED like the first: a `telegraph` slot,
      // so it is answered with the same full hold (never shortened, and the
      // charter floor applies at that point of use). Out of reach or spent, the
      // chain simply lapses into his normal slot.
      if (
        opponent.bossMechanic === 'heavy_telegraph' &&
        chainedHeavyPendingRef.current &&
        !pendingHeavyAttackRef.current
      ) {
        chainedHeavyPendingRef.current = false;
        if (dist <= effectiveRange && opp.stamina >= oppHeavyCost) {
          chainedHeavyArmedRef.current = true;
          executeCombatTurn('opponent', 'telegraph');
          return;
        }
      }

      // Reuse the existing dispatcher without changing the ordinary action-stage inventory.
      const runCounterTurn = executeCombatTurn;

      // Resolve pending counterattack (Valéria counter_dodge). The
      // counter was queued when Valéria evaded a player attack on the
      // previous turn. Clear the ref before resolving so it cannot fire
      // twice, then resolve through the standard quick_attack pipeline
      // — reusing all existing range, stamina, block, invulnerability,
      // and damage logic.
      if (opponent.bossMechanic === 'counter_dodge' && pendingCounterRef.current) {
        // Slice C-D — her counter WINDOW. Phase 1's window is 0, so the counter
        // resolves on her very next turn whatever the range: today, exactly. In
        // Phase 2 the armed counter waits up to her published number of turns for
        // the player to come back into her reach, spending one turn per slot, and
        // lapses when the window closes. Its damage source is still her own quick
        // attack — no new damage type.
        const counterWindow = bossCounterWindowTurns(opponent, opp.health, opp.stats.healthMax);
        if (counterWindow > 0 && dist > effectiveRange && counterWindowLeftRef.current > 1) {
          counterWindowLeftRef.current -= 1;
          // She holds it and takes her normal slot (advance / taunt at distance).
        } else {
          const counterStep = nextCounterWindupStep(
            pendingCounterRef.current,
            pendingCounterWindupRef.current,
          );
          if (counterStep === 'announce') {
            // Reuse the established boss-telegraph turn: the player receives a
            // complete action window to guard, dodge or reposition before impact.
            pendingCounterWindupRef.current = true;
            runCounterTurn('opponent', 'telegraph');
            return;
          }
          if (counterStep === 'resolve') {
            pendingCounterRef.current = false;
            pendingCounterWindupRef.current = false;
            pendingHeavyAttackRef.current = false;
            counterWindowLeftRef.current = 0;
            setOpp((prev) => ({ ...prev, telegraphText: undefined }));
            // CH-4 — Viper's Patience: mark THIS resolution as the counterattack,
            // so its +20 % lands here and nowhere else. Damage, range, stamina,
            // block and dodge remain in the ordinary quick-attack pipeline.
            counterStrikeRef.current = true;
            // This remains a quick strike: do not apply the heavy-landing hit-stop.
            executeCombatTurn('opponent', 'quick_attack');
            return;
          }
        }
      }

      // ── D-2 BEAST HUNT — THE BEAST RIDES THE BOSS'S OWN ACTION SLOT ──────
      // Every third slot the beast crouches INSTEAD of Marcellin striking, and the
      // slot after a live crouch is the pounce. No second timer, no new pipeline
      // stage: the crouch is an action this same function resolves and the pounce
      // is an ordinary attack whose attacker numbers come from the beast's row.
      if (beastCfg) {
        const opened = openBossSlot(beastRef.current);
        const plan = planBeastSlot(opened, beastCfg);
        if (plan === 'pounce') {
          commitBeast(beastPounces(opened));
          beastPounceRef.current = true;
          // D-2 — the crouch's banner comes down as the spring leaves the
          // ground, whatever the blow then becomes: a landed pounce, an evade, a
          // miss or a leap that falls short. Clearing it only on a landed blow
          // left "FERRUM CROUCHES" standing over a beast that was no longer
          // crouched, until the next crouch or a strike at it reset the banner.
          setOpp((prev) => ({ ...prev, telegraphText: undefined }));
          addLog(`${beastCfg.name} springs out of the crouch!`, 'opponent');
          executeCombatTurn(
            'opponent',
            beastCfg.hitProfile === 'power' ? 'power_attack' : 'quick_attack',
          );
          return;
        }
        if (plan === 'crouch') {
          commitBeast(beastCrouches(opened));
          executeCombatTurn('opponent', 'beast_crouch');
          return;
        }
        if (plan === 'skip') {
          commitBeast(beastSkipsCadence(opened));
          addLog(`${beastCfg.name} thrashes in the net — it cannot gather itself to spring.`, 'system');
          // The master takes the slot himself, through the standard ladder below.
        } else {
          commitBeast(opened);
        }
      }

      // D-3 — Gnaeus's LIVE profile: the crest's shout while it shines, the
      // facing's guard while it shines, and Humiliated's permanent shift once
      // every piece is broken. Every other opponent reads its row values exactly
      // as the shipped call below has always read them.
      // D-4 — a brother chooses with HIS published aggression and blockChance
      // (plus the Oath's shift once he is the survivor); every other row reads
      // its own values exactly as it always has.
      // C-8.70C — the mode's profile sharpness, read ONCE per slot and applied
      // to whichever profile the AI actually chooses with. On Sand the delta is
      // exactly 0, so every branch below is the shipped value.
      const modeSteel = steelDeltaFor(boutMode);
      const brotherAggressionForSlot = (slot: 'front' | 'rear'): number =>
        clampBoutProfileValue(
          brotherAggression(brothersCfg!, brothersRef.current, slot) + modeSteel.aggression,
        );
      const brotherBlockForSlot = (slot: 'front' | 'rear'): number =>
        clampBoutProfileValue(
          brotherBlockChance(brothersCfg!, slot) + modeSteel.blockChance,
        );
      // ── C-8.70C Slice C-D — THE BOSS'S PHASE-2 PROFILE (Ignis) ───────────
      // In Phase 2 a `phase_weapon_switch` boss chooses with the row its phase
      // publishes, composed with the mode's own Steel delta exactly as his row is.
      // Every other boss, and his own Phase 1, answers `null`, so the shipped
      // `modeProfile` stands unchanged.
      // TIER-8 — the same shape for Scaevola, gated on the risen ref instead of
      // HP: `bossSecondRisingProfileFor` answers `null` until the rise, so the
      // `??` below can never promote an unrisen Scaevola to his risen row.
      const phaseProfile =
        bossPhaseProfileFor(opponent, opp.health, opp.stats.healthMax, boutMode) ??
        bossSecondRisingProfileFor(opponent, risenRef.current, boutMode);
      // A phase-2 profile is composed with the mode's delta already; it is the
      // base the bout is actually fought on.
      const baseAggression = phaseProfile
        ? clampBoutProfileValue(phaseProfile.aggression)
        : boutProfile.aggression;
      const baseBlockChance = phaseProfile
        ? clampBoutProfileValue(phaseProfile.blockChance)
        : boutProfile.blockChance;
      let aiAggression =
        brothersCfg && brothersSlotActor
          ? brotherAggressionForSlot(brothersSlotActor)
          : panoplyCfg
          ? panoplyAggression(baseAggression, panoplyCfg, panoplyRef.current)
          : baseAggression;
      // D-5 — Hermas chooses with his LIVE blockChance: the row's (mode-composed)
      // value plus whatever his adaptations have already done to it. Every other
      // row reads its own published value, sharpened by the mode exactly as the
      // card promised.
      const aiBlockChance =
        brothersCfg && brothersSlotActor
          ? brotherBlockForSlot(brothersSlotActor)
          : panoplyCfg
          ? panoplyBlockChance(baseBlockChance, panoplyCfg, panoplyRef.current)
          : longMemoryCfg
          ? longMemoryBlockChance(longMemoryCfg, longMemoryBase, longMemoryRef.current)
          : baseBlockChance;

      // C-8.70C — THE CROWD EMBOLDENS THE OPPONENT, AS AN INPUT. The shift is
      // folded into the aggression VALUE the existing chooser is handed — never
      // into its selection math, and never into `combatCalculations.ts`. Below
      // the threshold the shift is 0 and this is a no-op, so every pre-existing
      // behaviour is byte-identical.
      const emboldenShift = crowdEmboldenShift(crowdHypeRef.current, CROWD_CONFIG);
      if (emboldenShift > 0) {
        aiAggression = crowdEmboldenedAggression(aiAggression, crowdHypeRef.current, CROWD_CONFIG);
      }

      let chosenAction: CombatActionType = 'quick_attack';
      // AI-1 — true only when the ladder below reaches its standard draw
      // (branch 6); the situational read refines that draw and no other.
      let fromStandardDraw = false;

      if (dist > effectiveRange) {
        // Distance is large: Advance or Taunt
        chosenAction = chooseAIOutOfRangeAction();
      } else {
        // Inside strike range: Evaluate tactical options
        // CH-3b — a retiarius throws the net BEFORE the standard tactical ladder:
        // once per fight, while its net is still in hand and the player is not
        // already entangled. The armatura comes from the opponent's own resolved
        // block, so no selection is duplicated here.
        if (
          shouldAICastNet({
            armaturaId: opponentMods.armaturaId,
            netAvailable: opp.netAvailable,
            playerEntangled: isEntangled(player.entangledTurns),
          })
        ) {
          chosenAction = 'cast_net';
        } else if (player.isBlocking) {
          // Player is guarding: AI uses Power Attack or Taunt
          const r = Math.random();
          chosenAction = r < 0.45 ? 'power_attack' : r < 0.75 ? 'taunt' : 'shield_block';
        } else if (opp.stamina < oppLightCost) {
          // Low AI stamina: Rest or Shield Block
          chosenAction = Math.random() < 0.6 ? 'shield_block' : 'rest';
        } else if (player.health < 25) {
          // Player low HP: Finish with Quick Attack
          chosenAction = Math.random() < 0.7 ? 'quick_attack' : 'power_attack';
        } else {
          fromStandardDraw = true;
          // Standard combat: use the opponent's configured aggression and
          // blockChance to determine the action. See chooseAIStandardAction
          // in combatCalculations.ts for the full probability model. When
          // either value is missing or invalid, the function falls back to
          // the original hardcoded probabilities (46% quick, 26% power, 18%
          // block, 10% dodge).
          // D-2 — MASTER ALONE. With the beast gone Marcellin's aggression rises
          // by his row's own authored shift for the rest of the duel. With the
          // beast still at his side the standard call is exactly the one it was.
          chosenAction =
            beastCfg && beastRef.current.pose === 'fled'
              ? chooseAIStandardAction(
                  crowdEmboldenedAggression(
                    masterAloneAggression(baseAggression, beastCfg.masterAloneAggressionBonus),
                    crowdHypeRef.current,
                    CROWD_CONFIG,
                  ),
                  aiBlockChance,
                )
              : // C-8.70C — an emboldened opponent, or a STEEL/INVICTUS profile,
                // is a LIVE profile like the panoply's or Hermas's, so it takes
                // the named read that already carries the shift. On Sand with a
                // cold crowd this condition is false and a standard row keeps its
                // own published values byte-identically.
              panoplyCfg || longMemoryCfg || emboldenShift > 0 || boutMode !== DEFAULT_BOUT_MODE
              ? chooseAIStandardAction(aiAggression, aiBlockChance)
              : chooseAIStandardAction(opponent.aggression, opponent.blockChance);
        }
      }

      // REGULARS-1 — the one regular-behavior hook. It runs AFTER the tactical
      // ladder resolves `chosenAction` and BEFORE the telegraph overrides
      // below, so a behavior-chosen power is announced exactly like a
      // ladder-chosen one (the `shouldAnnounceRegularPower` branch) and no
      // behavior can ever throw a silent heavy. The blocked and clean-hit
      // markers are read into the input and cleared here — this slot consumes
      // them, so one block arms exactly one answer and one clean hit arms
      // exactly one brace, and a recovery or telegraph-resolution turn
      // (which returns before the ladder) never consumes them.
      const blockedPlayerAttack = oppBlockedPlayerAttackRef.current;
      oppBlockedPlayerAttackRef.current = false;
      const tookCleanHit = oppTookCleanHitRef.current;
      oppTookCleanHitRef.current = false;
      const behaviorAction = applyRegularBehavior({
        behavior: opponent.regularBehavior,
        isBoss: opponent.isBoss === true,
        playerBlocking: player.isBlocking,
        playerEntangled: isEntangled(player.entangledTurns),
        inRange: dist <= effectiveRange,
        oppPositionZ: opp.position[2],
        lastAction: oppLastActionRef.current,
        blockedPlayerAttack,
        distanceM: dist,
        reachM: effectiveRange,
        tookCleanHit,
        stamina: opp.stamina,
        lightCost: oppLightCost,
        heavyCost: oppHeavyCost,
        aggression: aiAggression,
        blockChance: aiBlockChance,
      });
      if (behaviorAction !== null) {
        chosenAction = behaviorAction;
      }

      // AI-1 — the situational read. It runs AFTER the identity hook and
      // BEFORE the telegraph overrides below, so a hook-chosen power is
      // announced exactly like a ladder-chosen one and no read can ever
      // throw a silent heavy. It only refines the ladder's standard draw:
      // every named tactical branch, and any identity behavior, stands.
      // Two fight-state facts the ladder never reads — the player's stamina
      // (press the exhausted) and the opponent's own HP (the wounded
      // gamble) — for every opponent, bosses included.
      const situationalAction = applyAISituationalRead({
        fromStandardDraw,
        behaviorAction,
        inRange: dist <= effectiveRange,
        playerStamina: player.stamina,
        playerQuickCost: staminaCostWithModifiers(
          getStaminaCost(player.loadout.weapon, true),
          true,
          playerMods,
          playerWeightProfile.staminaCostMultiplier,
        ),
        oppHealth: opp.health,
        oppHealthMax: opp.stats.healthMax,
        stamina: opp.stamina,
        lightCost: oppLightCost,
        heavyCost: oppHeavyCost,
      });
      if (situationalAction !== null) {
        chosenAction = situationalAction;
      }

      // Goliath heavy-attack telegraph: occasionally announce a heavy
      // attack instead of the chosen action. Only when in strike range,
      // with enough stamina for the follow-up power attack (22 SP), and
      // no pending telegraph already queued. ~30% rate keeps the boss
      // threatening without making every turn a telegraph.
      // Slice C-D — the rate is the phase's DATA (`telegraphChance`), which is
      // today's 0.30 in both phases; it is 0 for everything without a ladder.
      const telegraphChance = bossTelegraphChance(opponent, opp.health, opp.stats.healthMax);
      if (
        telegraphChance > 0 &&
        !pendingHeavyAttackRef.current &&
        !chainedHeavyPendingRef.current &&
        dist <= effectiveRange &&
        opp.stamina >= oppHeavyCost &&
        Math.random() < telegraphChance
      ) {
        chosenAction = 'telegraph';
      }

      // D-3 — VARRO NEVER THROWS A HEAVY SILENTLY. A heavy he chooses is
      // announced instead, because the wind-up is where the tell lives; the
      // announce itself spends the turn exactly as Goliath's does, and the
      // resolution above dispatches the quick or the power its roll decided.
      if (
        falseTelegraphCfg &&
        chosenAction === 'power_attack' &&
        !pendingHeavyAttackRef.current &&
        dist <= effectiveRange &&
        opp.stamina >= oppHeavyCost
      ) {
        chosenAction = 'telegraph';
      }

      // COMBAT-3 — REGULARS ANNOUNCE THEIR POWER. A regular opponent's chosen
      // power attack is announced instead of thrown silently: the `telegraph`
      // action posts the same banner, glow and 1450 ms hold a boss heavy gets,
      // and the blow lands on the next AI turn through the resolution branch
      // above. Quick attacks stay hidden and resolve as they always have. The
      // choice itself is the tell — there is no telegraph rate for regulars.
      //
      // FEET TELL (deliberate): the feet tell is Varro's feint cue — `light`
      // vs `planted` distinguishes a lie from a true heavy — and a regular's
      // announced heavy is always true, so there is nothing for feet to
      // distinguish; `planted` is the identity transform, so no feetTell is
      // passed for regulars. Banner + 2 Hz pulse carry the tell.
      if (
        shouldAnnounceRegularPower({
          isBoss: opponent.isBoss,
          chosenAction,
          pendingHeavy: pendingHeavyAttackRef.current,
          inRange: dist <= effectiveRange,
          stamina: opp.stamina,
          heavyCost: oppHeavyCost,
        })
      ) {
        chosenAction = 'telegraph';
      }

      // COMBAT-AUDIT — the ladder's final affordability guard: no branch
      // (player-blocking, standard draw, low-player-HP finish) may hand
      // back an attack the fighter cannot pay for. A downgraded heavy is
      // said out loud, so the player reads the winded fighter instead of
      // wondering where the announced blow went.
      const affordableAction = affordableAIAction(
        chosenAction,
        opp.stamina,
        oppLightCost,
        oppHeavyCost,
      );
      if (affordableAction !== chosenAction) {
        addLog(
          affordableAction === 'quick_attack'
            ? `${opp.name} is too winded for a heavy blow and settles for a quick strike.`
            : `${opp.name} is too winded to strike and braces instead.`,
          'opponent',
        );
        chosenAction = affordableAction;
      }

      executeCombatTurn('opponent', chosenAction);
    }, aiDelayMs);
    aiTurnTimerRef.current = aiTimer;

    return () => {
      clearTimeout(aiTimer);
      if (aiTurnTimerRef.current === aiTimer) aiTurnTimerRef.current = null;
    };
  }, [
    isPlayerTurn,
    isExecuting,
    player,
    opp,
    executeCombatTurn,
    beastCfg,
    commitBeast,
    addLog,
    falseTelegraphCfg,
    panoplyCfg,
    brothersCfg,
    commitBrothers,
    longMemoryCfg,
    longMemoryBase,
    boutProfile,
    boutMode,
    opponent,
    opponentMods,
    playerMods,
    playerWeightProfile,
  ]);

  // COMBAT-1 — THE PLAYER'S FORCED RECOVERY TURN. When the player's turn
  // arrives with the stagger flag set, they take no action: the recovery
  // resolves through the standard pipeline (the `recover` branch) and the
  // turn passes back. The dispatch clears the flag and sets isExecuting, so
  // the effect cannot refire for the same stagger; the panel is disabled
  // while staggered, so no input can intervene. The short delay lets the
  // RECOVERING tag and banner read before the beat resolves.
  useEffect(() => {
    if (!isPlayerTurn || isExecuting || isMatchOver.current || player.health <= 0) return;
    if (!isStaggered(player.staggeredTurns)) return;
    const recoveryTimer = setTimeout(() => {
      if (isMatchOver.current) return;
      executeCombatTurnRef.current?.('player', 'recover', 'master', false);
    }, 900);
    return () => clearTimeout(recoveryTimer);
  }, [isPlayerTurn, isExecuting, player.staggeredTurns, player.health]);

  // ── D-5 — HERMAS READS THE MIX (66 %, then 33 %) ───────────────────────────
  // The HP crossing is only WHEN he looks; WHAT he reads is the player's own
  // offensive mix from the live counter, and nothing else — never his HP, the
  // clock or a roll. Each threshold fires once (`reads` records them), and the
  // read is deferred while his announced heavy is still standing so his numbers
  // can never change in the middle of a wind-up the player is answering; the
  // effect re-runs the moment that banner clears. A read on the killing blow is
  // skipped: the bout is over (and the victory effect is about to run).
  useEffect(() => {
    if (!longMemoryCfg || isMatchOver.current) return;
    if (opp.health <= 0) return;
    if (opp.telegraphText || pendingHeavyAttackRef.current) return;
    const due = dueLongMemoryReads(
      longMemoryCfg,
      longMemoryRef.current,
      opp.health,
      opp.stats.healthMax,
    );
    if (due.length === 0) return;
    let state = longMemoryRef.current;
    for (const threshold of due) {
      const read = applyLongMemoryRead(longMemoryCfg, longMemoryBase, state, threshold);
      state = read.state;
      if (read.adaptation.words) {
        addLog(read.adaptation.words, 'opponent');
        spawnDamageText('HE HAS READ YOU', 'crit', opp.position);
      }
    }
    commitLongMemory(state);
  }, [
    opp.health,
    opp.telegraphText,
    opp.stats.healthMax,
    longMemoryCfg,
    longMemoryBase,
    addLog,
    spawnDamageText,
    commitLongMemory,
    opp.position,
  ]);

  // Check victory / defeat conditions
  useEffect(() => {
    if (isMatchOver.current) return;

    if (opp.health <= 0) {
      isMatchOver.current = true;
      pendingHeavyAttackRef.current = false;
      pendingCounterRef.current = false;
      pendingCounterWindupRef.current = false;
      oppLastActionRef.current = null;
      oppBlockedPlayerAttackRef.current = false;
      oppTookCleanHitRef.current = false;
      risenRef.current = false;
      // PHASE2-FATECON-2 — the Fate flags and the once-per-bout latch
      // reset with the other duel refs.
      afterOpponentMissedRef.current = false;
      afterSuccessfulDodgeRef.current = false;
      deathDefiedRef.current = false;
      setOpp((prev) => ({ ...prev, telegraphText: undefined }));
      // Pitch A6 — Director ruling R-MARGIN: the WINNER's remaining health, read
      // HERE from the player's live HP exactly as `lowestHealthFraction` is (a
      // reading of the fight, never read by a combat formula). It rides the
      // in-memory statistics object to the victory card and is never saved.
      statsRef.current.winnerHealthFraction = winnerHealthFraction(
        player.health,
        player.stats.healthMax,
      );
      sounds.playVictory();
      addLog(`VICTORY! ${player.name} has vanquished ${opp.name}!`, 'crit');
      // The purse the crowd actually pays for this fight: the opponent's own
      // bounty — multiplied by the bout mode FIRST (`modeReward`, ×1.00 on Sand,
      // so the shipped figure is unchanged) — plus performance bonuses read off
      // the fight's statistics. The crowd's peak bonus is then computed on that
      // mode-adjusted base and its turning multiplies fame last: mode → crowd
      // peak → crowd turned, the documented composition order. Written onto the
      // ONE stats object App credits, so the result screen and the gold can never
      // disagree.
      const purse = calculateDuelGold({
        baseGold: modeReward.goldBase,
        didWin: true,
        crowdHypePeak: statsRef.current.crowdHypePeak,
        perfectBlocks: statsRef.current.perfectBlocks,
        damageTaken: statsRef.current.damageTaken,
      });
      statsRef.current.goldEarned = purse.total;
      statsRef.current.goldBreakdown = purse;
      statsRef.current.boutMode = boutMode;
      // C-8.70C — the crowd's two line items, computed in this same result flow
      // from the duel's own peak and its turning, on the MODE-ADJUSTED bases. The
      // peak gold is added AFTER the shipped purse assignment (which is
      // untouched), and the turned verdict multiplies FAME only — gold is never
      // reduced.
      const crowdReward = crowdDuelReward({
        baseFame: modeReward.fameBase,
        baseGold: modeReward.goldBase,
        crowdHypePeak: statsRef.current.crowdHypePeak,
        crowdTurned: crowdTurnedRef.current,
      });
      statsRef.current.goldEarned += crowdReward.peakGoldBonus;
      statsRef.current.fameEarned = crowdReward.fame;
      statsRef.current.crowdPeakFameBonus = crowdReward.peakFameBonus;
      statsRef.current.crowdPeakGoldBonus = crowdReward.peakGoldBonus;
      statsRef.current.crowdTurned = crowdReward.crowdTurned;
      // PHASE2-FATECON-1 — Blood Money and Crowd Favourite multiply the final
      // gold/fame, LAST in the composition order (mode → crowd peak → crowd
      // turned → Fate), and the Fate share is recorded as its own line items
      // on the in-memory statistics, following the crowd-peak pattern. The
      // totals App credits already include them.
      const preFateGold = statsRef.current.goldEarned;
      statsRef.current.goldEarned = Math.round(preFateGold * fateBonuses.goldRewardMultiplier);
      statsRef.current.fateGoldBonus = statsRef.current.goldEarned - preFateGold;
      const preFateFame = statsRef.current.fameEarned;
      statsRef.current.fameEarned = Math.round(preFateFame * fateBonuses.fameRewardMultiplier);
      statsRef.current.fateFameBonus = statsRef.current.fameEarned - preFateFame;
      // C-8.70C — the player's offensive mix over this bout, READ at result time
      // from D-5's own live counter (no second counter): only the dominant-class
      // summary rides the in-memory statistics object, and App persists it on the
      // first victory over a regular opponent.
      statsRef.current.dominantOffensiveClass = dominantClassOfMix(longMemoryRef.current.mix);
      addLog(`The crowd pays out ${statsRef.current.goldEarned} gold.`, 'system');
      // D-2 — the beast flees with the result. The epilogue is computed from the
      // duel's OWN beast state and rides the in-memory statistics object; no save
      // field and no profile write is involved, and the result flow is unchanged.
      if (beastCfg) {
        statsRef.current.beastEpilogue = beastEpilogueLine(
          beastRef.current,
          true,
          beastCfg.name,
          opp.name.split(' the ')[0],
        );
        commitBeast(beastFleesWithMaster(beastRef.current));
      }
      // D-5 — Hermas's adaptation log, computed at result time from this duel's
      // own counter and reads and riding the in-memory statistics object: no save
      // field, no profile write, and the result flow is unchanged.
      if (longMemoryCfg) {
        statsRef.current.adaptationLines = longMemoryResultLines(
          longMemoryCfg,
          longMemoryBase,
          longMemoryRef.current,
        );
      }
      resultTransitionTimerRef.current = scheduleDuelResult(() => {
        resultTransitionTimerRef.current = null;
        setTimeout(() => onMatchComplete(statsRef.current, true), 0);
      }, 1400);
    } else if (player.health <= 0) {
      isMatchOver.current = true;
      pendingHeavyAttackRef.current = false;
      pendingCounterRef.current = false;
      pendingCounterWindupRef.current = false;
      oppLastActionRef.current = null;
      oppBlockedPlayerAttackRef.current = false;
      oppTookCleanHitRef.current = false;
      risenRef.current = false;
      // PHASE2-FATECON-2 — the Fate flags and the once-per-bout latch
      // reset with the other duel refs.
      afterOpponentMissedRef.current = false;
      afterSuccessfulDodgeRef.current = false;
      deathDefiedRef.current = false;
      setOpp((prev) => ({ ...prev, telegraphText: undefined }));
      // Pitch A6 — Director ruling R-MARGIN: on a defeat the WINNER is the
      // opponent, so his remaining health is the card's margin — the same
      // reading of the fight, taken the same way, in memory only.
      statsRef.current.winnerHealthFraction = winnerHealthFraction(
        opp.health,
        opp.stats.healthMax,
      );
      // C-8.70B §SET-1 — the player has fallen: the defeat pattern.
      vibrate(HAPTIC_DEFEAT_PATTERN);
      addLog(`DEFEAT! ${player.name} has fallen in the sand.`, 'opponent');
      // The arena only feeds a winner: a defeat pays no purse at all.
      statsRef.current.goldEarned = 0;
      // ── C-8.70C Slice C-D — WHY YOU FELL ─────────────────────────────────
      // At most three factual lines, computed HERE from the finished duel's own
      // tallies: the class of blow that did the damage (plus the signature
      // mechanic, in a boss fight), the crowd's one-shot verdict and when it
      // latched, and the player's own mix — read from D-5's live counter through
      // the SHARED `dominantClassOfMix`, never a second counter or a second
      // breakdown. In memory only: `DuelStatistics` is never saved.
      const ladder = bossPhaseLadderFor(opponent);
      statsRef.current.whyYouFell = whyYouFellLines({
        opponentName: opp.name,
        mechanic: ladder
          ? {
              owner: ladder.whyYouFell.owner,
              mechanic: ladder.whyYouFell.mechanic,
              landings: mechanicLandingsRef.current,
            }
          : null,
        damageByClass: damageTakenByClassRef.current,
        crowdTurned: crowdTurnedRef.current,
        crowdTurnedAtSeconds: crowdTurnedAtRef.current,
        playerMix: longMemoryRef.current.mix,
      });
      // D-2 — the player fell with the beast standing: same in-memory epilogue,
      // same unchanged result flow.
      if (beastCfg) {
        statsRef.current.beastEpilogue = beastEpilogueLine(
          beastRef.current,
          false,
          beastCfg.name,
          opp.name.split(' the ')[0],
        );
        commitBeast(beastFleesWithMaster(beastRef.current));
      }
      // D-5 — same in-memory adaptation log on a defeat: what he read, it did.
      if (longMemoryCfg) {
        statsRef.current.adaptationLines = longMemoryResultLines(
          longMemoryCfg,
          longMemoryBase,
          longMemoryRef.current,
        );
      }
      resultTransitionTimerRef.current = scheduleDuelResult(() => {
        resultTransitionTimerRef.current = null;
        setTimeout(() => onMatchComplete(statsRef.current, false), 0);
      }, 1400);
    }
  }, [
    opp.health,
    player.health,
    player.name,
    opp.name,
    addLog,
    onMatchComplete,
    beastCfg,
    commitBeast,
    longMemoryCfg,
    longMemoryBase,
    modeReward,
    boutMode,
    opponent,
    opp.stats.healthMax,
    player.stats.healthMax,
    fateBonuses,
  ]);

  // ── C-8.70C Slice C-D — THE PHASE CHANGE AND ITS ONE-SHOT SIGNAL ─────────
  // Every ladder boss crosses into Phase 2 at the given 50 % line. This effect is
  // the STATE plus the BANNER HOOK only: it flips `isPhase2` (which the HUD reads
  // as its phase marker) and fires the mechanic's EXISTING visual language,
  // intensified — CF-1's trauma into the same `impactRef`, CF-3's crowd swell and
  // CF-6's vignette pulse. No new feedback system, no new timer, and nothing that
  // can change when or how hard a mechanic lands.
  //
  // ADDENDUM D — a phase change NEVER interrupts a telegraphed action in flight:
  // while an announce is standing (the banner is up or a heavy is queued) the
  // transition waits, and this effect re-runs the moment that banner clears.
  useEffect(() => {
    if (phaseAnnouncedRef.current || isMatchOver.current) return;
    if (!bossPhaseLadderFor(opponent)) return;
    // TIER-8 — Scaevola's Phase 2 IS the risen state: before the rise, a
    // drop to the line must not announce Phase II (the profile still reads
    // the row's 0.95 / 0.60 until the rise flips it), and after the rise the
    // branch itself latched `phaseAnnouncedRef`, so this effect never fires
    // for him at all.
    if (opponent.bossMechanic === 'second_rising' && !risenRef.current) return;
    // A killing blow does not announce a phase (the result flow is about to run).
    if (opp.health <= 0) return;
    if (opp.telegraphText || pendingHeavyAttackRef.current) return;
    if (bossPhaseAt(opponent, opp.health, opp.stats.healthMax) < 2) return;
    phaseAnnouncedRef.current = true;
    setOpp((prev) => (prev.isPhase2 ? prev : { ...prev, isPhase2: true }));
    addLog(`${opp.name} will not break — the second phase begins.`, 'crit');
    spawnDamageText('PHASE II', 'crit', opp.position);
    impactRef.current.trauma = Math.min(1, impactRef.current.trauma + BOSS_RAGE_TRAUMA);
    sounds.playCrowdSwell();
    setBossVignettePulse(Date.now());
  }, [
    opp.health,
    opp.stats.healthMax,
    opp.telegraphText,
    opp.name,
    opp.position,
    opponent,
    addLog,
    spawnDamageText,
  ]);

  // Boss phase-2 weapon switch (Ignis: dual_blades → mace at 50% health).
  // One-time: guarded by phaseSwitchedRef so the effect cannot re-trigger
  // even if React re-renders before the state update settles. Also guarded
  // against post-match and zero-health states so a killing blow that crosses
  // the threshold does not switch weapons. The guard resets naturally on a
  // fresh DuelScene mount (new ref instance). No phase state is persisted.
  useEffect(() => {
    if (phaseSwitchedRef.current || isMatchOver.current) return;
    if (opponent.bossMechanic !== 'phase_weapon_switch' || !opponent.phase2WeaponType) return;
    // Slice C-D (addendum D) — the switch NEVER interrupts a telegraphed action
    // in flight. It waits for the announce to clear and then runs; the effect's
    // own dependency on `telegraphText` re-runs it the moment it does.
    if (opp.telegraphText || pendingHeavyAttackRef.current) return;
    const threshold = opp.stats.healthMax * 0.5;
    if (opp.health > 0 && opp.health <= threshold) {
      phaseSwitchedRef.current = true;
      // CH-4 — Pyre Brand: the phase switch also heals 10 % of maximum health.
      // "Once per fight" is `phaseSwitchedRef` itself: it is set above, before
      // the heal is applied, and this effect returns early while it is set.
      // With no Pyre Brand the heal is 0 and the state update is unchanged.
      const pyreHeal = pyreBrandHealAmount(opponentMods, opp.stats.healthMax);
      setOpp((prev) => ({
        ...prev,
        isPhase2: true,
        ...(pyreHeal > 0
          ? { health: applyPyreBrandHeal(prev.health, prev.stats.healthMax, pyreHeal) }
          : {}),
        loadout: { ...prev.loadout, weapon: getWeaponByType(opponent.phase2WeaponType!) },
      }));
      // Slice C-D — the signature mechanic landed (it is the phase switch).
      mechanicLandingsRef.current += 1;
      addLog(`${opp.name} discards their blades and draws a heavy war mace!`, 'system');
      if (pyreHeal > 0) {
        addLog(`${opp.name}'s Pyre Brand flares — ${pyreHeal} health restored.`, 'system');
      }
      // CF-6 — boss moment (bosses only): the new weapon is HEARD being drawn.
      // The 300 ms WHITE flash the brief offered is deliberately skipped: the
      // mesh's flash is the fixed red hit reaction (#ff0000, fired only by an
      // action transition to 'hit'), and this switch is triggered by the health
      // drop of a blow that is already flashing red — a white one would need a
      // second trigger and a colour override, i.e. a fork of the flash system.
      // Reported as skipped; the mechanic, its threshold and its heal are
      // untouched.
      if (bossPresentsMoment(opponent, 'phase_weapon_switch')) {
        sounds.playWeaponDraw();
      }
    }
  }, [
    opp.health,
    opp.stats.healthMax,
    opponent.bossMechanic,
    opponent,
    opp.name,
    opp.telegraphText,
    opponentMods,
    addLog,
  ]);

  // Aurelius rage_mode_colossus: activate rage once when health drops to 50%.
  // Guarded by rageActivatedRef so it fires exactly once per duel. The ref
  // resets naturally on a fresh DuelScene mount. Rage state persists on
  // FighterState.isRaged for the rest of the fight — no save persistence.
  // The 750 ms AI delay ensures rage is active before the opponent's next
  // outgoing attack: setOpp triggers a re-render that recreates
  // executeCombatTurn (which has opp in its deps) before the AI timer fires.
  useEffect(() => {
    if (isMatchOver.current) return;
    if (!shouldActivateRage(opponent.bossMechanic, opp.health, opp.stats.healthMax, rageActivatedRef.current)) return;
    rageActivatedRef.current = true;
    // C-8.70C — the charge starts empty on ignition and ramps at the hype-scaled
    // rate in the 1 s clock above. The TRIGGER (50 % health, once) is unchanged.
    rageChargeRef.current = 0;
    setOpp((prev) => ({ ...prev, isRaged: true }));
    // Slice C-D — the signature mechanic landed (it is the rage itself).
    mechanicLandingsRef.current += 1;
    addLog(`${opp.name} enters a devastating RAGE! Attack power surged!`, 'system');
    spawnDamageText('RAGE MODE!', 'crit', opp.position);
    // CF-6 — boss moment (bosses only): the arena FEELS the rage. The shake goes
    // into the SAME `impactRef.trauma` the landed blows write (CF-1's rig decays
    // it, so no new shake system), the crowd swells through CF-3's own bed, and
    // the HUD gets one red vignette pulse. The mechanic itself was already
    // activated above — nothing here can change when, or how hard, rage is.
    if (bossPresentsMoment(opponent, 'rage_mode_colossus')) {
      impactRef.current.trauma = Math.min(1, impactRef.current.trauma + BOSS_RAGE_TRAUMA);
      sounds.playCrowdSwell();
      setBossVignettePulse(Date.now());
    }
  }, [
    opp.health,
    opp.stats.healthMax,
    opponent.bossMechanic,
    opponent,
    opp.name,
    opp.position,
    addLog,
    spawnDamageText,
  ]);

  // ── D-4 — THE WITHDRAWAL AND THE OATH ────────────────────────────────────
  // The front brother's share is the pair's pool above the withdrawal line, so
  // the moment the pool crosses it the attendants take him: the survivor gains
  // the Oath's damage and aggression, the Crossing never fires again, and both
  // announcements are one-shot (the pair state's own flags are the guard, so a
  // second render cannot say either line twice).
  useEffect(() => {
    if (!brothersCfg || isMatchOver.current) return;
    if (!frontWithdrawalDue(brothersRef.current, opp.health, opp.stats.healthMax, brothersCfg)) {
      return;
    }
    const withdrawn = withdrawFront(brothersRef.current, brothersCfg);
    commitBrothers(withdrawn.state);
    if (withdrawn.words) addLog(withdrawn.words, 'system');
    if (withdrawn.oathWords) {
      addLog(withdrawn.oathWords, 'crit');
      spawnDamageText('THE OATH', 'crit', opp.position);
      sounds.playCrowdSwell();
    }
  }, [
    opp.health,
    opp.stats.healthMax,
    opp.position,
    brothersCfg,
    addLog,
    spawnDamageText,
    commitBrothers,
  ]);

  // ── D-4 — the two men, as the meshes see them ────────────────────────────
  // Each model carries HIS own name and weapon; the brother holding the fighting
  // line plays the action the duel resolved, the other idles. Both are the
  // existing `GladiatorMesh` — no new renderer, material or animation system.
  const brothersStage = brothersCfg ? brotherPresentation(brothers) : null;
  const brotherModels =
    brothersCfg && brothersStage
      ? {
          front: {
            ...opp,
            id: `${opp.id}-front`,
            name: brotherProfile(brothersCfg, 'front').name,
            characterModel: 'roman_warrior' as const,
            loadout: { weapon: brotherWeapon(brothersCfg, 'front') },
            action: brothers.acting === 'front' ? opp.action : ('idle' as const),
          } as FighterState,
          rear: {
            ...opp,
            id: `${opp.id}-rear`,
            name: brotherProfile(brothersCfg, 'rear').name,
            characterModel: 'dimachaerus' as const,
            loadout: { weapon: brotherWeapon(brothersCfg, 'rear') },
            action: brothers.acting === 'rear' ? opp.action : ('idle' as const),
          } as FighterState,
          fighting: [opp.position[0], 0, opp.position[2]] as [number, number, number],
          station: [opp.position[0] - 1.1, 0, opp.position[2] - 1.05] as [number, number, number],
          flank: [flankSide(isLeftyMode) * 2.3, 0, opp.position[2] + 1.4] as [number, number, number],
        }
      : null;

  // PHASE2-FATECON-2 — the panel's damage estimate reads the same Fate
  // factor the resolution charges: the unconditional kinds, the mastery
  // of the weapon in hand, and the live conditionals (the flag refs and
  // the health both fighters are at now). Computed at render, so the
  // estimates follow the flags as they are set and consumed.
  const fateDamageMultiplierForPanel =
    fateBonuses.damageMultiplier *
    fateWeaponMasteryMultiplier(fateBonuses.ownedCardIds, player.loadout.weapon.type) *
    fateConditionalDamageMultiplier(fateBonuses.ownedCardIds, {
      afterOpponentMisses: afterOpponentMissedRef.current,
      afterSuccessfulDodge: afterSuccessfulDodgeRef.current,
      attackerHealth: player.health,
      attackerHealthMax: player.stats.healthMax,
      defenderHealth: opp.health,
      defenderHealthMax: opp.stats.healthMax,
    });

  return (
    <div className="relative w-full h-full min-h-[100dvh] bg-neutral-950 overflow-hidden select-none">
      {/* 3D WEBGL DUEL CANVAS WRAPPED IN ERROR BOUNDARY & READY GUARD */}
      <WebGLReadyGuard
        sceneName="DuelArena"
        fallbackTitle="Arena Duel WebGL Error"
        onFallbackTo2D={onOpenArmory}
      >
        <WebGLContextErrorBoundary
          fallbackTitle="Arena Duel WebGL Error"
          sceneName="DuelArena"
          onFallbackTo2D={onOpenArmory}
        >
          <Canvas
            shadows={CITY_TIERS[qualityPreset].shadowCasting}
            dpr={duelDpr}
            frameloop={frameloopMode}
            camera={{ position: [0, 6, 12], fov: 45, near: 0.1, far: 80 }}
            gl={{ antialias: false, powerPreference: 'high-performance' }}
            onCreated={(state) => {
              logCanvasWebGLCreated(state.gl, 'DuelArena');
              setupCanvasContextRestoration(state.gl);
            }}
          >
            {/* Active GPU Health & Context Monitor */}
            <CanvasWebGLMonitor sceneName="DuelArena" />
            {/* The shared adaptive pixel governor respects Cinematic/Balanced/Swift. */}
            <DuelAdaptiveDpr
              tier={qualityPreset}
              suspendedRef={duelAdaptationSuspendedRef}
              onDprChange={setDuelDpr}
            />
            {/* C-8.70B §SET-1 — the brightness row, applied on creation and live. */}
            <SceneBrightness />

            {/* Day/Night T1 — the city's own sky shader at duel scale: the row's
                gradient, its procedural stars and its key-light disc, which is the MOON
                in both night states. One mesh, one draw call — exactly what drei's
                `<Sky>` cost, and the only way to ship a night bout with a night sky.
                The phase here is the row the duel mapping resolved (`night` whenever a
                night state is in force). */}
            <PhaseSkyDome phase={duelLight.phase} />
            {/* ROMAN-SURFACES: procedural Lightformer IBL extended from
                RaceScene/city to the duel — no HDRI file, no CDN.
                environmentIntensity reads the progress-driven phase row
                (duelLight.row.envIntensity), never wall-clock time. */}
            <Environment resolution={256} frames={1} environmentIntensity={duelLight.row.envIntensity}>
              <Lightformer form="rect" intensity={2.0} color="#fffbeb" position={[30, 42, 22]} scale={[30, 30, 1]} target={[0, 0, 0]} />
              <Lightformer form="rect" intensity={0.35} color="#fef3c7" position={[0, 60, 0]} scale={[100, 100, 1]} target={[0, 0, 0]} />
              <Lightformer form="rect" intensity={0.25} color="#8a7a5f" position={[0, -30, 0]} scale={[100, 100, 1]} target={[0, 0, 0]} />
              <Lightformer form="rect" intensity={0.2} color="#7dd3fc" position={[-25, 20, -25]} scale={[20, 20, 1]} target={[0, 0, 0]} />
            </Environment>
            {/* D-2 — the authored presentation state's PROPERTY deltas. Only the
                values of the rig that already exists change, so this costs no draw
                call; an opponent with no authored state passes `null` and the
                arena takes the phase row's own values. */}
            <fog attach="fog" args={fogArgs} />
            <ambientLight
              intensity={sceneDeltas?.ambientIntensity ?? duelLight.ambientIntensity}
              color={sceneDeltas?.ambientColor ?? duelLight.ambientColor}
            />
            {/* A7 — the shadow camera fitted to the arena floor. The default
                ±5 bounds dropped every fighter's shadow outside the pit centre;
                these cover the 20.2-radius sand plus the wall band, with the
                city scene's own bias pair (no new light). */}
            <directionalLight
              position={duelLight.keyPosition}
              intensity={sceneDeltas?.sunIntensity ?? duelLight.keyIntensity}
              color={sceneDeltas?.sunColor ?? duelLight.keyColor}
              castShadow
              shadow-mapSize={[CITY_TIERS[qualityPreset].shadows, CITY_TIERS[qualityPreset].shadows]}
              shadow-camera-left={-22}
              shadow-camera-right={22}
              shadow-camera-top={22}
              shadow-camera-bottom={-22}
              shadow-camera-near={1}
              shadow-camera-far={120}
              shadow-bias={-0.0004}
              shadow-normalBias={0.02}
            />
            {/* The cool fill follows the row's bounce strength — dimmer at night, so
                the braziers are the light the crowd has. No new light is added. */}
            <directionalLight
              position={[-15, 10, -15]}
              intensity={duelLight.fillIntensity}
              color={duelLight.fillColor}
            />
            {duelSparklesCount > 0 && (
              <Sparkles count={duelSparklesCount} scale={[20, 10, 20]} size={2} color="#fef08a" opacity={0.5} />
            )}

            <ThreeComponentErrorBoundary componentName="DuelArenaArchitecture">
              <DuelArena
                crowdPulseRef={crowdPulseRef}
                bannerAllegiance={
                  brothersCfg
                    ? 'brothers'
                    : panoplyCfg
                    ? panoply.humiliated
                      ? 'player'
                      : 'gilded'
                    : longMemoryCfg
                    ? 'dusk'
                    : undefined
                }
                emberEmissive={sceneDeltas?.emberEmissive ?? duelLight.emberEmissive}
                brazierIntensity={duelLight.brazierIntensity}
                /* Day/Night T3 — the night FIXTURE states on top of T1's light states:
                   the bronze bowls glow, and the spectacle ring is dressed. Both are
                   material properties on meshes already drawn (+0 draw calls), and both
                   are 0 for a regular bout (see the joint fence in `duelPhaseLight.ts`). */
                bowlEmissive={duelLight.bowlEmissive}
                crowdDress={duelLight.crowdDress}
              />
              <ArenaHazards3D />
            </ThreeComponentErrorBoundary>

            <ThreeComponentErrorBoundary componentName="DuelFightersGladiatorMeshes">
              <Suspense fallback={null}>
                <GladiatorMesh fighter={player} isLeftyMode={isLeftyMode} impactRef={impactRef} positionRef={playerPosRef} overrideAction={player.action === 'walk' ? (fighterMoving.player ? 'walk' : 'idle') : undefined} />
                {/* CF-6 — boss telegraph: while the announced heavy is pending the
                    boss mesh's own emissive path pulses #ff2222 at 2 Hz. Bosses
                    only, and it clears the moment `telegraphText` does — the
                    telegraph's timing is untouched, so the player still has
                    exactly one full turn to answer it. */}
                {/* D-3 — the feet-tell: only Varro's announcer sets it, only
                    while his wind-up is live; `undefined` leaves the model
                    exactly as it has always been. */}
                {/* D-4 — the Cotta pair: ONE row, two models. The front brother
                    (Lucius, sword & shield) and the rear (Gaius, twin blades)
                    swap the fighting line as the alternation hands it over, and
                    the rear traverses to the flank when the Crossing is called.
                    Every other duel mounts the single opponent mesh below. */}
                {brotherModels && brothersStage ? (
                  <BrothersPair
                    front={brotherModels.front}
                    rear={brotherModels.rear}
                    frontTarget={
                      brothersStage.front === 'fighting'
                        ? brotherModels.fighting
                        : brotherModels.station
                    }
                    rearTarget={
                      brothersStage.rear === 'flank'
                        ? brotherModels.flank
                        : brothersStage.rear === 'fighting'
                        ? brotherModels.fighting
                        : brotherModels.station
                    }
                    frontVisible={brothersStage.front !== 'withdrawn'}
                    frontGlows={brothers.crossing === 'announced' && Boolean(opp.telegraphText)}
                    impactRef={impactRef}
                  />
                ) : (
                  <GladiatorMesh
                    fighter={opp}
                    impactRef={impactRef}
                    feetTell={falseTelegraph.tell ?? undefined}
                    positionRef={oppPosRef}
                    overrideAction={
                      opp.action === 'walk'
                        ? fighterMoving.opp
                          ? 'walk'
                          : 'idle'
                        : undefined
                    }
                    telegraphGlow={
                      Boolean(opp.telegraphText) && presentsTelegraphGlow(opponent)
                    }
                  />
                )}
                {/* D-2 — Ferrum. Rendered for every bout the fence admits,
                    including its visible retreat after the master is defeated.
                    Aims from beside Marcellin toward the player using the lion GLB's +Z forward axis. */}
                {beastCfg && (
                  <BeastFigure
                    position={[1.55, 0, opp.position[2] + 0.55]}
                    rotationY={beastFacingYaw(
                      [1.55, 0, opp.position[2] + 0.55],
                      player.position,
                    )}
                    pose={beast.pose}
                    wounds={beast.wounds}
                    impactRef={impactRef}
                  />
                )}
                <FloatingDamage3D damages={damageNumbers} />
                {/* CF-4 — one pooled Points, one draw call, mounted only here. */}
                <ImpactParticles ref={impactParticlesRef} />
              </Suspense>
            </ThreeComponentErrorBoundary>

            <DuelFighterSmoothing
              player={player}
              opp={opp}
              playerPosRef={playerPosRef}
              oppPosRef={oppPosRef}
              onMovingChange={setFighterMoving}
            />

            <DuelCameraRig
              playerPos={player.position}
              opponentPos={opp.position}
              cameraMode={cameraMode}
              impactRef={impactRef}
              shakeMultiplierRef={shakeMultiplierRef}
              disabled={withdrawConfirmOpen}
            />
          </Canvas>
        </WebGLContextErrorBoundary>
      </WebGLReadyGuard>

      {/* SWORDS & SANDALS COMBAT HUD & TACTICAL DASHBOARD */}
      <CombatHUD
        player={player}
        opponent={opp}
        crowdHype={crowdHype}
        comboCount={player.comboCount}
        matchTimer={matchTimer}
        isMuted={isMuted}
        onToggleMute={onToggleMute}
        onWithdraw={() => setWithdrawConfirmOpen(true)}
        onOpenHelp={onOpenHelp}
        cameraMode={cameraMode}
        onCycleCameraMode={() =>
          setCameraMode((prev) =>
            prev === 'cinematic' ? 'over_shoulder' : prev === 'over_shoulder' ? 'isometric' : 'cinematic'
          )
        }
        onOpenSettings={onOpenSettings}
        distance={currentDistance}
        isPlayerTurn={isPlayerTurn}
        isExecuting={isExecuting}
        combatLog={combatLog}
        playerModifiers={playerMods}
        opponentModifiers={opponentMods}
        // The panel estimates use the same saved player weight profile as resolution.
        playerWeightImpactMultiplier={playerWeightProfile.impactMultiplier}
        playerWeightStaminaMultiplier={playerWeightProfile.staminaCostMultiplier}
        // PHASE2-FATECON-1 — the panel's dodge gate reads the same Fate-scaled
        // cost the resolution charges, so the gate and the charge agree.
        fateDodgeCost={fateBonuses.dodgeCost}
        // PHASE2-FATECON-2 — the panel's damage estimates read the same Fate
        // factor the resolution charges.
        fateDamageMultiplier={fateDamageMultiplierForPanel}
        opponentIsBoss={opponent.isBoss === true}
        // COMBAT-5 — the Sidestep button is enabled only while a REAL heavy
        // telegraph is live: a heavy or the Cotta Crossing. The banner text
        // is shared — Valéria's counter wind-up and the beast's crouch use
        // the same flag — so this MUST NOT read `telegraphText` for
        // truthiness: neither the counter (a quick attack) nor the pounce
        // (an ordinary quick/power attack) is a heavy a sidestep can dodge.
        heavyTelegraphLive={
          opp.telegraphText === 'HEAVY ATTACK INCOMING' || opp.telegraphText === CROSSING_TELEGRAPH_WORDS
        }
        // Slice C-D — the phase marker, on a ladder boss only (`undefined` on
        // every other bout, so the HUD draws exactly what it always drew).
        bossPhase={bossPhaseLadderFor(opponent) ? (opp.isPhase2 ? 2 : 1) : undefined}
        bossVignettePulse={bossVignettePulse}
        crowdEmbolden={
          crowdHypeState.isEmboldened
            ? { name: opp.name, shift: crowdHypeState.shift }
            : null
        }
        bossRageFed={crowdRageFeedApplies(opponent) && crowdHypeState.isEmboldened}
        beast={
          beastCfg
            ? {
                name: beastCfg.name,
                wounds: beast.wounds,
                maxWounds: beastCfg.maxWounds,
                agility: beastCfg.agility,
                targetable: beast.pose === 'crouch',
              }
            : null
        }
        brothers={
          brothersCfg
            ? {
                frontName: brotherProfile(brothersCfg, 'front').name,
                rearName: brotherProfile(brothersCfg, 'rear').name,
                activeName: brotherProfile(brothersCfg, brothers.acting).name,
                phase: brothers.phase,
                survivorName: brothers.survivor
                  ? brotherProfile(brothersCfg, brothers.survivor).name
                  : null,
                crossing: brothers.crossing,
                oath: brothers.oathAnnounced,
              }
            : null
        }
        panoply={
          panoplyCfg
            ? {
                pieces: panoply.pieces.map((piece) => ({
                  name: piece.name,
                  cracks: piece.cracks,
                  breakAt: piece.breakAt,
                  broken: piece.broken,
                })),
                humiliated: panoply.humiliated,
              }
            : null
        }
        // PHASE1-TOUCH — Lefty Mode reaches the panel, so the panel can mirror
        // as one unit (CombatHUD passes it straight through; the mirror lives
        // in TurnActionPanel, not here).
        isLeftyMode={isLeftyMode}
        onExecuteAction={(action, target) => executeCombatTurn('player', action, target)}
      />

      {/* CL-3 — one guided beat at a time, at the action panel's edge. The card's
          wrapper is pointer-transparent and only the card itself is interactive,
          so the fight keeps running and no touch meant for it is intercepted. */}
      {activeBeat && getCoachCard(activeBeat) && (
        <CoachCard
          id={activeBeat}
          card={getCoachCard(activeBeat)!}
          placement="panel"
          onDismiss={() => dismissBeat(activeBeat)}
        />
      )}
      {withdrawConfirmOpen && (
        <WithdrawConfirmModal
          onStay={() => setWithdrawConfirmOpen(false)}
          onConfirm={handleConfirmWithdrawal}
        />
      )}
    </div>
  );
};
