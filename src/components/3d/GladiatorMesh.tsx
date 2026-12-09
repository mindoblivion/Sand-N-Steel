import React, { useRef, useState, useEffect, useMemo } from 'react';
import { useFrame, createPortal } from '@react-three/fiber';
import { useAnimations } from '@react-three/drei';
import { useGameGLTF, preloadGameGLTF } from '../../utils/gameGLTF';
import * as THREE from 'three';
import { SkeletonUtils } from 'three-stdlib';
import { FighterAction, FighterState } from '../../types/game';
import { getEnemyCharacterAsset } from '../../data/enemyCharacterAssets';
import { weaponSupportsOffhandShield } from '../../data/itemsDB';
import { responseHasGlbMagic } from '../../utils/glbHeader';
import { TELEGRAPH_GLOW_COLOR, telegraphGlowIntensity } from '../../utils/bossPresentation';
import { getGladiatorBodyRigProfile } from '../../utils/gladiatorBodyRig';
import { getBodyDamageProfile } from '../../utils/injuryAppearance';
import { getWeaponFeel } from '../../utils/duelWeaponFeel';
import { buildKayKitClips } from '../../utils/kaykitDonor';
import { kayKitCueMs, resolveKayKitClip, type KayKitCue } from '../../utils/kaykitCombat';
// D-3 — the feet-tell type only: the cue itself is a static stance on this
// component's own root group, so the 3D layer needs no rule from the mechanic.
import type { FeetTell } from '../../utils/falseTelegraph';

/**
 * Shared impact feedback for the duel: one mutable object, owned by
 * `DuelScene`'s `impactRef` and read by the camera rig and by every
 * `GladiatorMesh` inside its own frame loop. Refs only, so a landed blow never
 * re-renders anything.
 */
export interface ImpactState {
  /** `performance.now()` (ms) until which the fighters' animation time is held. */
  freezeUntil: number;
  /** Screen-shake energy, 0…1: the camera rig squares it and decays it per frame. */
  trauma: number;
}

/**
 * The animation-time multiplier for this frame — `0` while a hit-stop is
 * running (animation advances by `delta * 0`), `1` otherwise. Pure, so the
 * freeze can be reasoned about without a canvas.
 */
export function impactAnimationScale(
  impact: ImpactState | null | undefined,
  now = performance.now(),
): number {
  return impact && now < impact.freezeUntil ? 0 : 1;
}

interface GladiatorMeshProps {
  fighter: FighterState;
  overrideAction?: FighterState['action'];
  isLeftyMode?: boolean;
  // Phase 26.1: When provided, position/rotation are applied directly in
  // useFrame from these refs instead of through React state, eliminating the
  // per-frame re-render that caused character vibration on mobile.
  positionRef?: React.MutableRefObject<[number, number, number]>;
  rotationRef?: React.MutableRefObject<number>;
  /** Hit-stop / shake state shared with the duel's camera rig (optional). */
  impactRef?: React.MutableRefObject<ImpactState>;
  /**
   * CF-6 — a telegraphed heavy. While true, the mesh's OWN emissive path pulses
   * `TELEGRAPH_GLOW_COLOR` at 2 Hz, so a wound-up opponent reads at a glance without
   * a second highlight system. `DuelScene` gates it on
   * `presentsTelegraphGlow(opponent) && Boolean(opp.telegraphText)`: a boss glows
   * only through its own `heavy_telegraph` moment, and a regular glows while its
   * announced power (COMBAT-3) is live. Consumed by the rigged GLB path's
   * materials; the procedural fallback has no emissive materials and ignores it.
   */
  telegraphGlow?: boolean;
  /**
   * D-3 — Varro's feet-tell. `'light'` is weight forward (a lie); `'planted'` is
   * the real heavy's stance. A PROPERTY-ONLY cue on the model's own root group —
   * no mesh, no particle, no draw call — and weight-based, never side-based, so
   * Lefty Mode cannot change what the player reads.
   */
  feetTell?: FeetTell;
  /** Optional callback fired when the selected character model fails to load or validate. */
  onError?: (error: Error) => void;
}

/**
 * D-3 — the stance the feet-tell cue applies to the existing model group.
 *
 * Weight forward tips the whole figure about its feet (the model root sits on
 * the ground plane) and drops it a hair, so "his foot stayed light" reads from
 * the chase camera without a new mesh or an animation clip. `planted` is the
 * model exactly as it always was, which is what makes the two distinguishable.
 */
const FEET_TELL_STANCE: Record<FeetTell, { leanX: number; forward: number; drop: number }> = {
  light: { leanX: 0.12, forward: 0.06, drop: -0.03 },
  planted: { leanX: 0, forward: 0, drop: 0 },
};

// Per-URL cache for GLB file presence & validity check
const glbStatusCacheMap = new Map<string, 'unknown' | 'valid' | 'invalid'>();
const glbCheckPromiseMap = new Map<string, Promise<boolean> | null>();

export type GlbStatus = 'loading' | 'valid' | 'invalid';

export function getGlbStatus(url: string): GlbStatus {
  const cached = glbStatusCacheMap.get(url);
  if (cached === 'valid') return 'valid';
  if (cached === 'invalid') return 'invalid';
  return 'loading';
}

export function resetGlbStatusCache(): void {
  glbStatusCacheMap.clear();
  glbCheckPromiseMap.clear();
}

export async function isRealGlbFile(url: string): Promise<boolean> {
  const cached = glbStatusCacheMap.get(url);
  if (cached === 'valid') return true;
  if (cached === 'invalid') return false;

  let promise = glbCheckPromiseMap.get(url) || null;
  if (!promise) {
    promise = (async () => {
      try {
        const res = await fetch(url, {
          headers: { Range: 'bytes=0-3' },
          cache: 'no-cache',
        });
        if (!res.ok) {
          glbStatusCacheMap.set(url, 'invalid');
          return false;
        }
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('text/html')) {
          glbStatusCacheMap.set(url, 'invalid');
          return false;
        }
        const isGlb = await responseHasGlbMagic(res);
        glbStatusCacheMap.set(url, isGlb ? 'valid' : 'invalid');
        return isGlb;
      } catch {
        glbStatusCacheMap.set(url, 'invalid');
        return false;
      }
    })();
    glbCheckPromiseMap.set(url, promise);
  }
  return promise;
}

export function useGlbAvailabilityStatus(url: string): GlbStatus {
  const [status, setStatus] = useState<GlbStatus>(() => getGlbStatus(url));

  useEffect(() => {
    const current = getGlbStatus(url);
    setStatus(current);
    if (current === 'valid' || current === 'invalid') {
      return;
    }

    let isMounted = true;
    isRealGlbFile(url).then((valid) => {
      if (isMounted) {
        setStatus(valid ? 'valid' : 'invalid');
      }
    });

    return () => {
      isMounted = false;
    };
  }, [url]);

  return status;
}

export function useGlbAvailability(url: string): boolean {
  const status = useGlbAvailabilityStatus(url);
  return status === 'valid';
}

// Preload the default gladiator model only. The four alternative character
// models (amazonian, netfighter, minotaur, dimachaerus) load on demand via
// useGameGLTF(modelUrl) inside RomanWarriorGLB when their archetype is selected.
try {
  preloadGameGLTF('/models/arena_roman.glb');
} catch (e) {
  // Silent fallback
}

