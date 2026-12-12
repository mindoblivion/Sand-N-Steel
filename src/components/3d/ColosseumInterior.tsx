import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStaticCanvasQuality } from '../../hooks/useAdaptiveDpr';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import { ROMAN_SURFACE_PATHS, useRomanTexture } from '../../utils/romanSurfaces';
import * as THREE from 'three';
import {
  getArenaSandTexture,
  getArenaRingPaintTexture,
  getPodiumWallTexture,
  getPodiumInscriptionTexture,
  getArenaTierTexture,
  applyArenaTextureAnisotropy,
} from '../../utils/arenaInteriorTextures';
import { applyDeadZone } from '../../utils/joystickDeadZone';
import { useInteriorInput } from '../../hooks/useInteriorInput';
import { CanvasWebGLMonitor } from '../ui/CanvasWebGLMonitor';
import { WebGLContextErrorBoundary } from '../ui/WebGLContextErrorBoundary';
import { WebGLReadyGuard } from '../ui/WebGLReadyGuard';

/**
 * COLOSSEUM INTERIOR — the enterable empty arena.
 *
 * Click the Colosseum in the city -> this overlay mounts -> the player stands
 * alone on the sand with 50,000 empty seats around them. No opponent, no
 * combat, no crowd: walk the ellipse, take in the cavea, the podium wall, the
 * imperial box and the two gates, then leave back through the Porta
 * Triumphalis (or the HUD button).
 *
 * Trigger pattern: TavernInterior. The city stays mounted underneath (its
 * input is locked via `movementLocked`), and `onExit` simply unmounts this
 * overlay — the player is back at the Colosseum door where they stood.
 *
 * Performance: ~39 meshes, one 1024px shadow-casting light, DPR capped at
 * 1.5, no post-processing — comfortably under the 50-draw-call mobile budget.
 */

/* -------------------------------------------------------------------------- */
/* Pure arena math — DOM-free, covered by `src/utils/colosseumInterior.test.ts` */
/* -------------------------------------------------------------------------- */

/** Semi-axes of the walkable arena ellipse: ~40 x 25 units of sand. */
export const COLOSSEUM_ARENA_RX = 20;
export const COLOSSEUM_ARENA_RZ = 12.5;
/** Spawn: just inside the Porta Triumphalis (east gate), facing west. */
export const COLOSSEUM_SPAWN_X = 15.5;
export const COLOSSEUM_SPAWN_Z = 0;
/**
 * Spawn yaw. Yaw convention everywhere in this file: forward = (sin(yaw),
 * cos(yaw)) — the same convention the city's movement loop uses. -PI/2 faces
 * west (-X), across the arena from the east gate.
 */
export const COLOSSEUM_SPAWN_YAW = -Math.PI / 2;
/** 3D exit: the mouth of the Porta Triumphalis at the arena's east edge. */
export const COLOSSEUM_EXIT_MIN_X = 18.75;
export const COLOSSEUM_EXIT_HALF_WIDTH = 1.6;

/**
 * Clamp a point to the arena ellipse. Points inside are returned unchanged;
 * points outside are pulled back onto the ellipse boundary.
 */
export function clampToArenaEllipse(x: number, z: number): [number, number] {
  const ex = x / COLOSSEUM_ARENA_RX;
  const ez = z / COLOSSEUM_ARENA_RZ;
  const d2 = ex * ex + ez * ez;
  if (d2 <= 1) return [x, z];
  const d = Math.sqrt(d2);
  return [(ex / d) * COLOSSEUM_ARENA_RX, (ez / d) * COLOSSEUM_ARENA_RZ];
}

/**
 * True while the player stands in the gate mouth. Walking back through the
 * Porta Triumphalis is the 3D exit; the spawn sits outside this zone, so the
 * exit cannot fire on entry.
 */
export function isColosseumExit(x: number, z: number): boolean {
  return x >= COLOSSEUM_EXIT_MIN_X && Math.abs(z) <= COLOSSEUM_EXIT_HALF_WIDTH;
}

/* -------------------------------------------------------------------------- */
/* The keeper — Quintus Caecilius Niger, Editor of the Games                   */
/* -------------------------------------------------------------------------- */

/** Niger stands on the sand south of the Porta Triumphalis, clear of the
 * exit mouth (|z| <= 1.6) and inside the walkable ellipse. */
export const NIGER_STATION = {
  id: 'niger',
  label: 'Quintus Caecilius Niger',
  hint: 'Editor of the Games — talk',
  x: 16.5,
  z: -4.5,
  radius: 2.6,
} as const;

/** True when the player is close enough to talk to Niger. */
export function isNearNiger(x: number, z: number): boolean {
  return Math.hypot(x - NIGER_STATION.x, z - NIGER_STATION.z) <= NIGER_STATION.radius;
}

/** Niger — first-visit and repeat lines, verbatim from the keeper registry
 * (id 'quintus_caecilius_niger'). */
