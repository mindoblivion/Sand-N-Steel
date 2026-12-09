/**
 * KAYKIT-1 Phase 0-1 — KayKit Character Animations 1.1 (CC0) as a runtime
 * animation donor. Bodies stay ours (Walter, Dec 6 2026): one shared donor
 * GLB (skeleton + shortlist clips, no mesh) ships at
 * `public/models/kaykit_donor.glb`; clips are retargeted onto a fighter
 * skeleton at runtime by delta-method retarget (see retargetKayKitClip).
 *
 * Defaults applied (director, Dec 8 2026): runtime donor route; Block_Attack
 * counter is VISUAL-ONLY until a counter system is designed; knockdown
 * composite deferred (no Lie_Down/Lie_StandUp in the donor); Scaevola uses
 * Skeletons_Death_Resurrect. Phase 2/3 combat wiring lives in
 * kaykitCombat.ts (resolver) + GladiatorMesh (donor load/retarget/cues),
 * with the shipped clips as structural fallback.
 */
import * as THREE from 'three';
import type { AnimationClip, SkinnedMesh } from 'three';

/** Donor clips shipped in kaykit_donor.glb, with measured durations (s). */
export const KAYKIT_DONOR_CLIPS: Readonly<Record<string, number>> = {
  Melee_1H_Attack_Stab: 1.6, // spear thrust (replaces jab re-cast, Phase 2)
  Melee_Block_Attack: 1.067, // counter visual only
  Melee_Block_Hit: 1.067,
  Melee_Blocking: 1.067,
  Melee_Dualwield_Attack_Slice: 1.167,
  Melee_Dualwield_Attack_Chop: 1.267,
  Melee_Dualwield_Attack_Stab: 1.6,
  Melee_1H_Attack_Slice_Diagonal: 1.0,
  Melee_1H_Attack_Slice_Horizontal: 1.367,
  Melee_Unarmed_Attack_Kick: 0.933,
  Dodge_Forward: 0.4,
  Dodge_Right: 0.4,
  Hit_B: 0.867,
  Throw: 1.367, // retiarius net throw
  Skeletons_Death_Resurrect: 2.7, // Scaevola twice-slain beat
  Melee_2H_Slam: 2.833, // Rig_Large; Goliath/minotaur-class heavy
};

/** KayKit bone name -> fighter bone name (recon §4). Unmapped fighter bones
 *  (clavicle_l/r, neck_01, fingers) hold rest pose; handslot is dropped. */
export const KAYKIT_BONE_MAP: Readonly<Record<string, string>> = {
  root: 'root',
  hips: 'pelvis',
  spine: 'spine_01',
  chest: 'spine_03',
  head: 'head',
  'upperarm.l': 'upperarm_l', 'upperarm.r': 'upperarm_r',
  'lowerarm.l': 'lowerarm_l', 'lowerarm.r': 'lowerarm_r',
  'wrist.l': 'hand_l', 'wrist.r': 'hand_r',
  'upperleg.l': 'thigh_l', 'upperleg.r': 'thigh_r',
  'lowerleg.l': 'calf_l', 'lowerleg.r': 'calf_r',
  'foot.l': 'foot_l', 'foot.r': 'foot_r',
  'toes.l': 'ball_l', 'toes.r': 'ball_r',
};

/** Retarget one donor clip onto a fighter mesh by the delta method:
 *  q_target_world(t) = (q_source_rest^-1 * q_source_world(t)) * q_target_rest.
 *  three's SkeletonUtils.retargetClip copies GLOBAL rotations, which pins
 *  the fighter's arms out sideways (KayKit rest is a T-pose, ours is not) —
 *  measured headlessly on arena_roman, hand_r stuck at x≈-0.44 through a
 *  stab. The delta method transfers motion, not rest pose. spine_02 (no
 *  KayKit source) takes half the chest delta so the spine bends smoothly;
 *  clavicles/neck/fingers hold rest. Hip position: fighter rest + donor
 *  displacement from its first frame, rotated into pelvis-local axes. */
