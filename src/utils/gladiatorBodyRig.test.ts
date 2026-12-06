// @ts-ignore — bun:test is available at runtime via bun test
import { describe, test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { getGladiatorBodyRigProfile } from './gladiatorBodyRig';

describe('gladiator body rig profile', () => {
  test('legacy and invalid weight resolve to the neutral rig', () => {
    expect(getGladiatorBodyRigProfile(undefined)).toEqual({ coreScale: 1, limbScale: 1 });
    expect(getGladiatorBodyRigProfile(Number.NaN)).toEqual({ coreScale: 1, limbScale: 1 });
  });

  test('light builds subtly reduce transverse core and limb width only', () => {
    const profile = getGladiatorBodyRigProfile(140);
    expect(profile.coreScale).toBe(0.985);
    expect(profile.limbScale).toBe(0.975);
    expect(profile.coreScale).toBeLessThan(1);
    expect(profile.limbScale).toBeLessThan(1);
  });

  test('heavy builds broaden core and limbs without changing segment length', () => {
    const profile = getGladiatorBodyRigProfile(300);
    expect(profile.coreScale).toBe(1.035);
    expect(profile.limbScale).toBe(1.06);
    expect(profile.coreScale).toBeGreaterThan(1);
    expect(profile.limbScale).toBeGreaterThan(1);
  });

  test('body profile is monotonic and bounded by normalized weight', () => {
    const light = getGladiatorBodyRigProfile(160);
    const neutral = getGladiatorBodyRigProfile(180);
    const heavy = getGladiatorBodyRigProfile(240);
    expect(light.coreScale).toBeLessThan(neutral.coreScale);
    expect(neutral.coreScale).toBeLessThan(heavy.coreScale);
    expect(light.limbScale).toBeLessThan(neutral.limbScale);
    expect(neutral.limbScale).toBeLessThan(heavy.limbScale);
    expect(getGladiatorBodyRigProfile(1)).toEqual(getGladiatorBodyRigProfile(140));
    expect(getGladiatorBodyRigProfile(900)).toEqual(getGladiatorBodyRigProfile(300));
  });

  test('training volume, consistency and recovery gradually develop the silhouette', () => {
    const developed = getGladiatorBodyRigProfile(180, {
      strengthSessions: 60,
      agilitySessions: 0,
      staminaSessions: 60,
      defenseSessions: 60,
      trainingDays: 60,
      trainingStreak: 14,
      lastTrainingDay: 60,
      recoveryDays: 30,
      lastRecoveryDay: 60,
    });
    expect(developed.coreScale).toBe(1.05);
    expect(developed.limbScale).toBe(1.075);
    expect(developed.coreScale).toBeGreaterThan(getGladiatorBodyRigProfile(180).coreScale);
    expect(developed.limbScale).toBeGreaterThan(getGladiatorBodyRigProfile(180).limbScale);
  });

  test('both the skinned rig and procedural fallback consume the body profile', () => {
    const source = readFileSync(fileURLToPath(new URL('../components/3d/GladiatorMesh.tsx', import.meta.url)), 'utf8');
    expect(source).toContain('getGladiatorBodyRigProfile(fighter.bodyWeightLb, fighter.physique)');
    expect(source).toContain('bone.scale.set(baseScale.x * width, baseScale.y, baseScale.z * width)');
    expect(source).toContain('0.36 * coreScale');
    expect(source).toContain('0.15 * limbScale');
    expect(source).toContain('0.44 * coreScale');
    expect(source).toContain('0.2 * coreScale');
  });
});

test('the shipped humanoid rig supports transverse-only appearance deformation', async () => {
  const path = fileURLToPath(new URL('../../public/models/arena_roman.glb', import.meta.url));
  // COMPRESSION-1A: arena_roman.glb is EXT_meshopt_compression (brief §4).
  await MeshoptDecoder.ready;
  const doc = await new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
    .readBinary(new Uint8Array(readFileSync(path)));
  const root = doc.getRoot();
  expect(root.listMeshes()).toHaveLength(1);
  expect(root.listSkins()).toHaveLength(1);
  const jointNames = root.listSkins()[0].listJoints().map((joint) => joint.getName());
  expect(jointNames).toHaveLength(66);
  for (const name of ['pelvis', 'spine_01', 'upperarm_l', 'upperarm_r', 'thigh_l', 'thigh_r']) {
    expect(jointNames).toContain(name);
  }
  const morphTargets = root.listMeshes().flatMap((mesh) =>
    mesh.listPrimitives().flatMap((primitive) => primitive.listTargets()),
  );
  expect(morphTargets).toHaveLength(0);
  const scaleTracks = root.listAnimations().flatMap((animation) =>
    animation.listChannels().filter((channel) => channel.getTargetPath() === 'scale'),
  );
  // COMPRESSION-1A: 178-clip library pruned to the 32 runtime-reachable clips.
  expect(root.listAnimations()).toHaveLength(32);
  expect(scaleTracks).toHaveLength(0);
});