export const NIGER_ARENA_FIRST_VISIT =
  'Every laurel in this city passes through my hands. Fight well, and I will make sure the crowd knows your name before you do.';
export const NIGER_ARENA_REPEAT =
  'The crowd asked for you by name today. By name, gladiator. Do not waste it.';
export const NIGER_ARENA_TOPICS = [
  {
    id: 'games',
    label: 'Ask about the games',
    line: 'I set the lists, I weigh the purses, I decide whose name the herald shouts first. The sand decides the rest — it always has.',
  },
  {
    id: 'crowd',
    label: 'Ask about the crowd',
    line: 'Fifty thousand seats, and every one of them an opinion. Give them a fight worth the walk home and they will carry your name further than any herald.',
  },
] as const;

/* -------------------------------------------------------------------------- */
/* Geometry constants (DOM-free)                                               */
/* -------------------------------------------------------------------------- */

/** z squash that turns the circular primitives into the arena ellipse. */
const SQUASH = COLOSSEUM_ARENA_RZ / COLOSSEUM_ARENA_RX;

const PODIUM_BASE_RX = 20.4;
const PODIUM_TOP_RX = 21.4;
const PODIUM_H = 2;

const TIER_COUNT = 3;
const TIER_RUN = 4.8;
const TIER_RISE = 2.4;
const TIER_BASE_RX = 21.4;

const FACADE_RX = 35.8;
const FACADE_H = 6.5;

const PLAYER_SPEED = 3.8;
const CAMERA_DISTANCE = 6.4;
const CAMERA_HEIGHT = 3.6;

const TRAVERTINE = '#d3bd97';
const TRAVERTINE_DARK = '#b39a72';

interface ColosseumTextures {
  sand?: THREE.Texture;
  ringPaint?: THREE.Texture;
  podium?: THREE.Texture;
  inscription?: THREE.Texture;
  tier?: THREE.Texture;
}

/**
 * The reused arena-interior textures. Sand / podium / inscription / tier are
 * cloned before tiling: the module cache is shared with DuelArena, and the
 * repeats below belong to this scene alone.
 */
function useColosseumTextures(): ColosseumTextures {
  return useMemo(() => {
    const cloneTiled = (t: THREE.CanvasTexture | null, rx: number, ry: number) => {
      if (!t) return undefined;
      const c = t.clone();
      c.wrapS = THREE.RepeatWrapping;
      c.wrapT = THREE.RepeatWrapping;
      c.repeat.set(rx, ry);
      c.anisotropy = 4;
      c.needsUpdate = true;
      return c;
    };
    return {
      sand: cloneTiled(getArenaSandTexture(), 3, 2),
      ringPaint: getArenaRingPaintTexture() ?? undefined,
      podium: cloneTiled(getPodiumWallTexture(), 10, 1),
      inscription: cloneTiled(getPodiumInscriptionTexture(), 8, 1),
      tier: cloneTiled(getArenaTierTexture(), 12, 1),
    };
  }, []);
}

/** Warm-afternoon sky gradient for the open-air dome (canvas-local, tiny). */
function useSkyDomeTexture(): THREE.CanvasTexture | undefined {
  return useMemo(() => {
    if (typeof document === 'undefined') return undefined;
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 256;
    const ctx = c.getContext('2d');
    if (!ctx) return undefined;
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0.0, '#5d8cc2');
    g.addColorStop(0.55, '#a9c7e3');
    g.addColorStop(0.78, '#f4d9a6');
    g.addColorStop(1.0, '#f8e7c2');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, 256);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
}

/* -------------------------------------------------------------------------- */
/* The building — sand, podium, 3-tier cavea, facade, box and gates (33 meshes) */
/* -------------------------------------------------------------------------- */

/** Scattered cushions left on the tier-0 bank (rho ~23.6, y on the slope). */
const CUSHIONS: { pos: [number, number, number]; rot: number; color: string }[] = [
  { pos: [-18.08, 3.18, 9.48], rot: 0.5, color: '#8f1f2e' },
  { pos: [18.08, 3.18, 9.48], rot: -0.9, color: '#c9963c' },
];

/** Discarded programs fluttered down onto the sand. */
const PROGRAMS: { pos: [number, number]; rot: number }[] = [
  { pos: [5, 3], rot: 0.4 },
  { pos: [-8, -5], rot: 2.1 },
  { pos: [12, -7], rot: -1.2 },
  { pos: [-3, 9], rot: 1.1 },
  { pos: [0.5, -11], rot: -2.6 },
];