export function retargetKayKitClip(
  target: SkinnedMesh,
  source: SkinnedMesh,
  clip: AnimationClip,
): AnimationClip {
  const FPS = 30;
  const frames = Math.max(2, Math.round(clip.duration * FPS) + 1);
  const times = new Float32Array(frames);
  for (let i = 0; i < frames; i++) times[i] = (clip.duration * i) / (frames - 1);

  // Rest world quaternions, both rigs.
  target.skeleton.pose();
  target.updateWorldMatrix(true, true);
  const targetRestWorld = new Map<string, THREE.Quaternion>();
  const targetRestLocal = new Map<string, THREE.Quaternion>();
  for (const bone of target.skeleton.bones) {
    targetRestWorld.set(bone.name, bone.getWorldQuaternion(new THREE.Quaternion()));
    targetRestLocal.set(bone.name, bone.quaternion.clone());
  }
  const pelvis = target.skeleton.bones.find((b) => b.name === 'pelvis');
  const pelvisRestLocalPos = pelvis ? pelvis.position.clone() : new THREE.Vector3();
  const pelvisParentWorldQuat = new THREE.Quaternion();
  if (pelvis?.parent) pelvis.parent.getWorldQuaternion(pelvisParentWorldQuat);
  const worldToPelvisLocal = pelvisParentWorldQuat.clone().invert();

  source.updateMatrixWorld(true);
  const sourceRestWorldInv = new Map<string, THREE.Quaternion>();
  const sourceBones = new Map<string, THREE.Bone>();
  for (const bone of source.skeleton.bones) {
    sourceBones.set(bone.name, bone);
    sourceRestWorldInv.set(
      bone.name,
      bone.getWorldQuaternion(new THREE.Quaternion()).invert(),
    );
  }
  // target bone -> source bone (spine_02 shares chest at half strength)
  const drive = new Map<string, { src: string; strength: number }>();
  for (const [src, dst] of Object.entries(KAYKIT_BONE_MAP)) {
    drive.set(dst, { src: src.replace(/\./g, ''), strength: 1 });
  }
  drive.set('spine_02', { src: 'chest', strength: 0.5 });

  const quatValues = new Map<string, Float32Array>();
  for (const name of drive.keys()) quatValues.set(name, new Float32Array(frames * 4));
  const pelvisPosValues = new Float32Array(frames * 3);
  let hipsFirst: THREE.Vector3 | null = null;

  const mixer = new THREE.AnimationMixer(source);
  const action = mixer.clipAction(clip);
  action.setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  const tmpQ = new THREE.Quaternion();
  const tmpQ2 = new THREE.Quaternion();
  const tmpV = new THREE.Vector3();

  for (let frame = 0; frame < frames; frame++) {
    mixer.setTime(times[frame]);
    source.updateMatrixWorld(true);
    // World delta per source bone.
    const delta = new Map<string, THREE.Quaternion>();
    for (const [name, bone] of sourceBones) {
      const restInv = sourceRestWorldInv.get(name);
      if (!restInv) continue;
      bone.getWorldQuaternion(tmpQ);
      delta.set(name, restInv.clone().multiply(tmpQ));
    }
    // Walk target hierarchy parents-first, composing world quaternions.
    const worldQuat = new Map<string, THREE.Quaternion>();
    const visit = (bone: THREE.Bone) => {
      const parent = bone.parent as THREE.Bone | null;
      const parentWorld =
        parent && worldQuat.has(parent.name)
          ? worldQuat.get(parent.name)!
          : parent
            ? parent.getWorldQuaternion(new THREE.Quaternion())
            : new THREE.Quaternion();
      const d = drive.get(bone.name);
      let world: THREE.Quaternion;
      if (d && delta.has(d.src) && targetRestWorld.has(bone.name)) {
        tmpQ.copy(delta.get(d.src)!);
        if (d.strength !== 1) tmpQ.slerp(new THREE.Quaternion(), 1 - d.strength);
        world = tmpQ.clone().multiply(targetRestWorld.get(bone.name)!);
      } else {
        world = parentWorld
          .clone()
          .multiply(targetRestLocal.get(bone.name) ?? bone.quaternion);
      }
      worldQuat.set(bone.name, world);
      if (d && quatValues.has(bone.name)) {
        tmpQ2.copy(parentWorld).invert().multiply(world);
        tmpQ2.toArray(quatValues.get(bone.name)!, frame * 4);
      }
      for (const child of bone.children) {
        if ((child as THREE.Bone).isBone) visit(child as THREE.Bone);
      }
    };
    for (const bone of target.skeleton.bones) {
      if (!(bone.parent as THREE.Bone | null)?.isBone) visit(bone);
    }
    const hips = sourceBones.get('hips');
    if (hips) {
      hips.getWorldPosition(tmpV);
      if (!hipsFirst) hipsFirst = tmpV.clone();
      // Donor hip travel is authored at KayKit scale (dodge 0.67, skeleton
      // resurrect ~1.9, Large slam below ground in fighter units) and the
      // duel moves fighters in code, so displacement is damped and clamped:
      // the read (dip, rise, step) survives, the travel does not double-move.
      tmpV.sub(hipsFirst).applyQuaternion(worldToPelvisLocal).multiplyScalar(0.6);
      tmpV.x = THREE.MathUtils.clamp(tmpV.x, -0.3, 0.3);
      tmpV.y = THREE.MathUtils.clamp(tmpV.y, -0.3, 0.3);
      tmpV.z = THREE.MathUtils.clamp(tmpV.z, -0.3, 0.3);
      tmpV.add(pelvisRestLocalPos);
      tmpV.toArray(pelvisPosValues, frame * 3);
    }
  }
  action.stop();
  target.skeleton.pose();

  const tracks: THREE.KeyframeTrack[] = [];
  for (const [name, values] of quatValues) {
    tracks.push(new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times as unknown as number[], values as unknown as number[]));
  }
  tracks.push(new THREE.VectorKeyframeTrack('pelvis.position', times as unknown as number[], pelvisPosValues as unknown as number[]));
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

