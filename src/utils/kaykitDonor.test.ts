// @ts-ignore — bun:test is available at runtime via bun test
import { describe, expect, test } from 'bun:test';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { KAYKIT_BONE_MAP, KAYKIT_DONOR_CLIPS, retargetKayKitClip } from './kaykitDonor';

const DONOR = join((import.meta as unknown as { dir: string }).dir, '../../public/models/kaykit_donor.glb');

describe('KAYKIT-1 donor asset (Phase 0)', () => {
  test('donor GLB ships exactly the shortlist, meshopt, under 300 KB', () => {
    const buf = readFileSync(DONOR);
    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
    expect(gltf.animations.map((a: any) => a.name).sort())
      .toEqual(Object.keys(KAYKIT_DONOR_CLIPS).sort());
    expect(gltf.extensionsUsed).toContain('EXT_meshopt_compression');
    expect(gltf.meshes ?? []).toHaveLength(0); // skeleton only, bodies stay ours
    expect(statSync(DONOR).size).toBeLessThan(300_000);
    const nodeNames = gltf.nodes.map((n: any) => n.name);
    for (const src of Object.keys(KAYKIT_BONE_MAP)) expect(nodeNames).toContain(src);
  });
});

function skinned(boneNames: string[]): THREE.SkinnedMesh {
  const bones = boneNames.map((n) => { const b = new THREE.Bone(); b.name = n; return b; });
  for (let i = 1; i < bones.length; i++) bones[i - 1].add(bones[i]);
  const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
  mesh.add(bones[0]);
  mesh.bind(new THREE.Skeleton(bones));
  return mesh;
}

describe('KAYKIT-1 retarget proof (Phase 1)', () => {
  test('a donor clip retargets onto fighter bone names', () => {
    const source = skinned(Object.keys(KAYKIT_BONE_MAP).map((n) => n.replace(/\./g, '')));
    const target = skinned([...new Set(Object.values(KAYKIT_BONE_MAP))]);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.5);
    const clip = new THREE.AnimationClip('Melee_1H_Attack_Stab', 1, [
      new THREE.QuaternionKeyframeTrack('upperarml.quaternion', [0, 1],
        [0, 0, 0, 1, q.x, q.y, q.z, q.w]),
      new THREE.VectorKeyframeTrack('hips.position', [0, 1], [0, 0.4, 0, 0, 0.35, 0]),
    ]);
    const out = retargetKayKitClip(target, source, clip);
    const trackNames = out.tracks.map((t) => t.name);
    expect(trackNames).toContain('upperarm_l.quaternion');
    expect(trackNames).toContain('pelvis.quaternion');
    expect(out.duration).toBeGreaterThan(0);
    // The arm delta actually transfers (not a rest-pose track).
    const arm = out.tracks.find((t) => t.name === 'upperarm_l.quaternion')!;
    const last = arm.values.slice(-4);
    expect(Math.abs(last[3])).toBeLessThan(0.999);
  });
});