function ArenaShell({ tex }: { tex: ColosseumTextures }) {
  const skyTex = useSkyDomeTexture();
  // ROMAN-SURFACES: CC0 stone/marble/sand over the plain travertine/sand
  // materials; undefined until loaded, so the canvas/colour look is the fallback.
  const stoneMap = useRomanTexture(ROMAN_SURFACE_PATHS.stoneDiffuse, [18, 3], true);
  const stoneNormal = useRomanTexture(ROMAN_SURFACE_PATHS.stoneNormal, [18, 3], false);
  const marbleMap = useRomanTexture(ROMAN_SURFACE_PATHS.marbleDiffuse, [3, 1], true);
  const marbleNormal = useRomanTexture(ROMAN_SURFACE_PATHS.marbleNormal, [3, 1], false);
  const sandMap = useRomanTexture(ROMAN_SURFACE_PATHS.sandDiffuse, [10, 6], true);
  const sandNormal = useRomanTexture(ROMAN_SURFACE_PATHS.sandNormal, [10, 6], false);
  // CC0-SURFACES-2: paving arena surround + ashlar podium (fallback = flat/canvas).
  const pavingMap = useRomanTexture(ROMAN_SURFACE_PATHS.pavingDiffuse, [40, 40], true);
  const pavingNormal = useRomanTexture(ROMAN_SURFACE_PATHS.pavingNormal, [40, 40], false);
  const ashlarMap = useRomanTexture(ROMAN_SURFACE_PATHS.ashlarDiffuse, [12, 1], true);
  const ashlarNormal = useRomanTexture(ROMAN_SURFACE_PATHS.ashlarNormal, [12, 1], false);
  const tiers = useMemo(
    () =>
      Array.from({ length: TIER_COUNT }, (_, i) => ({
        key: i,
        bottomRx: TIER_BASE_RX + i * TIER_RUN,
        topRx: TIER_BASE_RX + (i + 1) * TIER_RUN,
        y: PODIUM_H + i * TIER_RISE + TIER_RISE / 2,
      })),
    []
  );
  const facadeY = PODIUM_H + TIER_COUNT * TIER_RISE;

  return (
    <group>
      {/* open-air sky dome */}
      <mesh scale={[1, 0.55, 1]}>
        <sphereGeometry args={[220, 24, 16]} />
        <meshBasicMaterial map={skyTex} side={THREE.BackSide} fog={false} depthWrite={false} />
      </mesh>
      {/* outer ground so the horizon is not void */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]} receiveShadow>
        <circleGeometry args={[220, 48]} />
        <meshStandardMaterial map={pavingMap} normalMap={pavingNormal} color={pavingMap ? "#d8c9ae" : "#a3906c"} roughness={0.95} />
      </mesh>

      {/* arena sand — the walkable ellipse */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} scale={[1, SQUASH, 1]} receiveShadow>
        <circleGeometry args={[COLOSSEUM_ARENA_RX, 72]} />
        <meshStandardMaterial map={sandMap ?? tex.sand} normalMap={sandNormal} roughness={1} />
      </mesh>
      {/* painted red center circle — DuelArena's ring alpha map on a radius-20 disc */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[20, 72]} />
        <meshStandardMaterial
          color="#b91c1c"
          alphaMap={tex.ringPaint}
          transparent
          depthWrite={false}
          roughness={0.9}
        />
      </mesh>

      {/* podium wall (~2u) separating sand from seats */}
      <mesh position={[0, PODIUM_H / 2, 0]} scale={[1, 1, SQUASH]} receiveShadow castShadow>
        <cylinderGeometry args={[PODIUM_TOP_RX, PODIUM_BASE_RX, PODIUM_H, 72, 1, true]} />
        <meshStandardMaterial map={ashlarMap ?? tex.podium} normalMap={ashlarNormal} roughness={0.9} side={THREE.DoubleSide} />
      </mesh>
      {/* inscription band (SPQR ...) around the top of the podium */}
      <mesh position={[0, 1.55, 0]} scale={[1, 1, SQUASH]}>
        <cylinderGeometry args={[PODIUM_TOP_RX + 0.12, PODIUM_TOP_RX + 0.12, 0.8, 72, 1, true]} />
        <meshStandardMaterial map={tex.inscription} roughness={0.85} side={THREE.DoubleSide} />
      </mesh>

      {/* 3-tier cavea — sloped stone banks, EMPTY (no crowd: it is not fight day) */}
      {tiers.map((t) => (
        <mesh key={t.key} position={[0, t.y, 0]} scale={[1, 1, SQUASH]} receiveShadow castShadow>
          <cylinderGeometry args={[t.topRx, t.bottomRx, TIER_RISE, 72, 1, true]} />
          <meshStandardMaterial map={tex.tier} roughness={0.95} side={THREE.DoubleSide} />
        </mesh>
      ))}

      {/* outer facade wall above the top tier, with cornice */}
      <mesh position={[0, facadeY + FACADE_H / 2, 0]} scale={[1, 1, SQUASH]} castShadow>
        <cylinderGeometry args={[FACADE_RX + 0.8, FACADE_RX, FACADE_H, 72, 1, true]} />
        <meshStandardMaterial color={TRAVERTINE} map={stoneMap} normalMap={stoneNormal} roughness={0.9} side={THREE.DoubleSide} />
      </mesh>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, facadeY + FACADE_H, 0]}
        scale={[1, SQUASH, 1]}
      >
        <ringGeometry args={[FACADE_RX, FACADE_RX + 1.4, 72]} />
        <meshStandardMaterial color={TRAVERTINE_DARK} roughness={0.9} side={THREE.DoubleSide} />
      </mesh>

      {/* PULVINAR — the imperial box on the north side: dressed box, crimson
          canopy with gold trim, empty throne */}
      <group>
        <mesh position={[0, 4.9, -16.4]} castShadow receiveShadow>
          <boxGeometry args={[6.5, 0.8, 3.6]} />
          <meshStandardMaterial color="#d8cfb8" map={marbleMap} normalMap={marbleNormal} roughness={0.85} />
        </mesh>
        {[-2.8, 2.8].map((px) => (
          <mesh key={px} position={[px, 6.8, -17.6]} castShadow>
            <cylinderGeometry args={[0.12, 0.12, 3, 8]} />
            <meshStandardMaterial color="#6b5a3e" roughness={0.6} metalness={0.4} />
          </mesh>
        ))}
        <mesh position={[0, 8.35, -17.3]} rotation={[0.08, 0, 0]} castShadow>
          <boxGeometry args={[6.6, 0.12, 3.2]} />
          <meshStandardMaterial color="#8f1f2e" roughness={0.9} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, 8.26, -15.75]}>
          <boxGeometry args={[6.6, 0.14, 0.14]} />
          <meshStandardMaterial color="#d4a017" roughness={0.4} metalness={0.55} />
        </mesh>
        <mesh position={[0, 5.75, -16.9]} castShadow>
          <boxGeometry args={[1.3, 0.9, 1.1]} />
          <meshStandardMaterial color="#e0d6bd" roughness={0.8} />
        </mesh>
        <mesh position={[0, 6.6, -17.4]} castShadow>
          <boxGeometry args={[1.3, 1.3, 0.22]} />
          <meshStandardMaterial color="#e0d6bd" roughness={0.8} />
        </mesh>
      </group>

      {/* PORTA TRIUMPHALIS — east, the great arch; spawn and 3D exit */}
      <group>
        {[-2.65, 2.65].map((pz) => (
          <mesh key={pz} position={[21.5, 2.6, pz]} castShadow receiveShadow>
            <boxGeometry args={[1.7, 5.2, 1.7]} />
            <meshStandardMaterial color={TRAVERTINE} roughness={0.9} />
          </mesh>
        ))}
        <mesh position={[21.5, 5.2, 0]} rotation={[0, Math.PI / 2, 0]} castShadow>
          <torusGeometry args={[2.65, 0.85, 12, 24, Math.PI]} />
          <meshStandardMaterial color={TRAVERTINE} roughness={0.9} />
        </mesh>
        <mesh position={[21.5, 7.1, 0]} castShadow>
          <boxGeometry args={[1.9, 1.3, 7]} />
          <meshStandardMaterial color={TRAVERTINE_DARK} roughness={0.9} />
        </mesh>
      </group>

      {/* PORTA LIBITINARIA — west, smaller and darker; flavour only */}
      <group>
        {[-1.85, 1.85].map((pz) => (
          <mesh key={pz} position={[-21.5, 1.9, pz]} castShadow>
            <boxGeometry args={[1.3, 3.8, 1.3]} />
            <meshStandardMaterial color="#57504a" roughness={0.95} />
          </mesh>
        ))}
        <mesh position={[-21.5, 3.8, 0]} rotation={[0, Math.PI / 2, 0]} castShadow>
          <torusGeometry args={[1.85, 0.65, 10, 20, Math.PI]} />
          <meshStandardMaterial color="#57504a" roughness={0.95} />
        </mesh>
        <mesh position={[-22.3, 1.8, 0]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[3.2, 3.6]} />
          <meshStandardMaterial color="#0b0b0e" roughness={1} />
        </mesh>
      </group>

      {/* life: cushions on the bank, discarded programs on the sand */}
      {CUSHIONS.map((c, i) => (
        <mesh key={i} position={c.pos} rotation={[0, c.rot, 0]} castShadow>
          <boxGeometry args={[0.55, 0.14, 0.4]} />
          <meshStandardMaterial color={c.color} roughness={0.9} />
        </mesh>
      ))}
      {PROGRAMS.map((p, i) => (
        <mesh key={i} position={[p.pos[0], 0.035, p.pos[1]]} rotation={[0, p.rot, 0]}>
          <boxGeometry args={[0.32, 0.03, 0.42]} />
          <meshStandardMaterial color="#d9c9a8" roughness={0.95} />
        </mesh>
      ))}
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/* Niger — the Editor on the sand, procedural keeper NPC with talk marker       */
/* -------------------------------------------------------------------------- */

