import React, { Suspense, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { SkeletonUtils } from 'three-stdlib';
import { useGameGLTF } from '../../utils/gameGLTF';
import { ARENA_PROP_MODELS, keeperModelPath } from '../../data/meshWaveAssets';

/**
 * MESH-WIRING — rigged keeper figures + arena props from the Dec 11 mesh
 * wave (registry: data/meshWaveAssets.ts). Figures are ground-origin,
 * ~1.8-2.0 m, face -Z at rotationY 0 (Blender +Y forward), and carry Idle
 * (loop) + Gesture clips with the signature prop embedded as a skinned mesh.
 * Loads go through useGameGLTF (meshopt decoder contract); each mount clones
 * via SkeletonUtils so the shared cache scene is never mutated. Suspense is
 * contained here — a slow GLB never blanks the host interior.
 */

function AnimatedGLB({
  path,
  clip,
  position,
  rotationY = 0,
  scale = 1,
}: {
  path: string;
  clip?: string;
  position: [number, number, number];
  rotationY?: number;
  scale?: number;
}) {
  const gltf = useGameGLTF(path);
  const scene = useMemo(() => SkeletonUtils.clone(gltf.scene), [gltf.scene]);
  const mixer = useMemo(() => new THREE.AnimationMixer(scene), [scene]);

  useEffect(() => {
    const animations = gltf.animations ?? [];
    const chosen =
      animations.find((a) => a.name === clip) ??
      animations.find((a) => a.name === 'Idle') ??
      animations[0];
    if (!chosen) return undefined;
    const action = mixer.clipAction(chosen);
    action.reset().setLoop(THREE.LoopRepeat, Infinity).play();
    return () => {
      action.stop();
      mixer.uncacheClip(chosen);
    };
  }, [gltf.animations, mixer, clip]);

  useFrame((_, delta) => mixer.update(Math.min(delta, 0.05)));

  return (
    <group position={position} rotation={[0, rotationY, 0]} scale={scale} dispose={null}>
      <primitive object={scene} />
    </group>
  );
}

/** A keeper at their station. `gesturing` swaps Idle for the talk Gesture. */
export const KeeperFigure: React.FC<{
  keeperId: string;
  position: [number, number, number];
  rotationY?: number;
  gesturing?: boolean;
}> = ({ keeperId, position, rotationY, gesturing = false }) => {
  const path = keeperModelPath(keeperId);
  if (!path) return null;
  return (
    <Suspense fallback={null}>
      <AnimatedGLB
        path={path}
        clip={gesturing ? 'Gesture' : 'Idle'}
        position={position}
        rotationY={rotationY}
      />
    </Suspense>
  );
};

/** An arena prop by registry id; animated props loop their baked clip. */
export const ArenaProp: React.FC<{
  propId: string;
  position: [number, number, number];
  rotationY?: number;
  scale?: number;
}> = ({ propId, position, rotationY, scale }) => {
  const model = ARENA_PROP_MODELS.find((m) => m.id === propId);
  if (!model) return null;
  return (
    <Suspense fallback={null}>
      <AnimatedGLB
        path={model.path}
        clip={model.clip}
        position={position}
        rotationY={rotationY}
        scale={scale}
      />
    </Suspense>
  );
};