/**
 * Retarget every donor clip onto a fighter body. `donorScene` is the loaded
 * kaykit_donor.glb scene (skeleton only, no mesh): a synthetic SkinnedMesh
 * carries its bones for retargetClip. Returns [] on any failure — the
 * caller then plays shipped clips only (structural fallback).
 */
export function buildKayKitClips(
  targetScene: THREE.Object3D,
  donorScene: THREE.Object3D,
  donorClips: readonly AnimationClip[],
): AnimationClip[] {
  try {
    let target: SkinnedMesh | null = null;
    targetScene.traverse((o) => {
      if (!target && (o as SkinnedMesh).isSkinnedMesh) target = o as SkinnedMesh;
    });
    if (!target) return [];
    // The donor GLB has no skin, so GLTFLoader hands back plain Object3Ds,
    // not Bones — rebuild the hierarchy as Bones (name + local transform),
    // which is what retargetClip's skeleton walk requires.
    const bones: THREE.Bone[] = [];
    const toBone = (node: THREE.Object3D): THREE.Bone => {
      const bone = new THREE.Bone();
      // GLTFLoader strips dots from node/track names (upperarm.r ->
      // upperarmr); match that here so bones and tracks agree.
      bone.name = node.name.replace(/\./g, '');
      bone.position.copy(node.position);
      bone.quaternion.copy(node.quaternion);
      bone.scale.copy(node.scale);
      bones.push(bone);
      for (const child of node.children) bone.add(toBone(child));
      return bone;
    };
    const donorClone = new THREE.Group();
    for (const child of donorScene.children) donorClone.add(toBone(child));
    if (bones.length === 0) return [];
    const source = new THREE.SkinnedMesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial(),
    );
    source.add(donorClone);
    source.bind(new THREE.Skeleton(bones));
    source.updateMatrixWorld(true);
    const out: AnimationClip[] = [];
    for (const clip of donorClips) {
      if (!(clip.name in KAYKIT_DONOR_CLIPS)) continue;
      out.push(retargetKayKitClip(target, source, clip));
    }
    return out;
  } catch {
    return [];
  }
}