function NigerNPC() {
  const marker = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const t = performance.now() / 1000;
    if (marker.current) {
      marker.current.position.y = 2.5 + Math.sin(t * 2.4) * 0.12;
      marker.current.rotation.y = t * 1.8;
    }
  });
  return (
    <group position={[NIGER_STATION.x, 0, NIGER_STATION.z]} rotation={[0, -Math.PI / 3, 0]}>
      <mesh position={[-0.14, 0.38, 0]} castShadow>
        <boxGeometry args={[0.2, 0.76, 0.22]} />
        <meshStandardMaterial color="#3a2e22" roughness={1} />
      </mesh>
      <mesh position={[0.14, 0.38, 0]} castShadow>
        <boxGeometry args={[0.2, 0.76, 0.22]} />
        <meshStandardMaterial color="#3a2e22" roughness={1} />
      </mesh>
      {/* Editor's white toga with the purple border of his office */}
      <mesh position={[0, 1.05, 0]} castShadow>
        <cylinderGeometry args={[0.32, 0.42, 0.85, 12]} />
        <meshStandardMaterial color="#e8e0cc" roughness={0.92} />
      </mesh>
      <mesh position={[0, 1.12, 0.34]} rotation={[0, 0, 0.55]}>
        <boxGeometry args={[0.62, 0.1, 0.04]} />
        <meshStandardMaterial color="#5b2a6e" roughness={0.85} />
      </mesh>
      {/* The editor's tablet — the lists themselves */}
      <mesh position={[-0.42, 1.08, 0.14]} rotation={[0.35, 0.2, 0.15]}>
        <boxGeometry args={[0.36, 0.46, 0.05]} />
        <meshStandardMaterial color="#8a6a42" roughness={0.9} />
      </mesh>
      <mesh position={[0.42, 1.12, 0.05]} rotation={[0.25, 0, -0.3]}>
        <cylinderGeometry args={[0.09, 0.08, 0.62, 8]} />
        <meshStandardMaterial color="#e8e0cc" roughness={0.92} />
      </mesh>
      <mesh position={[0, 1.72, 0]} castShadow>
        <sphereGeometry args={[0.22, 14, 14]} />
        <meshStandardMaterial color="#b9825b" roughness={0.8} />
      </mesh>
      <mesh position={[0, 1.86, -0.04]}>
        <sphereGeometry args={[0.225, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
        <meshStandardMaterial color="#4a4038" roughness={1} />
      </mesh>
      <mesh ref={marker} position={[0, 2.5, 0]}>
        <octahedronGeometry args={[0.14]} />
        <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={1.4} />
      </mesh>
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/* Player — third-person figure, WASD/stick movement, chase camera              */
/* -------------------------------------------------------------------------- */

function ColosseumPlayerRig({
  onExitRef,
  keysRef,
  stickRef,
  onPosition,
}: {
  onExitRef: { current: () => void };
  keysRef: { current: Record<string, boolean> };
  stickRef: { current: { x: number; y: number } };
  onPosition?: (x: number, z: number) => void;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const armLRef = useRef<THREE.Group>(null);
  const armRRef = useRef<THREE.Group>(null);
  const posRef = useRef<[number, number]>([COLOSSEUM_SPAWN_X, COLOSSEUM_SPAWN_Z]);
  const yawRef = useRef<number>(COLOSSEUM_SPAWN_YAW);
  const camYawRef = useRef<number>(COLOSSEUM_SPAWN_YAW);
  const exitedRef = useRef(false);
  const walkPhaseRef = useRef(0);
  const camTargetRef = useRef(new THREE.Vector3());
  const { camera } = useThree();

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.08);
    const k = keysRef.current;
    let ix = 0;
    let iz = 0;
    if (k['KeyW'] || k['ArrowUp']) iz -= 1;
    if (k['KeyS'] || k['ArrowDown']) iz += 1;
    if (k['KeyA'] || k['ArrowLeft']) ix -= 1;
    if (k['KeyD'] || k['ArrowRight']) ix += 1;
    const stick = stickRef.current;
    const joystick = applyDeadZone(stick.x, stick.y);
    ix += joystick.x;
    iz += joystick.z;
    const len = Math.hypot(ix, iz);
    const moving = len > 0.05;

    if (moving) {
      const nx = ix / Math.max(1, len);
      const nz = iz / Math.max(1, len);
      const mag = Math.min(1, len);
      // camera-relative, like the city: stick/key up is away from the camera
      const cy = camYawRef.current;
      const fx = Math.sin(cy);
      const fz = Math.cos(cy);
      const rx = -Math.cos(cy);
      const rz = Math.sin(cy);
      const wx = nx * rx - nz * fx;
      const wz = nx * rz - nz * fz;
      const speed = PLAYER_SPEED * mag;
      const [px, pz] = clampToArenaEllipse(
        posRef.current[0] + wx * speed * delta,
        posRef.current[1] + wz * speed * delta
      );
      posRef.current = [px, pz];
      // smooth-turn toward the movement direction
      const targetYaw = Math.atan2(wx, wz);
      let dy = targetYaw - yawRef.current;
      while (dy < -Math.PI) dy += Math.PI * 2;
      while (dy > Math.PI) dy += Math.PI * 2;
      yawRef.current += dy * Math.min(1, delta * 11);
      walkPhaseRef.current += delta * 9 * mag;
      // 3D exit: walking back through the Porta Triumphalis
      if (!exitedRef.current && isColosseumExit(px, pz)) {
        exitedRef.current = true;
        // Defer unmount to next tick to avoid synchronously unmounting R3F root during update
        setTimeout(() => onExitRef.current(), 0);
        return;
      }
    }

    // chase camera eases behind the player's heading
    let cyaw = yawRef.current - camYawRef.current;
    while (cyaw < -Math.PI) cyaw += Math.PI * 2;
    while (cyaw > Math.PI) cyaw += Math.PI * 2;
    camYawRef.current += cyaw * Math.min(1, delta * (moving ? 2.4 : 0.9));

    const [px, pz] = posRef.current;
    onPosition?.(px, pz);
    const bob = moving ? Math.abs(Math.sin(walkPhaseRef.current)) * 0.07 : 0;
    const root = rootRef.current;
    if (root) {
      root.position.set(px, bob, pz);
      root.rotation.y = yawRef.current;
    }
    const swing = moving ? Math.sin(walkPhaseRef.current) * 0.55 : 0;
    if (armLRef.current) armLRef.current.rotation.x = swing;
    if (armRRef.current) armRRef.current.rotation.x = -swing;

    camTargetRef.current.set(
      px - Math.sin(camYawRef.current) * CAMERA_DISTANCE,
      CAMERA_HEIGHT,
      pz - Math.cos(camYawRef.current) * CAMERA_DISTANCE
    );
    camera.position.lerp(camTargetRef.current, Math.min(1, delta * 5));
    camera.lookAt(px, 1.5, pz);
  });

  return (
    <group
      ref={rootRef}
      position={[COLOSSEUM_SPAWN_X, 0, COLOSSEUM_SPAWN_Z]}
      rotation={[0, COLOSSEUM_SPAWN_YAW, 0]}
    >
      <mesh position={[-0.13, 0.28, 0]} castShadow>
        <boxGeometry args={[0.17, 0.56, 0.17]} />
        <meshStandardMaterial color="#5a3d28" roughness={0.9} />
      </mesh>
      <mesh position={[0.13, 0.28, 0]} castShadow>
        <boxGeometry args={[0.17, 0.56, 0.17]} />
        <meshStandardMaterial color="#5a3d28" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.86, 0]} castShadow>
        <cylinderGeometry args={[0.24, 0.3, 0.62, 10]} />
        <meshStandardMaterial color="#9a2b2b" roughness={0.85} />
      </mesh>
      <group ref={armLRef} position={[-0.36, 1.12, 0]}>
        <mesh position={[0, -0.24, 0]} castShadow>
          <boxGeometry args={[0.13, 0.5, 0.13]} />
          <meshStandardMaterial color="#c9986a" roughness={0.8} />
        </mesh>
      </group>
      <group ref={armRRef} position={[0.36, 1.12, 0]}>
        <mesh position={[0, -0.24, 0]} castShadow>
          <boxGeometry args={[0.13, 0.5, 0.13]} />
          <meshStandardMaterial color="#c9986a" roughness={0.8} />
        </mesh>
      </group>
      <mesh position={[0, 1.36, 0]} castShadow>
        <sphereGeometry args={[0.17, 12, 10]} />
        <meshStandardMaterial color="#c9986a" roughness={0.75} />
      </mesh>
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/* Overlay component                                                           */
/* -------------------------------------------------------------------------- */

export interface ColosseumInteriorProps {
  onExit: () => void;
  /** Record the keeper's first-visit line (K1 pattern). */
  onRecordKeeperVisit?: (keeperId: string) => void;
}

export const ColosseumInterior: React.FC<ColosseumInteriorProps> = ({ onExit, onRecordKeeperVisit }) => {
  const canvasQuality = useStaticCanvasQuality(); // MO-360: preset DPR cap + shadow tier
  const onExitRef = useRef(onExit);
  const onRecordKeeperVisitRef = useRef(onRecordKeeperVisit);
  useEffect(() => {
    onExitRef.current = onExit;
    onRecordKeeperVisitRef.current = onRecordKeeperVisit;
  });

  const playerPosRef = useRef({ x: COLOSSEUM_SPAWN_X, z: COLOSSEUM_SPAWN_Z });
  const nearNigerRef = useRef(false);
  const talkingRef = useRef(false);
  const metNigerRef = useRef(false);
  const [nearNiger, setNearNiger] = useState(false);
  const [talking, setTalking] = useState(false);
  const [nigerLine, setNigerLine] = useState<string>(NIGER_ARENA_FIRST_VISIT);

  useEffect(() => {
    const id = window.setInterval(() => {
      const near = isNearNiger(playerPosRef.current.x, playerPosRef.current.z);
      if (near !== nearNigerRef.current) {
        nearNigerRef.current = near;
        setNearNiger(near);
      }
    }, 200);
    return () => window.clearInterval(id);
  }, []);

  const startTalking = () => {
    if (!metNigerRef.current) {
      metNigerRef.current = true;
      setNigerLine(NIGER_ARENA_FIRST_VISIT);
      onRecordKeeperVisitRef.current?.('quintus_caecilius_niger');
    } else {
      setNigerLine(NIGER_ARENA_REPEAT);
    }
    talkingRef.current = true;
    setTalking(true);
  };
  const stopTalking = () => {
    talkingRef.current = false;
    setTalking(false);
  };
  const interactRef = useRef(() => {});
  interactRef.current = () => {
    if (nearNigerRef.current && !talkingRef.current) startTalking();
  };

  const {
    keysRef: keysPressed,
    stickRef,
    joystickRef,
    joystickKnobRef,
    joystickHandlers,
  } = useInteriorInput({
    locked: talking,
    onInteract: () => interactRef.current(),
    onEscape: () => {
      if (talkingRef.current) stopTalking();
      else setTimeout(() => onExitRef.current(), 0);
    },
  });

  const textures = useColosseumTextures();

  return (
    <div
      className="fixed inset-0 z-[95] bg-neutral-950 overflow-hidden select-none"
      role="dialog"
      aria-modal="true"
      aria-label="The Colosseum — empty arena"
    >
      <WebGLReadyGuard
        sceneName="ColosseumInterior"
        fallbackTitle="Colosseum WebGL Error"
        onFallbackTo2D={onExit}
      >
        <WebGLContextErrorBoundary
          sceneName="ColosseumInterior"
          fallbackTitle="Colosseum WebGL Error"
          onFallbackTo2D={onExit}
        >
          <Canvas
            shadows={canvasQuality.shadowCasting}
            dpr={canvasQuality.dpr}
            camera={{ position: [21.9, 3.6, 0], fov: 55, near: 0.1, far: 260 }}
            gl={{ antialias: false, powerPreference: 'low-power' }}
            onCreated={({ gl }) => {
              gl.outputColorSpace = THREE.SRGBColorSpace;
              gl.toneMapping = THREE.ACESFilmicToneMapping;
              gl.toneMappingExposure = 1.06;
              applyArenaTextureAnisotropy(gl);
            }}
          >
            <CanvasWebGLMonitor sceneName="ColosseumInterior" />
            <fog attach="fog" args={['#e9d6ab', 70, 180]} />
            {/* warm afternoon light */}
            <hemisphereLight args={['#bcd7ff', '#8a7a5f', 0.55]} />
            <directionalLight
              position={[-28, 26, 18]}
              intensity={2.4}
              color="#ffdcb0"
              castShadow
              shadow-mapSize={[1024, 1024]}
              shadow-camera-left={-34}
              shadow-camera-right={34}
              shadow-camera-top={34}
              shadow-camera-bottom={-34}
              shadow-camera-near={1}
              shadow-camera-far={100}
              shadow-bias={-0.0004}
            />
            <directionalLight position={[22, 14, -20]} intensity={0.4} color="#cfe4ff" />
            {/* ROMAN-SURFACES: procedural Lightformer IBL (RaceScene/city pattern,
                resolution 256, frames=1) — no HDRI file, no CDN. This interior's
                fixed warm-afternoon rig is unchanged; intensity matches the
                Colosseum diagnostic scene. */}
            <Environment resolution={256} frames={1} environmentIntensity={0.35}>
              <Lightformer form="rect" intensity={2.0} color="#fffbeb" position={[30, 42, 22]} scale={[30, 30, 1]} target={[0, 0, 0]} />
              <Lightformer form="rect" intensity={0.35} color="#fef3c7" position={[0, 60, 0]} scale={[100, 100, 1]} target={[0, 0, 0]} />
              <Lightformer form="rect" intensity={0.25} color="#8a7a5f" position={[0, -30, 0]} scale={[100, 100, 1]} target={[0, 0, 0]} />
              <Lightformer form="rect" intensity={0.2} color="#7dd3fc" position={[-25, 20, -25]} scale={[20, 20, 1]} target={[0, 0, 0]} />
            </Environment>
            <ArenaShell tex={textures} />
            <NigerNPC />
            <ColosseumPlayerRig
              onExitRef={onExitRef}
              keysRef={keysPressed}
              stickRef={stickRef}
              onPosition={(x, z) => {
                playerPosRef.current = { x, z };
              }}
            />
          </Canvas>
        </WebGLContextErrorBoundary>
      </WebGLReadyGuard>

      {/* HUD */}
      <div className="pointer-events-none absolute inset-0 z-10">
        <div className="absolute top-3 left-1/2 -translate-x-1/2">
          <div className="bg-neutral-950/85 border border-amber-600/50 rounded-2xl px-4 py-2 text-center">
            <div className="font-serif font-black text-amber-100 text-sm tracking-wide">The Colosseum</div>
            <div className="text-[10px] font-mono uppercase tracking-wider text-amber-400/80">
              Empty arena · walk the sand
            </div>
          </div>
        </div>
        <div className="absolute top-3 left-3 pointer-events-auto">
          <button
            type="button"
            onClick={() => setTimeout(() => onExitRef.current(), 0)}
            aria-label="Return to City"
            className="min-h-[44px] min-w-[44px] px-4 rounded-2xl bg-neutral-950/85 border border-amber-600/50 text-amber-200 font-serif font-bold text-sm hover:bg-amber-500/20 flex items-center"
          >
            ← Return to City
          </button>
        </div>
        {nearNiger && !talking && (
          <div className="absolute bottom-28 left-1/2 -translate-x-1/2 pointer-events-auto">
            <div className="bg-neutral-950/85 border border-amber-600/50 rounded-2xl px-4 py-2.5 flex items-center gap-3 max-w-[92vw]">
              <div className="min-w-0">
                <div className="font-serif font-bold text-amber-100 text-sm leading-tight">{NIGER_STATION.label}</div>
                <div className="text-[11px] text-neutral-400 font-mono truncate">{NIGER_STATION.hint}</div>
              </div>
              <button
                type="button"
                onClick={startTalking}
                className="min-h-[44px] px-4 rounded-xl bg-amber-600/90 hover:bg-amber-500 text-neutral-950 font-serif font-bold text-sm shrink-0"
              >
                Talk
              </button>
            </div>
          </div>
        )}
        {talking && (
          <div className="absolute inset-x-3 bottom-24 sm:bottom-28 z-20 flex justify-center pointer-events-none">
            <div className="pointer-events-auto w-[min(94vw,30rem)] rounded-2xl border border-amber-600/50 bg-neutral-950/95 p-4 shadow-2xl">
              <div className="font-serif font-black text-amber-100">Quintus Caecilius Niger</div>
              <div className="text-[11px] font-mono uppercase tracking-wider text-amber-400/70">
                Editor of the Games
              </div>
              <p className="mt-2 text-sm leading-relaxed text-neutral-200">&ldquo;{nigerLine}&rdquo;</p>
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {NIGER_ARENA_TOPICS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setNigerLine(t.line)}
                    className="min-h-[44px] rounded-xl border border-amber-600/50 text-amber-200 hover:bg-amber-500/15 font-serif font-bold text-[13px] px-2"
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={stopTalking}
                className="mt-2 w-full min-h-[44px] rounded-xl bg-amber-600/90 hover:bg-amber-500 text-neutral-950 font-serif font-bold text-sm"
              >
                Farewell
              </button>
            </div>
          </div>
        )}
        <div className="absolute bottom-5 left-5 mb-[env(safe-area-inset-bottom)] ml-[env(safe-area-inset-left)] pointer-events-auto touch-none">
          <div
            ref={joystickRef}
            {...joystickHandlers}
            role="application" aria-label="Move"
            className="w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-neutral-950/60 border-2 border-amber-600/50 relative flex items-center justify-center touch-none select-none"
          >
            <div className="absolute top-2 w-1.5 h-1.5 rounded-full bg-amber-500/50" />
            <div className="absolute bottom-2 w-1.5 h-1.5 rounded-full bg-amber-500/50" />
            <div className="absolute left-2 w-1.5 h-1.5 rounded-full bg-amber-500/50" />
            <div className="absolute right-2 w-1.5 h-1.5 rounded-full bg-amber-500/50" />
            <div
              ref={joystickKnobRef}
              className="w-10 h-10 rounded-full bg-gradient-to-b from-amber-500 to-amber-700 border-2 border-amber-300 will-change-transform"
              style={{ transform: 'translate3d(0px, 0px, 0)' }}
            />
          </div>
          <div className="mt-1 text-center font-mono text-[10px] uppercase tracking-wider text-amber-300/80">
            Move
          </div>
        </div>
        <div className="absolute bottom-5 left-1/2 -translate-x-1/2 hidden sm:flex">
          <div className="bg-neutral-950/70 border border-neutral-700/60 rounded-xl px-3 py-1.5 text-[11px] font-mono text-neutral-300">
            WASD / arrows to walk · E to talk · Esc or walk back through the east gate to leave
          </div>
        </div>
      </div>
    </div>
  );
};