// Shared Weapon Renderer Component
const WeaponModel: React.FC<{ weaponType: string; goldColor: string }> = ({ weaponType, goldColor }) => {
  return (
    <group position={[0, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
      {weaponType === 'spear' ? (
        <>
          <mesh castShadow position={[0, -0.2, 0]}>
            <cylinderGeometry args={[0.025, 0.025, 2.1, 10]} />
            <meshStandardMaterial color="#78350f" roughness={0.7} />
          </mesh>
          <mesh castShadow position={[0, 0.9, 0]}>
            <coneGeometry args={[0.065, 0.45, 8]} />
            <meshStandardMaterial color="#f8fafc" metalness={0.95} roughness={0.1} />
          </mesh>
        </>
      ) : weaponType === 'mace' ? (
        <>
          <mesh castShadow position={[0, 0.1, 0]}>
            <cylinderGeometry args={[0.03, 0.035, 0.85, 8]} />
            <meshStandardMaterial color="#451a03" roughness={0.8} />
          </mesh>
          <mesh castShadow position={[0, 0.52, 0]}>
            <sphereGeometry args={[0.1, 12, 12]} />
            <meshStandardMaterial color={goldColor} metalness={0.9} roughness={0.2} />
          </mesh>
        </>
      ) : (
        <>
          <mesh position={[0, -0.16, 0]}>
            <sphereGeometry args={[0.045, 12, 12]} />
            <meshStandardMaterial color={goldColor} metalness={0.9} roughness={0.2} />
          </mesh>
          <mesh castShadow position={[0, -0.06, 0]}>
            <cylinderGeometry args={[0.025, 0.028, 0.16, 8]} />
            <meshStandardMaterial color="#78350f" roughness={0.7} />
          </mesh>
          <mesh position={[0, 0.04, 0]}>
            <boxGeometry args={[0.16, 0.04, 0.05]} />
            <meshStandardMaterial color={goldColor} metalness={0.9} roughness={0.2} />
          </mesh>
          <mesh castShadow position={[0, 0.44, 0]}>
            <boxGeometry args={[0.075, 0.76, 0.016]} />
            <meshStandardMaterial color="#f8fafc" metalness={0.95} roughness={0.1} />
          </mesh>
          <mesh castShadow position={[0, 0.86, 0]} rotation={[0, 0, Math.PI / 4]}>
            <boxGeometry args={[0.053, 0.053, 0.016]} />
            <meshStandardMaterial color="#f8fafc" metalness={0.95} roughness={0.1} />
          </mesh>
        </>
      )}
    </group>
  );
};

// ---------------------------------------------------------------------------
// Weapon GLB Mesh — renders a real weapon asset when the equipped item's
// modelPath is in the allowlist below. Loaded on demand via useGameGLTF (drei's
// own URL-keyed cache). The outer group mirrors the procedural WeaponModel's
// [Math.PI / 2, 0, 0] rotation so the blade (local +Y) points forward from the
// hand, matching the verified gladius convention.
//
// Phase 21.1: generalized from gladius-only to all five shipped weapon meshes.
// The allowlist prevents arbitrary modelPath values from triggering a fetch.
// Orientation and scale are provisional defaults inherited from the gladius;
// each non-gladius model still requires visual verification on a real GPU.
// ---------------------------------------------------------------------------
const SUPPORTED_WEAPON_MODEL_PATHS = new Set<string>([
  '/models/weapons/gladius.glb',
  '/models/weapons/spatha.glb',
  '/models/weapons/dagger.glb',
  '/models/weapons/dirk.glb',
  '/models/weapons/shamshir.glb',
  '/models/weapons/wooden_sword.glb',
  '/models/weapons/wooden_spear.glb',
  '/models/weapons/bronze_sword.glb',
  '/models/weapons/iron_sword.glb',
  '/models/weapons/steel_sword.glb',
  '/models/weapons/bronze_spear.glb',
  '/models/weapons/iron_spear.glb',
  '/models/weapons/steel_spear.glb',
]);

const SUPPORTED_SHIELD_MODEL_PATHS = new Set<string>([
  '/models/weapons/wooden_shield.glb',
  '/models/weapons/bronze_shield.glb',
  '/models/weapons/iron_shield.glb',
  '/models/weapons/steel_shield.glb',
]);

// Per-model orientation correction. The four +Y-axis models (gladius, spatha,
// dagger, dirk) share the [π/2, 0, 0] rotation that maps local +Y → +Z, pointing
// the blade forward from the hand. The shamshir's blade is along local +Z
// (Phase 21.2 audit: Z bounds −0.50 → +0.50, longest axis), so identity [0, 0, 0]
// already points +Z forward — no rotation needed. The shamshir's Z extent is
// symmetric about the origin, so its grip placement relative to the hand is not
// yet established and still requires visual verification on a real device.
const WEAPON_MODEL_ROTATIONS: Record<string, [number, number, number]> = {
  '/models/weapons/shamshir.glb': [0, 0, 0],
};
const DEFAULT_WEAPON_ROTATION: [number, number, number] = [Math.PI / 2, 0, 0];

const WeaponGLBMesh: React.FC<{ modelUrl: string }> = ({ modelUrl }) => {
  const gltf = useGameGLTF(modelUrl);
  const cloned = useMemo(() => SkeletonUtils.clone(gltf.scene), [gltf.scene]);

  useEffect(() => {
    cloned.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
  }, [cloned]);

  const rotation = WEAPON_MODEL_ROTATIONS[modelUrl] ?? DEFAULT_WEAPON_ROTATION;

  return (
    <group rotation={rotation}>
      <primitive object={cloned} />
    </group>
  );
};

// Narrow error boundary for the weapon GLB only — a load failure falls back to
// the procedural WeaponModel without taking down the character or the duel.
class WeaponGLBErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(err: unknown) {
    console.warn('[GladiatorMesh] Weapon GLB failed to load, falling back to procedural weapon:', err);
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

/** Renders the weapon GLB when available; procedural weapon on load/suspend. */
const WeaponGLBRenderer: React.FC<{ modelUrl: string; weaponType: string; goldColor: string }> = ({
  modelUrl,
  weaponType,
  goldColor,
}) => {
  const procedural = <WeaponModel weaponType={weaponType} goldColor={goldColor} />;
  return (
    <WeaponGLBErrorBoundary fallback={procedural}>
      <React.Suspense fallback={procedural}>
        <WeaponGLBMesh modelUrl={modelUrl} />
      </React.Suspense>
    </WeaponGLBErrorBoundary>
  );
};

// Bone-local shield rotations for arena_roman.glb (Euler XYZ, radians).
// The rig's hand_l / hand_r frames are not mirror images, and in Fighting_Idle
// (the rest stance used by creation, city hub and duel) each hand's local +Z —
// the shield's face normal — points 45-66° upward, so spinning about Z cannot
// stand the board up. Each value is the inverse of that hand bone's mean
// model-space rotation over Fighting_Idle, composed with a 45° outward yaw:
// in the idle stance the board stands ~3° off vertical and faces
// forward-outward on the shield side. Other clips move the hand freely.
const SHIELD_ROTATION_LEFT_HAND: [number, number, number] = [-2.42, -0.67, 2.91]; // righty
const SHIELD_ROTATION_RIGHT_HAND: [number, number, number] = [3.02, 1.28, -1.06]; // lefty

// The shield geometry (0.68 x 1.15) was sized for the procedural fallback
// gladiator (~2.10 units tall, 0.55x its height). The default rigged GLB
// character (arena_roman) has a visible height of ~1.10 units above the
// ground (its mesh extends 0.75 units below Y=0, hidden by the arena floor).
// To restore the same 0.55x proportion: 0.55 × 1.10 / 1.15 ≈ 0.53.
// The previous value (0.47) was based on an assumed height of ~0.98 and
// produced a shield at only 49% of visible height — slightly too small.
const SHIELD_SCALE_GLB = 0.53;

// Per-model root scale corrections for the four alternative character models.
// The default arena_roman model has a different origin (0.75 units of mesh
// below Y=0) making its visible height ~1.10, while the alternatives have their
// feet at Y≈0 and visible heights of 1.70-1.83. These corrections bring the
// alternatives' visible height into range with the default gladiator, and keep
// the Minotaur deliberately larger (~1.30 visible, ~20% above the humans).
//
// Measured animated Fighting_Idle bounding-box heights (SkinnedMesh.
// computeBoundingBox, which accounts for bone transforms):
//   arena_roman  1.854  visible 1.102  → correction 1.00 (baseline)
//   amazonian   1.817  visible 1.814  → correction 0.61 (target 1.10)
//   dimachaerus 1.818  visible 1.818  → correction 0.60 (target 1.10)
//   minotaur    1.699  visible 1.699  → correction 0.77 (target 1.30, larger)
//   netfighter  1.827  visible 1.827  → correction 0.60 (target 1.10)
//
// Applied as a multiplier on the outer group scale alongside fighter.meshScale,
// so it composes with boss scaling and any future per-fighter overrides without
// overwriting them. The correction is NOT applied to the procedural fallback
// (which is always the same generic gladiator regardless of characterModel).
const MODEL_SCALE_CORRECTIONS: Record<string, number> = {
  amazonian: 0.61,
  dimachaerus: 0.60,
  minotaur: 0.77,
  retiarius: 0.60,
};

// --- Phase 111: Animation-Aware Shield Constraint ---
// Enabled after the Phase 118 runtime audit (see below). Corrects the shield's
// world-space orientation in useFrame so the board stays approximately upright
// during idle, walk, and block, while allowing natural movement during attacks,
// hits, and death. No effect on gameplay or saved data.
// Phase 115 replaced the two discontinuous constructions the Phase 114 audit
// flagged — the straight up-vector lerp (180° flip at the ~0.5 pole) and the
// cardinal-axis forward fallback (48-101° jumps at axis-selection ties) — with
// continuous ones. Phase 117 replaced the corrected-up construction itself: the
// Phase 115 axis blend is ill conditioned near the antipode and produced a
// 106.9° single-frame shield swing on the real Roll clip. See the useFrame block
// below. The roll recovery step (5) is unchanged, and its known limits are
// documented in the Phase 117 report.
// Phase 118 runtime audit (real arena_roman.glb, every mapped clip, both
// stances, driven through the real AnimationMixer by a throwaway harness kept
// outside the repo): the corrected up reaches world up exactly at strength 1;
// the Phase 116 Roll flip is gone — the worst single-frame excess on a gameplay
// clip is now 40°, on the dodge — and no gameplay clip shows a facing flip.
// Larger residuals survive only on clips or strengths the game never uses
// (Roll at strength 0.7, the ±π roll cut), so they do not gate enabling.
const SHIELD_CONSTRAINT_ENABLED = true;

// Phase 117: up-correction fade band (radians) for the two-factor construction.
// Below the start the corrected up is the plain great-circle walk of Phase 115;
// above it the board up is carried to world up by a well-conditioned two-factor
// rotation (see step 4 below). The band is deliberately wide: it is the *rate*
// of the fade weight, not its shape, that produced the Phase 116 failure, and a
// wide ramp keeps that rate low where the walk's axis is at its worst.
const SHIELD_UPRIGHT_FADE_START = (30 * Math.PI) / 180;
const SHIELD_UPRIGHT_FADE_END = Math.PI;

// Phase 131: slew ceiling (radians/second) for the constraint's OWN correction —
// the rotation that carries the hand-driven board onto its corrected orientation.
// Because the shield's local rotation is base × correction, the per-frame change
// of that local quaternion is exactly the correction's contribution (the hand's
// motion cancels out of it). Measured on the real asset with the Phase 130
// harness: idle 9°/s and walk 78°/s of correction, but the Roll clip demanded
// 2525°/s (42°/frame at 60 Hz) for a hand that was itself turning 960°/s — the
// two-factor construction re-derives the correction direction from the pose each
// frame, and near θ ≈ 130° the fade-band waypoint sits ~90° away in azimuth, so a
// small hand motion swings the correction axis hard. Cap at 600°/s = 10°/frame at
// 60 Hz: ~66× above the fastest normal-play rate (so it never engages in idle,
// walk or block) and ~4× below the Roll whip (so it only trims dodge/hit
// transients). Strength still scales the correction; only its rate is bounded.
const SHIELD_CORRECTION_MAX_RATE = (600 * Math.PI) / 180;

// Pre-allocated scratch — module-level to avoid per-frame GC pressure, but none
// of it holds state between frames or between component instances (Phase 115):
// the constraint is a pure function of the current frame's bone transform, so
// the player and the opponent cannot contaminate each other.
const _cHandQ = new THREE.Quaternion();
const _cInvHandQ = new THREE.Quaternion();
const _cUp = new THREE.Vector3();
const _cFwd = new THREE.Vector3();
const _cRight = new THREE.Vector3();
const _cDesUp = new THREE.Vector3();
const _cDesFwd = new THREE.Vector3();
const _cAxis = new THREE.Vector3(); // correction axis: walk axis / factor-1 axis (Phase 117)
const _cTangent = new THREE.Vector3(); // rotation tangent (Phases 115 / 117)
const _cMidAxis = new THREE.Vector3(); // board-frame direction perpendicular to world up (Phase 117)
const _cMidDir = new THREE.Vector3(); // up waypoint between board up and that direction (Phase 117)
const _cMidProj = new THREE.Vector3(); // face normal projected off world up (Phase 117)
const _cMidProjB = new THREE.Vector3(); // board right axis projected off world up (Phase 117)
const _cFinishAxis = new THREE.Vector3(); // factor-2 axis, uMid × world up (Phase 117)
const _cSwingFwd = new THREE.Vector3(); // face normal carried by the no-twist rotation (Phase 115)
const _cBoardQ = new THREE.Quaternion(); // board's current world rotation (Phase 115)
const _cSwingQ = new THREE.Quaternion(); // no-twist rotation candidate (Phase 115)
const _cRollQ = new THREE.Quaternion(); // roll correction about the corrected up (Phase 115)
const _cDesiredQ = new THREE.Quaternion();
const _cTargetQ = new THREE.Quaternion(); // target shield-local rotation (Phase 131)
const _cDeltaQ = new THREE.Quaternion(); // previous-local → target delta (Phase 131)
const _cWorldUp = new THREE.Vector3(0, 1, 0);

const SHIELD_BASE_Q_RIGHTY = new THREE.Quaternion().setFromEuler(
  new THREE.Euler(-2.42, -0.67, 2.91, 'XYZ'),
);
const SHIELD_BASE_Q_LEFTY = new THREE.Quaternion().setFromEuler(
  new THREE.Euler(3.02, 1.28, -1.06, 'XYZ'),
);

// Constraint strength by action: 0 = no correction (fully follows bone),
// 1 = shield locked upright. Strength interpolates smoothly between values.
const SHIELD_CONSTRAINT_STRENGTH: Record<string, number> = {
  idle: 0.7,
  walk: 0.7,
  block: 0.7,
  attack_light: 0.3,
  attack_heavy: 0.2,
  hit: 0.2,
  dodge: 0.3,
  death: 0.0,
};

const ShieldAssetMesh: React.FC<{ modelUrl: string }> = ({ modelUrl }) => {
  const gltf = useGameGLTF(modelUrl);
  const cloned = useMemo(() => SkeletonUtils.clone(gltf.scene), [gltf.scene]);
  useEffect(() => {
    cloned.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
  }, [cloned]);
  return <primitive object={cloned} />;
};

// Shared shield renderer. The original procedural board remains the safe
// fallback while the material-specific GLB is loading or if it fails.
const ShieldModel = React.forwardRef<THREE.Group, {
  isLefty: boolean;
  goldColor: string;
  shieldScale?: number;
  modelUrl?: string;
}>(({ isLefty, goldColor, shieldScale = SHIELD_SCALE_GLB, modelUrl }, ref) => {
  const procedural = (
    <>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[0.68, 1.15, 0.05]} />
        <meshStandardMaterial color="#881337" roughness={0.4} />
      </mesh>
      <mesh position={[0, 0, 0.028]}>
        <boxGeometry args={[0.7, 1.17, 0.01]} />
        <meshStandardMaterial color={goldColor} metalness={0.8} roughness={0.25} />
      </mesh>
      <mesh castShadow position={[0, 0, 0.06]}>
        <sphereGeometry args={[0.14, 16, 16]} />
        <meshStandardMaterial color={goldColor} metalness={0.9} roughness={0.15} />
      </mesh>
      <mesh position={[0, 0.25, 0.035]}>
        <boxGeometry args={[0.35, 0.05, 0.01]} />
        <meshStandardMaterial color="#fef08a" metalness={0.7} />
      </mesh>
      <mesh position={[0, -0.25, 0.035]}>
        <boxGeometry args={[0.35, 0.05, 0.01]} />
        <meshStandardMaterial color="#fef08a" metalness={0.7} />
      </mesh>
    </>
  );
  const useAsset = !!modelUrl && SUPPORTED_SHIELD_MODEL_PATHS.has(modelUrl);
  return (
    <group ref={ref} position={[0, 0, 0]} rotation={isLefty ? SHIELD_ROTATION_RIGHT_HAND : SHIELD_ROTATION_LEFT_HAND} scale={shieldScale}>
      <group position={[0, 0, 0.13]}>
        {useAsset ? (
          <WeaponGLBErrorBoundary fallback={procedural}>
            <React.Suspense fallback={procedural}>
              <ShieldAssetMesh modelUrl={modelUrl!} />
            </React.Suspense>
          </WeaponGLBErrorBoundary>
        ) : procedural}
      </group>
    </group>
  );
});

// ---------------------------------------------------------------------------
// Animation clip picker (Phase 127).
//
// Clip availability is read from the clip-NAME list, never from drei's
// `actions` map: `actions` entries are lazy getters that return undefined until
// the mixer root (groupRef) is attached, i.e. for the whole first render. An
// actions-based probe therefore missed every candidate on mount and fell
// through to `names[0]` — the combat stance 'Angry' for arena_roman.glb — and
// because neither `actions` nor `names` changes identity for a given clip set,
// the memo never revisited that wrong choice. `names` is built straight from
// the loaded clips, so it is already correct on the first render; the playback
// effect then resolves the real AnimationAction from `actions`, which by then
// is populated.
//
// Last resort when an action's candidates are all absent: `names[0]`, whichever
// clip that happens to be. That is arbitrary, so it is warned once instead of
// being silently assumed to be a valid idle. Before any clips are loaded (empty
// list) the picker returns '' and the memo re-runs when the list arrives, so the
// first arbitrary clip is never locked in.
// ---------------------------------------------------------------------------
const ACTION_CLIP_CANDIDATES: Record<FighterAction, readonly string[]> = {
  idle: ['Fighting_Idle', 'Idle_Sword', 'Idle_Shield', 'Idle_A', 'Idle_Subtle'],
  walk: ['Walk', 'Jog', 'Sprint', 'Crouch_Walk'],
  attack_light: ['Sword_Attack', 'Sword_Regular_A', 'Sword_Regular_Combo', 'Fighting_Right_Jab'],
  attack_heavy: ['Sword_Regular_C', 'Sword_Attack_Air_Vertical', 'Attack_Ground_Pound', 'Melee_Hook'],
  block: ['Defend', 'Sword_Block', 'Idle_Shield', 'Shield_OneShot'],
  dodge: ['Roll', 'Dodge_back', 'Dodge_left', 'Slide'],
  hit: ['Hit_Chest', 'Hit_Head', 'Hit_Knockback'],
  death: ['Death_A', 'Death_B', 'Death_C'],
};

let clipFallbackWarned = false;

/**
 * Pick the animation clip name for an action from the available clip names.
 * Pure and independent of the mixer root, so it is correct on the very first
 * render. Exported so the deterministic verification harness exercises this
 * exact code.
 */
export function resolveActionClip(action: FighterAction, clipNames: readonly string[]): string {
  const candidates = ACTION_CLIP_CANDIDATES[action] ?? ACTION_CLIP_CANDIDATES.idle;
  for (const name of candidates) {
    if (clipNames.includes(name)) return name;
  }
  const fallback = clipNames[0] || '';
  if (fallback && !clipFallbackWarned) {
    clipFallbackWarned = true;
    console.warn(
      `[GladiatorMesh] No mapped clip for action '${action}' (tried ${candidates.join(', ')}); ` +
        `falling back to '${fallback}'.`,
    );
  }
  return fallback;
}

/**
 * PHASE1-WEAPONFEEL — the weapon-aware clip pick. Attacks play the weapon's
 * own clip from the per-weapon map when the body carries it, and fall back
 * to the shipped candidates otherwise; every other action goes straight to
 * the shipped picker. Additive: `resolveActionClip` keeps its signature for
 * the dev harness.
 */
export function resolveWeaponActionClip(
  action: FighterAction,
  clipNames: readonly string[],
  weaponType?: string,
): string {
  if (action === 'attack_light' || action === 'attack_heavy') {
    const feel = getWeaponFeel(weaponType);
    const clip = action === 'attack_light' ? feel.lightClip : feel.heavyClip;
    if (clipNames.includes(clip)) return clip;
  }
  return resolveActionClip(action, clipNames);
}

// Phase 2B.58: Pre-allocated hit-flash colors. Module-level so every
// GladiatorMesh instance shares the same constant Color values instead
// of allocating a new THREE.Color every frame per mesh. These are never
// mutated — the hit-flash logic copies their values into each material's
// own emissive Color via .copy(), so no shared mutable references exist.
const HIT_FLASH_COLOR = new THREE.Color('#ff0000');
const HIT_FLASH_RESET_COLOR = new THREE.Color('#000000');
// CF-6 — the boss telegraph's emissive, on the same path as the hit flash.
const TELEGRAPH_GLOW_COLOR_VALUE = new THREE.Color(TELEGRAPH_GLOW_COLOR);

/**
 * 1. High-Detail Rigged GLB Model Loader with Bone-Attached Equipment
 */
const RomanWarriorGLB: React.FC<{
  fighter: FighterState;
  overrideAction?: FighterState['action'];
  isLeftyMode?: boolean;
  onInvalidModel?: () => void;
  modelUrl?: string;
  positionRef?: React.MutableRefObject<[number, number, number]>;
  rotationRef?: React.MutableRefObject<number>;
  impactRef?: React.MutableRefObject<ImpactState>;
  telegraphGlow?: boolean;
  feetTell?: FeetTell;
}> = ({
  fighter,
  overrideAction,
  isLeftyMode,
  onInvalidModel,
  modelUrl = '/models/arena_roman.glb',
  positionRef,
  rotationRef,
  impactRef,
  telegraphGlow = false,
  feetTell,
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const currentActionName = useRef<string>('');
  const flashTimerRef = useRef(0);
  // 0 = resting, 1 = CF-6 telegraph glow, 2 = hit flash — the emissive mode the
  // materials were last written with (null on the first frame, so the resting
  // values are written once at init).
  const wasFlashActiveRef = useRef<number | null>(null);
  // CF-6 — the materials this instance's emissive path has already collected, so
  // the 2 Hz telegraph pulse is a loop over a short array instead of a per-frame
  // traverse of the whole character.
  const emissiveMaterialsRef = useRef<THREE.MeshStandardMaterial[] | null>(null);
  const lastActionRef = useRef<string>('');
  const shieldGroupRef = useRef<THREE.Group>(null);
  const shieldStrengthRef = useRef(0);

  const gltf = useGameGLTF(modelUrl);

  const hasRiggedCharacter = useMemo(() => {
    if (!gltf || !gltf.scene) return false;
    let meshCount = 0;
    let hasSkinned = false;
    gltf.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) meshCount++;
      if ((obj as THREE.SkinnedMesh).isSkinnedMesh) hasSkinned = true;
    });
    return gltf.animations && gltf.animations.length > 0 && (hasSkinned || meshCount > 6);
  }, [gltf]);

  useEffect(() => {
    if (!hasRiggedCharacter && onInvalidModel) {
      onInvalidModel();
    }
  }, [hasRiggedCharacter, onInvalidModel]);

  const { clonedScene, rightHandBone, leftHandBone } = useMemo(() => {
    const clone = SkeletonUtils.clone(gltf.scene);
    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        const name = child.name.toLowerCase();
        if (name.includes('sword') || name.includes('shield') || name.includes('weapon') || name.includes('gladius')) {
          child.visible = false; // Hide any baked-in duplicate equipment
        }
      }
    });

    let rHand: THREE.Object3D | null = null;
    let lHand: THREE.Object3D | null = null;
    clone.traverse((obj) => {
      if (obj.type === 'Bone') {
        const name = obj.name.toLowerCase();
        if ((name.includes('hand') || name.includes('wrist')) && (name.includes('r') || name.includes('right'))) {
          rHand = obj;
        }
        if ((name.includes('hand') || name.includes('wrist')) && (name.includes('l') || name.includes('left'))) {
          lHand = obj;
        }
      }
    });

    return { clonedScene: clone, rightHandBone: rHand, leftHandBone: lHand };
  }, [gltf.scene]);

  const bodyRigBones = useMemo(() => {
    const coreNames = new Set(['pelvis', 'spine_01']);
    const limbNames = new Set(['upperarm_l', 'upperarm_r', 'thigh_l', 'thigh_r']);
    const bones: Array<{ bone: THREE.Bone; baseScale: THREE.Vector3; group: 'core' | 'limb' }> = [];
    clonedScene.traverse((object) => {
      if ((object as THREE.Bone).isBone !== true) return;
      if (coreNames.has(object.name)) {
        bones.push({ bone: object as THREE.Bone, baseScale: object.scale.clone(), group: 'core' });
      } else if (limbNames.has(object.name)) {
        bones.push({ bone: object as THREE.Bone, baseScale: object.scale.clone(), group: 'limb' });
      }
    });
    return bones;
  }, [clonedScene]);

  const damageProfile = useMemo(
    () => getBodyDamageProfile(fighter.health, fighter.stats.healthMax, fighter.injury),
    [fighter.health, fighter.stats.healthMax, fighter.injury],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: clonedScene is a deliberate trigger: fresh marker meshes per model clone, because the attach effect's cleanup disposes the old ones.
  const damageMarkers = useMemo(() => {
    const definitions = [
      { boneName: 'upperarm_l', position: [0.035, 0.075, 0.025] as [number, number, number], scale: [0.055, 0.035, 0.009] as [number, number, number] },
      { boneName: 'spine_01', position: [0.04, 0.12, 0.025] as [number, number, number], scale: [0.065, 0.042, 0.009] as [number, number, number] },
      { boneName: 'thigh_r', position: [0.03, 0.085, 0.022] as [number, number, number], scale: [0.055, 0.04, 0.01] as [number, number, number] },
    ];
    const skin = new THREE.Color(fighter.skinColor || '#f6d8b8');
    return definitions.map((definition) => {
      const bruise = new THREE.Mesh(
        new THREE.SphereGeometry(1, 14, 10),
        new THREE.MeshStandardMaterial({
          color: '#4b293d',
          roughness: 1,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          side: THREE.DoubleSide,
        }),
      );
      bruise.position.set(...definition.position);
      bruise.scale.set(...definition.scale);
      bruise.renderOrder = 4;
      bruise.castShadow = false;

      const swelling = new THREE.Mesh(
        new THREE.SphereGeometry(1, 14, 10),
        new THREE.MeshStandardMaterial({
          color: skin.clone().lerp(new THREE.Color('#a86a78'), 0.18),
          roughness: 0.95,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          side: THREE.DoubleSide,
        }),
      );
      swelling.position.copy(bruise.position);
      swelling.scale.set(
        definition.scale[0] * 1.12,
        definition.scale[1] * 1.12,
        definition.scale[2] * 2.2,
      );
      swelling.renderOrder = 3;
      swelling.castShadow = false;
      return { boneName: definition.boneName, bruise, swelling };
    });
  }, [clonedScene, fighter.skinColor]);

  useEffect(() => {
    for (const marker of damageMarkers) {
      const bone = clonedScene.getObjectByName(marker.boneName);
      if (!bone || (bone as THREE.Bone).isBone !== true) continue;
      bone.add(marker.swelling);
      bone.add(marker.bruise);
    }
    return () => {
      for (const marker of damageMarkers) {
        marker.swelling.parent?.remove(marker.swelling);
        marker.bruise.parent?.remove(marker.bruise);
        marker.swelling.geometry.dispose();
        marker.bruise.geometry.dispose();
        marker.swelling.material.dispose();
        marker.bruise.material.dispose();
      }
    };
  }, [clonedScene, damageMarkers]);

  useEffect(() => {
    for (const marker of damageMarkers) {
      marker.bruise.visible = damageProfile.bruiseIntensity > 0;
      marker.bruise.material.opacity = damageProfile.bruiseIntensity * 0.72;
      marker.swelling.visible = damageProfile.swellingIntensity > 0;
      marker.swelling.material.opacity = damageProfile.swellingIntensity * 0.24;
    }
  }, [damageMarkers, damageProfile]);

  // The shipped rig has no morph targets and none of its 178 clips animate bone
  // scale. Use its named anatomical joints for a small transverse-only silhouette
  // adjustment; preserve each bone's authored length axis and base scale.
  useEffect(() => {
    const profile = getGladiatorBodyRigProfile(fighter.bodyWeightLb, fighter.physique);
    for (const { bone, baseScale, group } of bodyRigBones) {
      const width = group === 'core' ? profile.coreScale : profile.limbScale;
      bone.scale.set(baseScale.x * width, baseScale.y, baseScale.z * width);
    }
  }, [bodyRigBones, fighter.bodyWeightLb, fighter.physique]);

  // `mixer` is the AnimationMixer drei updates each frame; its own `timeScale`
  // is how the hit-stop holds the animation clock (see the frame loop below).
  // KAYKIT-2/3 — the shared donor (skeleton + 16 CC0 clips, bodies stay
  // ours) retargeted onto this body once; merged ahead of the shipped
  // clips. Empty on any failure, in which case every slot below falls
  // back to the shipped picker — the fallback is structural.
  const donorGltf = useGameGLTF('/models/kaykit_donor.glb');
  const mergedClips = useMemo(
    () => [
      ...buildKayKitClips(clonedScene, donorGltf.scene, donorGltf.animations),
      ...gltf.animations,
    ],
    [clonedScene, donorGltf, gltf.animations],
  );
  const { actions, names, mixer } = useAnimations(mergedClips, groupRef);
  const activeAction = overrideAction || fighter.action;

  // KAYKIT-2/3 transient cues, detected from fighter-state transitions so
  // DuelScene's dispatch is untouched: the net leaving the hand (Throw),
  // Scaevola's phase flipping on the rise (Resurrect), and the Riposte
  // flag being spent by an attack (Block_Attack, visual only).
  const [kayKitCue, setKayKitCue] = useState<KayKitCue | null>(null);
  const prevCueStateRef = useRef({
    netAvailable: fighter.netAvailable,
    isPhase2: fighter.isPhase2,
    riposteReady: fighter.riposteReady,
  });
  useEffect(() => {
    const prev = prevCueStateRef.current;
    let cue: KayKitCue | null = null;
    if (prev.netAvailable === true && fighter.netAvailable === false) cue = 'net_throw';
    else if (!prev.isPhase2 && fighter.isPhase2 && fighter.name.startsWith('Scaevola')) cue = 'resurrect';
    else if (
      prev.riposteReady === true &&
      !fighter.riposteReady &&
      (activeAction === 'attack_light' || activeAction === 'attack_heavy')
    ) cue = 'counter';
    prevCueStateRef.current = {
      netAvailable: fighter.netAvailable,
      isPhase2: fighter.isPhase2,
      riposteReady: fighter.riposteReady,
    };
    if (cue) setKayKitCue(cue);
  }, [fighter.netAvailable, fighter.isPhase2, fighter.riposteReady, fighter.name, activeAction]);
  useEffect(() => {
    if (!kayKitCue) return;
    const timer = setTimeout(() => setKayKitCue(null), kayKitCueMs(kayKitCue));
    return () => clearTimeout(timer);
  }, [kayKitCue]);
  // PHASE1-WEAPONFEEL — the fighter's live weapon type, so an Ignis phase
  // switch that swaps loadout.weapon mid-duel changes the next attack clip
  // too. Attacks resolve through the weapon's own clip; everything else
  // keeps the shipped picker.
  const fighterWeaponType = fighter.loadout?.weapon?.type;

  // Selection is driven by the clip-name list (see resolveActionClip), which is
  // ready on the first render; the effect below resolves the real action.
  const targetClip = useMemo(
    () =>
      resolveKayKitClip(
        {
          action: activeAction,
          weaponType: fighterWeaponType,
          fighterName: fighter.name,
          isPlayer: fighter.isPlayer,
          isBlocking: fighter.isBlocking,
          staggered: (fighter.staggeredTurns ?? 0) > 0,
          cue: kayKitCue,
        },
        names,
      ) ?? resolveWeaponActionClip(activeAction, names, fighterWeaponType),
    [
      activeAction,
      names,
      fighterWeaponType,
      fighter.name,
      fighter.isPlayer,
      fighter.isBlocking,
      fighter.staggeredTurns,
      kayKitCue,
    ],
  );

  useEffect(() => {
    if (!actions || !targetClip) return;
    const nextAction = actions[targetClip];
    if (!nextAction) return;

    if (currentActionName.current && currentActionName.current !== targetClip) {
      const prev = actions[currentActionName.current];
      if (prev) prev.fadeOut(0.14);
    }

    nextAction.reset();
    if (activeAction === 'death') {
      nextAction.setLoop(THREE.LoopOnce, 1);
      nextAction.clampWhenFinished = true;
    } else if (
      kayKitCue !== null ||
      activeAction === 'hit' ||
      activeAction === 'attack_light' ||
      activeAction === 'attack_heavy' ||
      activeAction === 'dodge'
    ) {
      nextAction.setLoop(THREE.LoopOnce, 1);
    } else {
      nextAction.setLoop(THREE.LoopRepeat, Infinity);
    }
    nextAction.fadeIn(0.14).play();
    currentActionName.current = targetClip;
  }, [targetClip, actions, activeAction, kayKitCue]);

  useFrame((state, delta) => {
    if (!groupRef.current) return;

    // Hit-stop. This fighter's animation time is held while a blow is landing:
    // the mixer's own time scale is the exact place for it (`delta * 0`), so
    // every clip on this fighter stops together and the hit reaction's first pose
    // — which the action effect's `reset()` sets, independently of the clock — is
    // the frame that holds. Read from the shared impact ref, so both fighters
    // freeze on the same blow.
    mixer.timeScale = impactAnimationScale(impactRef?.current);

    // Phase 26.1: Apply position/rotation from refs when provided, bypassing
    // React state for smooth per-frame updates without re-rendering the tree.
    if (positionRef) {
      groupRef.current.position.set(positionRef.current[0], positionRef.current[1], positionRef.current[2]);
    }
    if (rotationRef) {
      groupRef.current.rotation.y = rotationRef.current;
    }

    // Detect a new hit via action transition. hitFlashTimer is set to 0.3 by
    // DuelScene on a hit but never decremented, so it alone can't signal a
    // fresh hit — the action prop transitions to 'hit' and later to 'idle'.
    if (fighter.action === 'hit' && lastActionRef.current !== 'hit') {
      flashTimerRef.current = fighter.hitFlashTimer || 0.3;
    }
    lastActionRef.current = fighter.action;

    if (flashTimerRef.current > 0) {
      flashTimerRef.current = Math.max(0, flashTimerRef.current - delta);
    }

    const isHit = flashTimerRef.current > 0;
    // CF-6 — the boss's telegraph glow rides this SAME emissive path: while the
    // telegraph is up the materials pulse TELEGRAPH_GLOW_COLOR at 2 Hz. A landed
    // blow always wins, because it is the brighter, redder flash — so the two can
    // never fight over one material, and a standard fighter (`telegraphGlow`
    // false, no hit) is written exactly as it always was: once, back to rest.
    const isTelegraphing = !isHit && telegraphGlow === true;
    const emissiveMode = isHit ? 2 : isTelegraphing ? 1 : 0;
    // Phase 2B.58: only traverse and update emissive materials when the mode
    // *changes* (activates, expires, or first-frame init), not every frame. The
    // emissive colour is constant while a mode holds, so re-setting it each frame
    // was wasted work; while inactive the materials are already at their resting
    // values. Pre-allocated Color instances replace the per-frame allocations.
    if (emissiveMode !== wasFlashActiveRef.current) {
      wasFlashActiveRef.current = emissiveMode;
      const collected: THREE.MeshStandardMaterial[] = [];
      clonedScene.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mat = (child as THREE.Mesh).material as THREE.MeshStandardMaterial;
          if (mat) {
            mat.emissive.copy(
              emissiveMode === 2
                ? HIT_FLASH_COLOR
                : emissiveMode === 1
                ? TELEGRAPH_GLOW_COLOR_VALUE
                : HIT_FLASH_RESET_COLOR,
            );
            mat.emissiveIntensity =
              emissiveMode === 2
                ? 0.8
                : emissiveMode === 1
                ? telegraphGlowIntensity(state.clock.elapsedTime)
                : 0;
            collected.push(mat);
          }
        }
      });
      emissiveMaterialsRef.current = collected;
    } else if (isTelegraphing) {
      // The pulse proper: the mode is already held, only the intensity moves.
      // A short loop over the collected materials, no traverse and no allocation.
      const mats = emissiveMaterialsRef.current;
      if (mats) {
        const intensity = telegraphGlowIntensity(state.clock.elapsedTime);
        for (let i = 0; i < mats.length; i += 1) {
          mats[i].emissiveIntensity = intensity;
        }
      }
    }

    // --- Phase 111: Shield orientation constraint (disabled by default) ---
    // After the AnimationMixer has updated bone transforms (drei's
    // useAnimations runs its own useFrame before this one), read the shield
    // hand bone's current world quaternion and compute a corrected local
    // rotation for the shield group that keeps the board approximately
    // upright. Strength varies by action and interpolates smoothly.
    if (SHIELD_CONSTRAINT_ENABLED && shieldGroupRef.current) {
      const shieldBone = shieldGroupRef.current.parent;
      if (shieldBone) {
        // Interpolate strength toward target (matches 140ms crossfade rate)
        const targetStrength = SHIELD_CONSTRAINT_STRENGTH[activeAction] ?? 0.5;
        shieldStrengthRef.current = THREE.MathUtils.lerp(
          shieldStrengthRef.current, targetStrength, Math.min(1, delta * 8),
        );

        if (shieldStrengthRef.current > 0.01) {
          // 1. Get hand bone's current world quaternion (mixer already updated)
          shieldBone.updateWorldMatrix(true, false);
          shieldBone.getWorldQuaternion(_cHandQ);

          // 2. Compute current shield world rotation: q_hand × q_base
          const baseQ = isLefty ? SHIELD_BASE_Q_LEFTY : SHIELD_BASE_Q_RIGHTY;
          _cBoardQ.copy(_cHandQ).multiply(baseQ);

          // 3. Extract current board up (+Y) and face normal (+Z) in world
          _cUp.set(0, 1, 0).applyQuaternion(_cBoardQ);
          _cFwd.set(0, 0, 1).applyQuaternion(_cBoardQ);

          // 4. Corrected up (Phase 117). Phase 115 walked the great circle from
          //    the board's up toward world up, blending the walk's axis with the
          //    board's face normal where the walk is ill conditioned. Phase 116
          //    measured the consequence on the real asset: near the antipode the
          //    walk's axis turns by (motion / sin θ) and its blend weight moved
          //    far too fast, so one dodge frame (Roll, left-handed, t ≈ 0.783 s,
          //    hand turning 9.04°) swung the board up by 106.9°.
          //    The corrected up is now produced by a two-factor rotation instead:
          //      factor 1 — rotate u toward uMid, a board-frame direction that is
          //                 perpendicular to world up, about the axis u × uMid;
          //      factor 2 — complete the remaining quarter turn about uMid ×
          //                 world up, whose length is 1 by construction because
          //                 uMid is perpendicular to world up.
          //    Both factor axes are built from the pose alone, so neither
          //    inherits the unstable 1/sin θ direction that caused the flip, and
          //    both factor angles are scaled by strength: strength → 0 recovers
          //    the base orientation, and the strength-1 endpoint lands on world
          //    up exactly (measured error < 1e-6°, at every pose including the
          //    antipode). Below the fade start uMid is exactly u, which makes the
          //    whole construction the plain great-circle walk of Phase 115.
          const theta = Math.acos(THREE.MathUtils.clamp(_cUp.dot(_cWorldUp), -1, 1));
          if (theta < 1e-6) {
            // Board already upright: no correction, no axis to degenerate.
            _cDesUp.copy(_cUp);
          } else {
            const upFade = THREE.MathUtils.smoothstep(
              theta, SHIELD_UPRIGHT_FADE_START, SHIELD_UPRIGHT_FADE_END,
            );

            if (upFade > 0) {
              // Stable board-frame direction perpendicular to world up: the
              // board's face normal and its right axis (u × f), each projected
              // off world up and summed. The sum cannot vanish: the two
              // projections are orthogonal, so |sum|² ≥ 2cos²θ, which is
              // non-zero everywhere except exactly θ = 90° — and there the
              // board's own up projection carries the sum, while θ = 90° sits
              // below the fade start anyway.
              _cMidProj.copy(_cFwd).addScaledVector(_cWorldUp, -_cFwd.dot(_cWorldUp));
              _cAxis.crossVectors(_cUp, _cFwd); // board right axis (unit: u ⟂ f)
              _cMidProjB.copy(_cAxis).addScaledVector(_cWorldUp, -_cAxis.dot(_cWorldUp));
              _cMidAxis.copy(_cMidProjB).add(_cMidProj);
              if (_cMidAxis.lengthSq() > 1e-12) _cMidAxis.normalize();
              else _cMidAxis.copy(_cFwd);

              // uMid = slerp(u, that direction, upFade) — arc interpolation, not
              // a chord blend: a chord cancels when the two are far apart and
              // can swing the waypoint past world up (measured: it pushed uMid
              // to 150° from world up and re-introduced a 1/sin amplification).
              const cosArc = THREE.MathUtils.clamp(_cUp.dot(_cMidAxis), -1, 1);
              const sinArc = Math.sqrt(Math.max(0, 1 - cosArc * cosArc));
              if (sinArc > 1e-6) {
                const arc = Math.atan2(sinArc, cosArc);
                _cMidDir.copy(_cUp).multiplyScalar(Math.sin((1 - upFade) * arc) / sinArc)
                  .addScaledVector(_cMidAxis, Math.sin(upFade * arc) / sinArc);
              } else {
                _cMidDir.copy(_cUp);
              }
              if (_cMidDir.lengthSq() > 1e-12) _cMidDir.normalize();
              else _cMidDir.copy(_cUp);
            } else {
              _cMidDir.copy(_cUp);
            }

            // Factor 1 (u → uMid): angle from the two directions directly, so the
            // sign is fixed by |u × uMid| and no atan2 branch cut is involved.
            _cAxis.crossVectors(_cUp, _cMidDir);
            const sinA1 = _cAxis.length();
            const angle1 = Math.atan2(sinA1, THREE.MathUtils.clamp(_cUp.dot(_cMidDir), -1, 1));
            if (sinA1 > 1e-12) _cAxis.multiplyScalar(1 / sinA1);

            // Factor 2 (uMid → world up): axis uMid × world up, unit because uMid
            // is perpendicular to world up once the fade is on.
            _cFinishAxis.crossVectors(_cMidDir, _cWorldUp);
            const sinA2 = _cFinishAxis.length();
            const angle2 = Math.atan2(sinA2, THREE.MathUtils.clamp(_cMidDir.dot(_cWorldUp), -1, 1));
            if (sinA2 > 1e-12) _cFinishAxis.multiplyScalar(1 / sinA2);
            else _cFinishAxis.crossVectors(_cUp, _cWorldUp).normalize();

            // Apply both factors with their angles scaled by strength (Rodrigues;
            // every object here is preallocated, so the per-frame path allocates
            // nothing).
            const phi1 = sinA1 > 1e-12 ? shieldStrengthRef.current * angle1 : 0;
            _cDesUp.copy(_cUp).multiplyScalar(Math.cos(phi1));
            if (phi1 !== 0) {
              _cTangent.crossVectors(_cAxis, _cUp);
              _cDesUp.addScaledVector(_cTangent, Math.sin(phi1));
            }
            const phi2 = shieldStrengthRef.current * angle2;
            const cosPhi2 = Math.cos(phi2);
            const sinPhi2 = Math.sin(phi2);
            const axial2 = _cFinishAxis.dot(_cDesUp);
            _cTangent.crossVectors(_cFinishAxis, _cDesUp);
            _cDesUp.multiplyScalar(cosPhi2).addScaledVector(_cTangent, sinPhi2)
              .addScaledVector(_cFinishAxis, axial2 * (1 - cosPhi2));

            const desUpLenSq = _cDesUp.lengthSq();
            if (desUpLenSq > 1e-12) _cDesUp.multiplyScalar(1 / Math.sqrt(desUpLenSq));
            else _cDesUp.copy(_cWorldUp);
          }

          // 5. Roll recovery, as one continuous construction rather than a blend
          //    of two references. Blending references is not safe: Phase 114's
          //    two projected vectors are exactly antiparallel whenever the
          //    correction angle is 90° (dot = -ab/|projF||projR| = -1 there), so
          //    a 50/50 blend cancels and flips the facing 180°; and interpolating
          //    two *rotations* instead is ambiguous when they are 180° apart,
          //    which also flips. So:
          //      base   = the shortest (no-twist) rotation carrying the board up
          //               onto the corrected up — always well conditioned, since
          //               its angle is the correction angle (≤ 0.7π for every
          //               strength in the map) and never 180°;
          //      roll   = the signed rotation about the corrected up that would
          //               carry that face normal onto the projected one — i.e.
          //               exactly the Phase 113 projection, where the projection
          //               is well conditioned.
          //    The roll is weighted by that projection's conditioning *and* by how
          //    far the required roll is from the ±π branch cut, where no
          //    interpolation direction is defined. Dropping that second factor was
          //    tried: measured on the real asset it removes the residual half-turn
          //    on Roll at strength 0.7 (158° → 19° facing step) but introduces one
          //    on Backflip/Sword_Attack_Air_Vertical, so the fade stays — the two
          //    factors are a trade between which residual the cut leaves behind,
          //    not a free win. For |roll| ≤ 120° the weight was already 1, so every
          //    pose the game actually plays (idle, walk, block, attack, hit, death)
          //    is unaffected either way.
          //    Because the roll is about the corrected up itself, the corrected
          //    up is untouched by this step, whatever the weight.
          _cDesFwd.copy(_cFwd).addScaledVector(_cDesUp, -_cFwd.dot(_cDesUp));
          const faceLenSq = _cDesFwd.lengthSq();
          const faceProjLen = Math.sqrt(faceLenSq);
          if (faceLenSq > 1e-12) _cDesFwd.multiplyScalar(1 / Math.sqrt(faceLenSq));
          else _cDesFwd.set(0, 0, 0); // no direction to offer; its weight is 0 below

          _cSwingQ.setFromUnitVectors(_cUp, _cDesUp);
          _cDesiredQ.copy(_cSwingQ).multiply(_cBoardQ);
          _cSwingFwd.set(0, 0, 1).applyQuaternion(_cDesiredQ);

          const rollCos = _cSwingFwd.dot(_cDesFwd);
          const rollSin = _cRight.crossVectors(_cDesUp, _cSwingFwd).dot(_cDesFwd);
          const rollAngle = Math.atan2(rollSin, rollCos); // (-π, π], 0 when equal

          //    Conditioning: the projection's direction swings by (pose motion /
          //    |projection|) per frame, so it only deserves full weight while it
          //    is long; and drop it again as the two references approach
          //    opposition, where no interpolation direction is defined.
          const cond = THREE.MathUtils.clamp((faceProjLen - 0.2) / 0.3, 0, 1);
          const align = THREE.MathUtils.clamp((Math.PI - Math.abs(rollAngle)) / (Math.PI / 3), 0, 1);
          const rollWeight = (cond * cond * (3 - 2 * cond)) * (align * align * (3 - 2 * align));
          if (rollWeight > 0) {
            _cRollQ.setFromAxisAngle(_cDesUp, rollWeight * rollAngle);
            _cDesiredQ.premultiply(_cRollQ);
          }

          // 6. Convert to shield-local: q_local = q_hand⁻¹ × q_world_desired, then
          //    bound the correction's own angular rate (Phase 131).
          //    q_local = base × correction, so the per-frame change of the local
          //    quaternion is exactly the correction's contribution — the hand's
          //    motion cancels out of it. The Phase 130 audit measured up to
          //    42°/frame there on the real Roll clip (2520°/s) for a hand turning
          //    16°/frame: the correction direction is re-derived from the pose each
          //    frame, and near θ ≈ 130° the fade-band waypoint sits ~90° away in
          //    azimuth, so a small hand motion swings the correction axis hard.
          //    Capping the rate keeps the constraint a low-frequency bias instead of
          //    a whip. The previous local rotation — per-instance state already
          //    stored on this shield group — anchors the cap; at negligible strength
          //    the branch below resets it to the base rotation, so the limit always
          //    starts and resumes from base without a discontinuity, and the
          //    endpoint behaviour at full strength is untouched (a slow pose is not
          //    rate-limited at all). No allocation: all scratch is module-level.
          _cInvHandQ.copy(_cHandQ).invert();
          _cTargetQ.copy(_cInvHandQ).multiply(_cDesiredQ);
          _cDeltaQ.copy(shieldGroupRef.current.quaternion).invert().multiply(_cTargetQ);
          const correctionStep = 2 * Math.atan2(
            Math.hypot(_cDeltaQ.x, _cDeltaQ.y, _cDeltaQ.z), Math.abs(_cDeltaQ.w),
          );
          const maxCorrectionStep = SHIELD_CORRECTION_MAX_RATE * delta;
          if (correctionStep > maxCorrectionStep) {
            shieldGroupRef.current.quaternion.slerp(_cTargetQ, maxCorrectionStep / correctionStep);
          } else {
            shieldGroupRef.current.quaternion.copy(_cTargetQ);
          }
        } else {
          // Issue C: at negligible strength (e.g. death/fall) the correction
          // stops, but the shield's local quaternion would otherwise stay at
          // the last corrected value — frozen against the animated hand.
          // Restore the normal animation-driven orientation by resetting the
          // LOCAL rotation to the Phase 106 handedness base rotation. The hand
          // bone remains the parent, so the shield keeps following the hand
          // naturally; only the stale correction is removed. The correction at
          // strength → 0 reconstructs this same base orientation
          // (up = current up, forward = current forward), so the handoff across
          // the 0.01 gate is continuous.
          const baseQ = isLefty ? SHIELD_BASE_Q_LEFTY : SHIELD_BASE_Q_RIGHTY;
          shieldGroupRef.current.quaternion.copy(baseQ);
        }
      }
    }
  });

  const baseScale = fighter.meshScale || 1.0;
  const modelCorrection = MODEL_SCALE_CORRECTIONS[fighter.characterModel ?? ''] ?? 1.0;
  const scale = baseScale * modelCorrection;
  const isLefty = isLeftyMode !== undefined ? isLeftyMode : fighter.isLeftyMode || false;
  const weaponItem = fighter.loadout?.weapon;
  const weaponType = weaponItem?.type || 'sword_shield';
  const goldColor = '#f59e0b';

  // The shield is bone-attached via createPortal, so it inherits the outer
  // group's scale (baseScale × modelCorrection). To keep the shield at a
  // constant world size across models (proportional to the corrected visible
  // height), divide the shield scale by the model correction so it cancels
  // out. The weapon is also bone-attached and inherits the same scale, which
  // is correct — weapons should scale with the character.
  const effectiveShieldScale = SHIELD_SCALE_GLB / modelCorrection;

  const weaponModelPath = weaponItem?.modelPath;
  const useWeaponGLB = weaponModelPath != null && SUPPORTED_WEAPON_MODEL_PATHS.has(weaponModelPath);
  const weaponNode = useWeaponGLB
    ? <WeaponGLBRenderer modelUrl={weaponModelPath} weaponType={weaponType} goldColor={goldColor} />
    : <WeaponModel weaponType={weaponType} goldColor={goldColor} />;
  const shieldModelPath = fighter.loadout.shield?.modelPath ?? weaponItem?.shieldModelPath;
  const hasShield = weaponSupportsOffhandShield(weaponType) && (fighter.loadout.shield != null || weaponItem?.shieldModelPath != null);
  const shieldNode = !hasShield ? null : (
    <ShieldModel
      ref={shieldGroupRef}
      isLefty={isLefty}
      goldColor={goldColor}
      shieldScale={effectiveShieldScale}
      modelUrl={shieldModelPath}
    />
  );

  // Anatomical assignment: Righty = Sword in Right Hand, Shield in Left Hand. Lefty = Reversed.
  const rightHandEquipment = isLefty ? shieldNode : weaponNode;
  const leftHandEquipment = isLefty ? weaponNode : shieldNode;

  return (
    <group
      ref={groupRef}
      position={fighter.position}
      rotation={[0, fighter.rotationY, 0]}
      scale={[scale, scale, scale]}
    >
      {/* D-3 — the feet-tell stance. A group's transform costs no draw call and
          adds no mesh: `light` tips the figure forward about its own feet while
          the wind-up is live, `planted` leaves it exactly as it has always been. */}
      <group
        position={[0, feetTell ? FEET_TELL_STANCE[feetTell].drop : 0, feetTell ? FEET_TELL_STANCE[feetTell].forward : 0]}
        rotation={[feetTell ? FEET_TELL_STANCE[feetTell].leanX : 0, 0, 0]}
      >
        <primitive object={clonedScene} />
        {rightHandBone && createPortal(rightHandEquipment, rightHandBone)}
        {leftHandBone && createPortal(leftHandEquipment, leftHandBone)}
      </group>
    </group>
  );
};

