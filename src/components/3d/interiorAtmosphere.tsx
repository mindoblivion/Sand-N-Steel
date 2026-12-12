import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * interiorAtmosphere.tsx — CANVAS-UPGRADE (Dec 11 2026): shared, zero-asset
 * atmosphere for the tavern / bathhouse / forge interiors.
 *
 * Everything here is original and procedural: one 128px radial-gradient
 * canvas texture (generated at runtime, ~64KB GPU, 0 shipped bytes) drives
 * both fake contact shadows and additive glow halos, so the shipping
 * payload pin (public <= 32.3MB) does not move. No new lights, no
 * post-processing pass, no external fetch — each halo/disc is a single
 * transparent draw call, cheaper than the point lights they let us retire.
 *
 * Perf contract (pinned by src/utils/interiorAtmosphere.test.ts):
 *  - interiors keep <= 6 point lights (tavern was 9),
 *  - fog actually starts inside the room (was 45 units in ~24-unit rooms),
 *  - exactly one shadow-casting directional light per interior.
 */

let radialTexture: THREE.CanvasTexture | undefined;

/** Shared soft radial falloff (white core -> transparent edge), built once. */
export function getRadialTexture(): THREE.CanvasTexture {
  if (radialTexture) return radialTexture;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.55)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  radialTexture = new THREE.CanvasTexture(canvas);
  radialTexture.colorSpace = THREE.SRGBColorSpace;
  return radialTexture;
}

/**
 * Fake contact shadow: a soft dark radial disc on the floor that grounds
 * furniture/figures where the single directional shadow map is too coarse
 * (or a point light casts no shadow at all). Unlit, depthWrite off.
 */
export function ContactShadow({
  position,
  scale = [2, 2],
  opacity = 0.38,
}: {
  position: [number, number, number];
  /** Footprint in world units [x, z]. */
  scale?: [number, number];
  opacity?: number;
}) {
  const map = useMemo(() => getRadialTexture(), []);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={position} renderOrder={1}>
      <planeGeometry args={scale} />
      <meshBasicMaterial
        map={map}
        color="#000000"
        transparent
        opacity={opacity}
        depthWrite={false}
        polygonOffset
        polygonOffsetFactor={-1}
      />
    </mesh>
  );
}

/**
 * Additive glow halo around a flame / ember / lamp. Sells bloom without a
 * post-processing pass. `flicker` (0..1) gently breathes scale+opacity;
 * keep it subtle and honour reduced-motion by passing 0.
 */
export function GlowHalo({
  position,
  scale = 1.6,
  color = '#ff9b42',
  opacity = 0.32,
  flicker = 0,
}: {
  position: [number, number, number];
  scale?: number;
  color?: string;
  opacity?: number;
  flicker?: number;
}) {
  const map = useMemo(() => getRadialTexture(), []);
  const sprite = useRef<THREE.Sprite>(null);
  const phase = useMemo(() => Math.random() * Math.PI * 2, []);
  useFrame(() => {
    if (!flicker || !sprite.current) return;
    const t = performance.now() / 1000;
    const wave = Math.sin(t * 9 + phase) * 0.5 + Math.sin(t * 23 + phase * 2) * 0.5;
    const s = scale * (1 + wave * 0.07 * flicker);
    sprite.current.scale.set(s, s, 1);
    (sprite.current.material as THREE.SpriteMaterial).opacity =
      opacity * (1 + wave * 0.16 * flicker);
  });
  return (
    <sprite ref={sprite} position={position} scale={[scale, scale, 1]} renderOrder={2}>
      <spriteMaterial
        map={map}
        color={color}
        transparent
        opacity={opacity}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </sprite>
  );
}

/**
 * DOM vignette + warm grade over the canvas. Pure CSS compositor work —
 * zero WebGL cost — and pointer-events-none so HUD/joystick are untouched.
 * Render as a sibling immediately after <Canvas>.
 */
export function InteriorVignette({ tint = 'rgba(43,20,6,0.55)' }: { tint?: string }) {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0"
      style={{
        background: `radial-gradient(ellipse at 50% 42%, transparent 52%, ${tint} 100%)`,
      }}
    />
  );
}