/**
 * 2. High-Fidelity Authentic Roman Gladiator
 * Supports standard Right-Handed mode (default) and Lefty Mode:
 * - Default: Right hand holds Gladius weapon, Left hand holds Scutum shield.
 * - Lefty Mode: Left hand holds Gladius weapon, Right hand holds Scutum shield.
 */
const BodyDamagePatch: React.FC<{
  bruiseIntensity: number;
  swellingIntensity: number;
  skinColor: string;
  position: [number, number, number];
  scale: [number, number, number];
}> = ({ bruiseIntensity, swellingIntensity, skinColor, position, scale }) => {
  if (bruiseIntensity <= 0 && swellingIntensity <= 0) return null;
  return (
    <group position={position}>
      {swellingIntensity > 0 && (
        <mesh scale={[scale[0] * 1.15, scale[1] * 1.15, scale[2] * 2.2]} renderOrder={3}>
          <sphereGeometry args={[1, 14, 10]} />
          <meshStandardMaterial
            color={new THREE.Color(skinColor).lerp(new THREE.Color('#a86a78'), 0.18)}
            roughness={0.95}
            transparent
            opacity={swellingIntensity * 0.24}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
      {bruiseIntensity > 0 && (
        <mesh scale={scale} renderOrder={4}>
          <sphereGeometry args={[1, 14, 10]} />
          <meshStandardMaterial
            color="#4b293d"
            roughness={1}
            transparent
            opacity={bruiseIntensity * 0.72}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
    </group>
  );
};

const ProceduralGladiator: React.FC<{
  fighter: FighterState;
  overrideAction?: FighterState['action'];
  isLeftyMode?: boolean;
  positionRef?: React.MutableRefObject<[number, number, number]>;
  rotationRef?: React.MutableRefObject<number>;
  impactRef?: React.MutableRefObject<ImpactState>;
  feetTell?: FeetTell;
}> = ({ fighter, overrideAction, isLeftyMode = false, positionRef, rotationRef, impactRef, feetTell }) => {
  const rootRef = useRef<THREE.Group>(null);
  const hipsRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftKneeRef = useRef<THREE.Group>(null);
  const rightKneeRef = useRef<THREE.Group>(null);
  const crestRef = useRef<THREE.Group>(null);

  const [flashActive, setFlashActive] = useState(false);
  const flashTimerRef = useRef(0);
  const lastActionRef = useRef(fighter.action);
  // This fallback path has no AnimationMixer, so it accumulates its own animation
  // clock — the one the hit-stop holds (see the frame loop below).
  const elapsedRef = useRef(0);

  const activeAction = overrideAction || fighter.action;
  const isLefty = isLeftyMode || fighter.isLeftyMode || false;

  useFrame((_, delta) => {
    // Phase 26.1: Apply position/rotation from refs before any early return.
    if (rootRef.current) {
      if (positionRef) {
        rootRef.current.position.set(positionRef.current[0], positionRef.current[1], positionRef.current[2]);
      }
      if (rotationRef) {
        rootRef.current.rotation.y = rotationRef.current;
      }
    }

    // Hit-stop, for the procedural fallback: the accumulator advances by
    // `delta * impactAnimationScale`, which is `delta * 0` while a blow lands, so
    // the fallback gladiator holds its pose exactly like the rigged one. With no
    // freeze running the multiplier is 1, so `t` is the ordinary elapsed time.
    const t = (elapsedRef.current += delta * impactAnimationScale(impactRef?.current));

    if (!hipsRef.current || !torsoRef.current || !headRef.current) return;

    const weaponArm = isLefty ? leftArmRef : rightArmRef;
    const shieldArm = isLefty ? rightArmRef : leftArmRef;

    if (activeAction === 'walk') {
      const walkSpeed = 9.5;
      const cycle = t * walkSpeed;
      const legSwing = Math.sin(cycle) * 0.7;
      const armSwing = Math.sin(cycle) * 0.5;

      if (leftLegRef.current && rightLegRef.current) {
        leftLegRef.current.rotation.x = legSwing;
        rightLegRef.current.rotation.x = -legSwing;
      }
      if (leftKneeRef.current && rightKneeRef.current) {
        leftKneeRef.current.rotation.x = legSwing > 0 ? legSwing * 0.75 : 0;
        rightKneeRef.current.rotation.x = -legSwing > 0 ? -legSwing * 0.75 : 0;
      }

      const bounce = Math.abs(Math.sin(cycle * 2)) * 0.1;
      hipsRef.current.position.y = bounce;
      torsoRef.current.rotation.x = 0.15;
      torsoRef.current.rotation.y = Math.sin(cycle) * (isLefty ? -0.1 : 0.1);

      if (shieldArm.current) {
        shieldArm.current.rotation.x = -0.42 + armSwing * 0.3;
        shieldArm.current.rotation.y = isLefty ? -0.28 : 0.28;
        shieldArm.current.rotation.z = isLefty ? 0.12 : -0.12;
      }
      if (weaponArm.current) {
        weaponArm.current.rotation.x = -0.28 - armSwing * 0.55;
        weaponArm.current.rotation.y = isLefty ? 0.15 : -0.15;
        weaponArm.current.rotation.z = isLefty ? -0.1 : 0.1;
      }

      headRef.current.rotation.x = -0.12;
      headRef.current.rotation.y = -Math.sin(cycle) * 0.06;

      if (crestRef.current) {
        crestRef.current.rotation.z = Math.sin(cycle * 2) * 0.08;
      }
    } else if (activeAction === 'attack_light') {
      const attackProgress = Math.sin(t * 18);
      if (weaponArm.current) {
        weaponArm.current.rotation.x = -Math.PI / 2.2 + attackProgress * 0.8;
        weaponArm.current.rotation.y = (isLefty ? 0.4 : -0.4) + attackProgress * 0.45;
        weaponArm.current.rotation.z = isLefty ? -0.2 : 0.2;
      }
      if (shieldArm.current) {
        shieldArm.current.rotation.x = -0.55;
        shieldArm.current.rotation.y = isLefty ? -0.4 : 0.4;
      }
      torsoRef.current.rotation.y = attackProgress * (isLefty ? 0.35 : -0.35);
      torsoRef.current.rotation.x = 0.14;
    } else if (activeAction === 'attack_heavy') {
      const heavyProgress = Math.sin(t * 14);
      if (weaponArm.current) {
        weaponArm.current.rotation.x = -Math.PI * 0.8 + heavyProgress * 1.4;
        weaponArm.current.rotation.y = isLefty ? 0.1 : -0.1;
        weaponArm.current.rotation.z = isLefty ? -0.1 : 0.1;
      }
      if (shieldArm.current) {
        shieldArm.current.rotation.x = -0.3;
        shieldArm.current.rotation.y = isLefty ? -0.5 : 0.5;
      }
      torsoRef.current.rotation.x = heavyProgress * 0.28;
    } else if (activeAction === 'block') {
      if (shieldArm.current) {
        shieldArm.current.rotation.x = -Math.PI / 2.2;
        shieldArm.current.rotation.y = isLefty ? -0.58 : 0.58;
        shieldArm.current.rotation.z = isLefty ? 0.2 : -0.2;
      }
      if (weaponArm.current) {
        weaponArm.current.rotation.x = -0.38;
        weaponArm.current.rotation.y = isLefty ? 0.2 : -0.2;
      }
      torsoRef.current.rotation.x = 0.18;
      headRef.current.rotation.x = 0.12;
    } else {
      const breath = Math.sin(t * 2.2) * 0.035;
      hipsRef.current.position.y = breath * 0.5;
      torsoRef.current.rotation.x = breath;
      torsoRef.current.rotation.y = Math.sin(t * 1.1) * 0.035;

      if (shieldArm.current) {
        shieldArm.current.rotation.x = -0.32 + breath;
        shieldArm.current.rotation.y = isLefty ? -0.22 : 0.22;
        shieldArm.current.rotation.z = isLefty ? 0.1 : -0.1;
      }
      if (weaponArm.current) {
        weaponArm.current.rotation.x = -0.22 - breath;
        weaponArm.current.rotation.y = isLefty ? 0.12 : -0.12;
        weaponArm.current.rotation.z = isLefty ? -0.1 : 0.1;
      }
      if (leftLegRef.current && rightLegRef.current) {
        leftLegRef.current.rotation.x = -0.06;
        rightLegRef.current.rotation.x = 0.06;
      }
      if (headRef.current) {
        headRef.current.rotation.y = Math.sin(t * 0.8) * 0.05;
      }
    }

    // Hit flash: detect new hit via action transition and auto-clear.
    if (fighter.action === 'hit' && lastActionRef.current !== 'hit') {
      flashTimerRef.current = fighter.hitFlashTimer || 0.3;
      setFlashActive(true);
    }
    lastActionRef.current = fighter.action;
    if (flashTimerRef.current > 0) {
      flashTimerRef.current = Math.max(0, flashTimerRef.current - delta);
      if (flashTimerRef.current <= 0) {
        setFlashActive(false);
      }
    }
  });

  const scale = fighter.meshScale || 1.0;
  const bodyProfile = getGladiatorBodyRigProfile(fighter.bodyWeightLb, fighter.physique);
  const damageProfile = getBodyDamageProfile(fighter.health, fighter.stats.healthMax, fighter.injury);
  const coreScale = bodyProfile.coreScale;
  const limbScale = bodyProfile.limbScale;
  const isHit = flashActive;
  const tunicColor = isHit ? '#ef4444' : fighter.tunicColor || '#991b1b';
  const bronzeColor = isHit ? '#f87171' : '#b45309';
  const goldColor = isHit ? '#fca5a5' : '#f59e0b';
  const skinColor = isHit ? '#fca5a5' : fighter.skinColor || '#f6d8b8';
  const crestColor = fighter.crestColor || '#b91c1c';

  const weaponItem = fighter.loadout?.weapon;
  const weaponType = weaponItem?.type || 'sword_shield';
  const hasShield = Boolean(
    weaponType === 'sword_shield' ||
    !weaponItem ||
    (weaponItem.name && weaponItem.name.toLowerCase().includes('shield')) ||
    (weaponItem.id && weaponItem.id.toLowerCase().includes('shield'))
  );

  // Sub-component: Dynamic Weapon Renderer (Gladius, Spear, Mace, etc.)
  const RenderEquippedWeapon = (
    <group position={[0, -0.34, 0.08]} rotation={[Math.PI / 2.8, 0, 0]}>
      {weaponType === 'spear' ? (
        // DORY / PILUM SPEAR
        <>
          <mesh castShadow position={[0, -0.2, 0]}>
            <cylinderGeometry args={[0.025, 0.025, 2.1, 10]} />
            <meshStandardMaterial color="#78350f" roughness={0.7} />
          </mesh>
          <mesh castShadow position={[0, 0.9, 0]}>
            <coneGeometry args={[0.065, 0.45, 8]} />
            <meshStandardMaterial color="#f8fafc" metalness={0.95} roughness={0.1} />
          </mesh>
        </>
      ) : weaponType === 'mace' ? (
        // FLUTED ROMAN MACE
        <>
          <mesh castShadow position={[0, 0.1, 0]}>
            <cylinderGeometry args={[0.03, 0.035, 0.85, 8]} />
            <meshStandardMaterial color="#451a03" roughness={0.8} />
          </mesh>
          <mesh castShadow position={[0, 0.52, 0]}>
            <sphereGeometry args={[0.1, 12, 12]} />
            <meshStandardMaterial color={goldColor} metalness={0.9} roughness={0.2} />
          </mesh>
        </>
      ) : (
        // GLADIUS / SPATHA SWORD
        <>
          {/* Pommel */}
          <mesh position={[0, -0.16, 0]}>
            <sphereGeometry args={[0.045, 12, 12]} />
            <meshStandardMaterial color={goldColor} metalness={0.9} roughness={0.2} />
          </mesh>
          {/* Grip */}
          <mesh castShadow position={[0, -0.06, 0]}>
            <cylinderGeometry args={[0.025, 0.028, 0.16, 8]} />
            <meshStandardMaterial color="#78350f" roughness={0.7} />
          </mesh>
          {/* Crossguard */}
          <mesh position={[0, 0.04, 0]}>
            <boxGeometry args={[0.16, 0.04, 0.05]} />
            <meshStandardMaterial color={goldColor} metalness={0.9} roughness={0.2} />
          </mesh>
          {/* Blade */}
          <mesh castShadow position={[0, 0.44, 0]}>
            <boxGeometry args={[0.075, 0.76, 0.016]} />
            <meshStandardMaterial color="#f8fafc" metalness={0.95} roughness={0.1} />
          </mesh>
          {/* Blade Tip */}
          <mesh castShadow position={[0, 0.86, 0]} rotation={[0, 0, Math.PI / 4]}>
            <boxGeometry args={[0.053, 0.053, 0.016]} />
            <meshStandardMaterial color="#f8fafc" metalness={0.95} roughness={0.1} />
          </mesh>
        </>
      )}
    </group>
  );

  // Sub-component: Roman Scutum Shield
  const ScutumShield = (
    <group position={[isLefty ? 0.15 : -0.15, -0.12, 0.2]} rotation={[0, isLefty ? -Math.PI / 4 : Math.PI / 4, 0]}>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[0.68, 1.15, 0.05]} />
        <meshStandardMaterial color="#881337" roughness={0.4} />
      </mesh>
      <mesh position={[0, 0, 0.028]}>
        <boxGeometry args={[0.7, 1.17, 0.01]} />
        <meshStandardMaterial color={goldColor} metalness={0.8} roughness={0.25} />
      </mesh>
      <mesh castShadow position={[0, 0, 0.06]}>
        <sphereGeometry args={[0.14, 16, 16]} />
        <meshStandardMaterial color={goldColor} metalness={0.9} roughness={0.15} />
      </mesh>
      <mesh position={[0, 0.25, 0.035]}>
        <boxGeometry args={[0.35, 0.05, 0.01]} />
        <meshStandardMaterial color="#fef08a" metalness={0.7} />
      </mesh>
      <mesh position={[0, -0.25, 0.035]}>
        <boxGeometry args={[0.35, 0.05, 0.01]} />
        <meshStandardMaterial color="#fef08a" metalness={0.7} />
      </mesh>
    </group>
  );

  return (
    <group
      position={[0, feetTell ? FEET_TELL_STANCE[feetTell].drop : 0, feetTell ? FEET_TELL_STANCE[feetTell].forward : 0]}
      rotation={[feetTell ? FEET_TELL_STANCE[feetTell].leanX : 0, 0, 0]}
    >
    <group
      ref={rootRef}
      position={fighter.position}
      rotation={[0, fighter.rotationY, 0]}
      scale={[scale, scale, scale]}
    >
      <group ref={hipsRef}>
        {/* LOWER TORSO & PTERUGES LEATHER SKIRT */}
        <group position={[0, 1.05, 0]}>
          <mesh castShadow position={[0, 0, 0]}>
            <cylinderGeometry args={[0.34 * coreScale, 0.38 * coreScale, 0.35, 16]} />
            <meshStandardMaterial color={tunicColor} roughness={0.65} />
          </mesh>

          <mesh castShadow position={[0, 0.15, 0]}>
            <cylinderGeometry args={[0.37 * coreScale, 0.37 * coreScale, 0.12, 16]} />
            <meshStandardMaterial color="#78350f" roughness={0.6} />
          </mesh>
          {[0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4, Math.PI, (5 * Math.PI) / 4, (3 * Math.PI) / 2, (7 * Math.PI) / 4].map((rad, i) => (
            <mesh key={`stud-${i}`} position={[Math.sin(rad) * 0.38 * coreScale, 0.15, Math.cos(rad) * 0.38 * coreScale]}>
              <sphereGeometry args={[0.025, 8, 8]} />
              <meshStandardMaterial color={goldColor} metalness={0.8} roughness={0.2} />
            </mesh>
          ))}

          {[-0.22, -0.11, 0, 0.11, 0.22].map((xOffset, i) => (
            <group key={`p-front-${i}`} position={[xOffset * coreScale, -0.15, 0.36 * coreScale]} rotation={[0.12, 0, 0]}>
              <mesh castShadow>
                <boxGeometry args={[0.08 * coreScale, 0.32, 0.02]} />
                <meshStandardMaterial color="#451a03" roughness={0.7} />
              </mesh>
              <mesh position={[0, -0.14, 0.015]}>
                <sphereGeometry args={[0.022, 8, 8]} />
                <meshStandardMaterial color={goldColor} metalness={0.9} roughness={0.2} />
              </mesh>
            </group>
          ))}
        </group>

        {/* CHEST & UPPER BODY (LORICA SEGMENTATA) */}
        <group ref={torsoRef} position={[0, 1.25, 0]}>
          <mesh castShadow position={[0, 0.26, 0]}>
            <cylinderGeometry args={[0.36 * coreScale, 0.33 * coreScale, 0.56, 16]} />
            <meshStandardMaterial color={bronzeColor} metalness={0.85} roughness={0.25} />
          </mesh>

          <mesh castShadow position={[0, 0.34, 0.18]}>
            <boxGeometry args={[0.42 * coreScale, 0.22, 0.14 * coreScale]} />
            <meshStandardMaterial color={bronzeColor} metalness={0.85} roughness={0.25} />
          </mesh>
          <mesh position={[0, 0.36, 0.26]}>
            <boxGeometry args={[0.14 * coreScale, 0.1, 0.02]} />
            <meshStandardMaterial color={goldColor} metalness={0.95} roughness={0.15} />
          </mesh>

          <mesh castShadow position={[-0.38, 0.52, 0]} rotation={[0, 0, 0.25]}>
            <cylinderGeometry args={[0.16 * limbScale, 0.2 * limbScale, 0.18, 12]} />
            <meshStandardMaterial color={bronzeColor} metalness={0.85} roughness={0.25} />
          </mesh>
          <mesh castShadow position={[0.38, 0.52, 0]} rotation={[0, 0, -0.25]}>
            <cylinderGeometry args={[0.16 * limbScale, 0.2 * limbScale, 0.18, 12]} />
            <meshStandardMaterial color={bronzeColor} metalness={0.85} roughness={0.25} />
          </mesh>

          <mesh castShadow position={[0, 0.2, -0.24]} rotation={[-0.05, 0, 0]}>
            <planeGeometry args={[0.7, 0.85]} />
            <meshStandardMaterial color={tunicColor} roughness={0.65} side={THREE.DoubleSide} />
          </mesh>

          {/* HEAD & GALEA HELMET */}
          <group ref={headRef} position={[0, 0.58, 0]}>
            <mesh castShadow position={[0, 0.08, 0]}>
              <cylinderGeometry args={[0.14, 0.16, 0.16, 12]} />
              <meshStandardMaterial color={skinColor} roughness={0.6} />
            </mesh>
            <mesh castShadow position={[0, 0.04, 0.06]}>
              <cylinderGeometry args={[0.18, 0.2, 0.08, 12]} />
              <meshStandardMaterial color={bronzeColor} metalness={0.85} roughness={0.25} />
            </mesh>
            <mesh castShadow position={[0, 0.24, 0.02]}>
              <sphereGeometry args={[0.2, 16, 16]} />
              <meshStandardMaterial color={skinColor} roughness={0.6} />
            </mesh>

            <group position={[0, 0.28, 0.02]}>
              <mesh castShadow position={[0, 0.06, 0]}>
                <sphereGeometry args={[0.23, 16, 16, 0, Math.PI * 2, 0, Math.PI * 0.65]} />
                <meshStandardMaterial color={bronzeColor} metalness={0.9} roughness={0.2} />
              </mesh>
              <mesh castShadow position={[0, 0.02, 0.14]} rotation={[0.2, 0, 0]}>
                <boxGeometry args={[0.34, 0.08, 0.16]} />
                <meshStandardMaterial color={goldColor} metalness={0.9} roughness={0.2} />
              </mesh>
              <mesh castShadow position={[0, -0.06, -0.16]} rotation={[-0.45, 0, 0]}>
                <boxGeometry args={[0.38, 0.14, 0.08]} />
                <meshStandardMaterial color={bronzeColor} metalness={0.9} roughness={0.2} />
              </mesh>
              <mesh castShadow position={[-0.18, -0.08, 0.08]} rotation={[0, 0.15, -0.1]}>
                <boxGeometry args={[0.04, 0.22, 0.14]} />
                <meshStandardMaterial color={bronzeColor} metalness={0.85} roughness={0.25} />
              </mesh>
              <mesh castShadow position={[0.18, -0.08, 0.08]} rotation={[0, -0.15, 0.1]}>
                <boxGeometry args={[0.04, 0.22, 0.14]} />
                <meshStandardMaterial color={bronzeColor} metalness={0.85} roughness={0.25} />
              </mesh>

              {/* CRIMSON CREST */}
              <group ref={crestRef} position={[0, 0.26, 0]}>
                <mesh castShadow position={[0, 0, 0]}>
                  <boxGeometry args={[0.08, 0.08, 0.44]} />
                  <meshStandardMaterial color={goldColor} metalness={0.95} roughness={0.15} />
                </mesh>
                <mesh castShadow position={[0, 0.14, 0.02]} rotation={[0.08, 0, 0]}>
                  <boxGeometry args={[0.06, 0.24, 0.48]} />
                  <meshStandardMaterial color={crestColor} roughness={0.7} />
                </mesh>
                <mesh castShadow position={[0, 0.26, -0.04]}>
                  <boxGeometry args={[0.05, 0.12, 0.42]} />
                  <meshStandardMaterial color={crestColor} roughness={0.75} />
                </mesh>
              </group>
            </group>
          </group>

          {/* LEFT ARM */}
          <group ref={leftArmRef} position={[-0.44 * coreScale, 0.45, 0]}>
            <BodyDamagePatch bruiseIntensity={damageProfile.bruiseIntensity} swellingIntensity={damageProfile.swellingIntensity} skinColor={skinColor} position={[0, -0.12, 0.105]} scale={[0.055, 0.04, 0.012]} />
            {isLefty ? (
              // LEFTY MODE: WEAPON IN LEFT HAND WITH SEGMENTED MANICA ARMOR
              <>
                <mesh castShadow position={[0, -0.12, 0]}>
                  <cylinderGeometry args={[0.12 * limbScale, 0.11 * limbScale, 0.28, 12]} />
                  <meshStandardMaterial color={bronzeColor} metalness={0.85} roughness={0.25} />
                </mesh>
                <group position={[0, -0.28, 0]}>
                  <mesh castShadow position={[0, -0.16, 0]}>
                    <cylinderGeometry args={[0.1 * limbScale, 0.09 * limbScale, 0.32, 12]} />
                    <meshStandardMaterial color={bronzeColor} metalness={0.85} roughness={0.25} />
                  </mesh>
                  <mesh castShadow position={[0, -0.34, 0]}>
                    <sphereGeometry args={[0.07, 10, 10]} />
                    <meshStandardMaterial color={skinColor} roughness={0.6} />
                  </mesh>
                  {RenderEquippedWeapon}
                </group>
              </>
            ) : (
              // DEFAULT (RIGHTY): SHIELD IN ANATOMICAL LEFT HAND
              <>
                <mesh castShadow position={[0, -0.12, 0]}>
                  <cylinderGeometry args={[0.11 * limbScale, 0.1 * limbScale, 0.28, 12]} />
                  <meshStandardMaterial color={skinColor} roughness={0.6} />
                </mesh>
                <group position={[0, -0.28, 0]}>
                  <mesh castShadow position={[0, -0.16, 0]}>
                    <cylinderGeometry args={[0.09 * limbScale, 0.08 * limbScale, 0.32, 12]} />
                    <meshStandardMaterial color="#78350f" roughness={0.7} />
                  </mesh>
                  <mesh castShadow position={[0, -0.34, 0]}>
                    <sphereGeometry args={[0.07, 10, 10]} />
                    <meshStandardMaterial color={skinColor} roughness={0.6} />
                  </mesh>
                  {hasShield && ScutumShield}
                </group>
              </>
            )}
          </group>

          {/* RIGHT ARM */}
          <group ref={rightArmRef} position={[0.44 * coreScale, 0.45, 0]}>
            <BodyDamagePatch bruiseIntensity={damageProfile.bruiseIntensity * 0.8} swellingIntensity={damageProfile.swellingIntensity * 0.8} skinColor={skinColor} position={[0, -0.12, 0.105]} scale={[0.055, 0.04, 0.012]} />
            {isLefty ? (
              // LEFTY MODE: SHIELD IN RIGHT HAND
              <>
                <mesh castShadow position={[0, -0.12, 0]}>
                  <cylinderGeometry args={[0.11 * limbScale, 0.1 * limbScale, 0.28, 12]} />
                  <meshStandardMaterial color={skinColor} roughness={0.6} />
                </mesh>
                <group position={[0, -0.28, 0]}>
                  <mesh castShadow position={[0, -0.16, 0]}>
                    <cylinderGeometry args={[0.09 * limbScale, 0.08 * limbScale, 0.32, 12]} />
                    <meshStandardMaterial color="#78350f" roughness={0.7} />
                  </mesh>
                  <mesh castShadow position={[0, -0.34, 0]}>
                    <sphereGeometry args={[0.07, 10, 10]} />
                    <meshStandardMaterial color={skinColor} roughness={0.6} />
                  </mesh>
                  {hasShield && ScutumShield}
                </group>
              </>
            ) : (
              // DEFAULT (RIGHTY): WEAPON IN ANATOMICAL RIGHT HAND WITH SEGMENTED MANICA ARMOR
              <>
                <mesh castShadow position={[0, -0.12, 0]}>
                  <cylinderGeometry args={[0.12 * limbScale, 0.11 * limbScale, 0.28, 12]} />
                  <meshStandardMaterial color={bronzeColor} metalness={0.85} roughness={0.25} />
                </mesh>
                <group position={[0, -0.28, 0]}>
                  <mesh castShadow position={[0, -0.16, 0]}>
                    <cylinderGeometry args={[0.1 * limbScale, 0.09 * limbScale, 0.32, 12]} />
                    <meshStandardMaterial color={bronzeColor} metalness={0.85} roughness={0.25} />
                  </mesh>
                  <mesh castShadow position={[0, -0.34, 0]}>
                    <sphereGeometry args={[0.07, 10, 10]} />
                    <meshStandardMaterial color={skinColor} roughness={0.6} />
                  </mesh>
                  {RenderEquippedWeapon}
                </group>
              </>
            )}
          </group>
        </group>

        {/* LEGS & CALIGAE SANDALS */}
        <group ref={leftLegRef} position={[-0.2 * coreScale, 0.95, 0]}>
          <BodyDamagePatch bruiseIntensity={damageProfile.bruiseIntensity * 0.85} swellingIntensity={damageProfile.swellingIntensity * 0.85} skinColor={skinColor} position={[0, -0.22, 0.13]} scale={[0.065, 0.05, 0.014]} />
          <mesh castShadow position={[0, -0.22, 0]}>
            <cylinderGeometry args={[0.15 * limbScale, 0.13 * limbScale, 0.42, 12]} />
            <meshStandardMaterial color={skinColor} roughness={0.6} />
          </mesh>
          <group ref={leftKneeRef} position={[0, -0.42, 0]}>
            <mesh castShadow position={[0, 0, 0.04]}>
              <sphereGeometry args={[0.09 * limbScale, 10, 10]} />
              <meshStandardMaterial color={skinColor} roughness={0.6} />
            </mesh>
            <mesh castShadow position={[0, -0.22, 0.02]}>
              <cylinderGeometry args={[0.11 * limbScale, 0.09 * limbScale, 0.42, 12]} />
              <meshStandardMaterial color={bronzeColor} metalness={0.85} roughness={0.25} />
            </mesh>
            <mesh castShadow position={[0, -0.46, 0.08]}>
              <boxGeometry args={[0.14, 0.08, 0.28]} />
              <meshStandardMaterial color="#451a03" roughness={0.8} />
            </mesh>
          </group>
        </group>

        <group ref={rightLegRef} position={[0.2 * coreScale, 0.95, 0]}>
          <BodyDamagePatch bruiseIntensity={damageProfile.bruiseIntensity} swellingIntensity={damageProfile.swellingIntensity} skinColor={skinColor} position={[0, -0.22, 0.13]} scale={[0.065, 0.05, 0.014]} />
          <mesh castShadow position={[0, -0.22, 0]}>
            <cylinderGeometry args={[0.15 * limbScale, 0.13 * limbScale, 0.42, 12]} />
            <meshStandardMaterial color={skinColor} roughness={0.6} />
          </mesh>
          <group ref={rightKneeRef} position={[0, -0.42, 0]}>
            <mesh castShadow position={[0, 0, 0.04]}>
              <sphereGeometry args={[0.09 * limbScale, 10, 10]} />
              <meshStandardMaterial color={skinColor} roughness={0.6} />
            </mesh>
            <mesh castShadow position={[0, -0.22, 0.02]}>
              <cylinderGeometry args={[0.11 * limbScale, 0.09 * limbScale, 0.42, 12]} />
              <meshStandardMaterial color={bronzeColor} metalness={0.85} roughness={0.25} />
            </mesh>
            <mesh castShadow position={[0, -0.46, 0.08]}>
              <boxGeometry args={[0.14, 0.08, 0.28]} />
              <meshStandardMaterial color="#451a03" roughness={0.8} />
            </mesh>
          </group>
        </group>
      </group>
    </group>
    </group>
  );
};

// 3. Error Boundary to catch missing GLB assets and fallback cleanly
class GLTFErrorBoundary extends React.Component<
  {
    fallback: React.ReactNode;
    children: React.ReactNode;
    onError?: (error: Error) => void;
    modelUrl?: string;
  },
  { hasError: boolean; error: Error | null }
> {
  constructor(props: {
    fallback: React.ReactNode;
    children: React.ReactNode;
    onError?: (error: Error) => void;
    modelUrl?: string;
  }) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }
  componentDidUpdate(prevProps: { modelUrl?: string }) {
    if (prevProps.modelUrl !== this.props.modelUrl && this.state.hasError) {
      this.setState({ hasError: false, error: null });
    }
  }
  componentDidCatch(err: unknown) {
    console.warn('[GladiatorMesh] GLB model failed to load, falling back to procedural gladiator:', err);
    if (this.props.onError) {
      const errorObj = err instanceof Error ? err : new Error(String(err));
      this.props.onError(errorObj);
    }
  }
  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

// 4. Main GladiatorMesh Component
export const GladiatorMesh = React.memo(({
  fighter,
  overrideAction,
  isLeftyMode,
  positionRef,
  rotationRef,
  impactRef,
  telegraphGlow,
  feetTell,
  onError,
}: GladiatorMeshProps) => {
  const modelUrl = getEnemyCharacterAsset(fighter.characterModel);
  const glbStatus = useGlbAvailabilityStatus(modelUrl);
  const [loadFailed, setLoadFailed] = useState(false);

  // Reset the failure flag when the model URL changes so a failed model
  // does not force a different valid model onto the procedural fallback.
  // biome-ignore lint/correctness/useExhaustiveDependencies: modelUrl is the deliberate reset trigger described above.
  useEffect(() => {
    setLoadFailed(false);
  }, [modelUrl]);

  // When model is confirmed invalid, notify onError callback
  useEffect(() => {
    if (glbStatus === 'invalid' && onError) {
      onError(new Error(`The gladiator model asset is missing or invalid: ${modelUrl}`));
    }
  }, [glbStatus, modelUrl, onError]);

  const effectiveLefty = isLeftyMode !== undefined ? isLeftyMode : fighter.isLeftyMode;

  // Only fall back to ProceduralGladiator on confirmed failure (invalid asset or load failure).
  // While glbStatus is 'loading', RomanWarriorGLB with useGLTF will suspend naturally,
  // allowing the Suspense boundary to show the loading placeholder instead of flashing
  // the generic procedural gladiator.
  if (glbStatus === 'invalid' || loadFailed) {
    return (
      <ProceduralGladiator
        fighter={fighter}
        overrideAction={overrideAction}
        isLeftyMode={effectiveLefty}
        positionRef={positionRef}
        rotationRef={rotationRef}
        impactRef={impactRef}
        feetTell={feetTell}
      />
    );
  }

  return (
    <GLTFErrorBoundary
      modelUrl={modelUrl}
      onError={(err) => {
        setLoadFailed(true);
        onError?.(err);
      }}
      fallback={
        <ProceduralGladiator
          fighter={fighter}
          overrideAction={overrideAction}
          isLeftyMode={effectiveLefty}
          positionRef={positionRef}
          rotationRef={rotationRef}
          impactRef={impactRef}
          feetTell={feetTell}
        />
      }
    >
      <RomanWarriorGLB
        fighter={fighter}
        overrideAction={overrideAction}
        isLeftyMode={effectiveLefty}
        onInvalidModel={() => {
          setLoadFailed(true);
          onError?.(new Error(`Model ${modelUrl} does not contain a rigged character`));
        }}
        modelUrl={modelUrl}
        positionRef={positionRef}
        rotationRef={rotationRef}
        impactRef={impactRef}
        telegraphGlow={telegraphGlow}
        feetTell={feetTell}
      />
    </GLTFErrorBoundary>
  );
});
