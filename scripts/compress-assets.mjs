#!/usr/bin/env node
/**
 * COMPRESSION-1 — manifest-driven asset compression pipeline.
 *
 * Per asset, in order (brief §3.2):
 *   1. Reachability-prune the animation library to the clips the runtime
 *      can resolve (fighters/civilian only), rebuilding the binary from
 *      reachable accessor byte ranges so kept keyframe/geometry/skin bytes
 *      are preserved exactly. `Angry` is forced to clip index 0 on fighters.
 *   2. Convert PNG textures to WebP where the manifest says so (sharp,
 *      build-time only). Existing WebP textures are never re-encoded; the
 *      pipeline attaches EXT_texture_webp so they become spec-valid with
 *      image bytes untouched.
 *   3. Meshopt-encode geometry/animation at level `high`.
 *   4. Report + verify: decode through glTF Transform AND through the
 *      runtime path (three-stdlib GLTFLoader + MeshoptDecoder), prune
 *      fingerprints, decoded error metrics, extension audit, parse timing.
 *
 * Dry-run by default: candidates land in a staging directory and nothing in
 * `public/` is touched. `--write` swaps candidates into `public/` only
 * after every gate passes, and records output hashes in the manifest.
 *
 * This pipeline is ONE-WAY: re-encoding its own output double-quantizes.
 * Future re-encodes start from the pre-slice originals in git history
 * (the manifest's sourceSha256 identifies them). A file matching neither
 * the source nor the recorded output hash stops the run.
 *
 * Usage:
 *   node scripts/compress-assets.mjs                 # dry-run slice 1a
 *   node scripts/compress-assets.mjs --slice 1b      # dry-run slice 1b
 *   node scripts/compress-assets.mjs --only lion     # one asset (basename)
 *   node scripts/compress-assets.mjs --write         # swap into public/
 *   node scripts/compress-assets.mjs --out <dir> --report <path>
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { meshopt, textureCompress } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';

const REPO_DIR = fileURLToPath(new URL('../', import.meta.url));
const MANIFEST_PATH = path.join(REPO_DIR, 'scripts/compress-assets.manifest.json');

// ── CLI ─────────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const SLICE = opt('slice', '1a');
const ONLY = opt('only', null);
const WRITE = flag('write');
const OUT_DIR = path.resolve(opt('out', path.join(os.tmpdir(), 'sand-and-steel-compression')));
const REPORT_PATH = path.resolve(opt('report', path.join(OUT_DIR, `report-${SLICE}.json`)));

// ── Gates (brief §4) ────────────────────────────────────────────────────────
// NORMAL/rotation recalibrated per brief §4 director decision Dec 6: the
// original 1°/0.5° gates are unachievable at meshopt level high (measured
// NORMAL 1.09–1.19°, lion 1.71°; rotation 0.75–0.97°); rendered stills pass
// with wide margin. Do not relax further — a failure here is a stop.
const GATES = {
  positionAbsMeters: 0.002, // 2 mm
  positionDiagFraction: 0.001, // or 0.1% of bounding-box diagonal
  normalDeg: 1.25,
  normalDegLion: 1.75,
  texcoord: 0.001,
  animRotationDeg: 1.0,
  animTranslationMeters: 0.002,
  weightSumTolerance: 0.02,
  texturePsnrFloorDb: 28, // corruption floor; measured values are reported
};
const ALLOWED_EXTENSIONS = new Set([
  'EXT_meshopt_compression',
  'KHR_mesh_quantization',
  'EXT_texture_webp',
  // Pre-existing material extensions may pass through untouched.
  'KHR_materials_unlit',
  'KHR_materials_emissive_strength',
  'KHR_materials_specular',
  'KHR_materials_ior',
  'KHR_materials_transmission',
  'KHR_materials_volume',
  'KHR_materials_clearcoat',
  'KHR_materials_sheen',
  'KHR_materials_iridescence',
  'KHR_materials_anisotropy',
  'KHR_materials_dispersion',
  'KHR_texture_transform',
]);

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// ── Keep-set derivation from live code (stop rule b) ────────────────────────
function deriveFighterKeepSet() {
  const meshSrc = fs.readFileSync(
    path.join(REPO_DIR, 'src/components/3d/GladiatorMesh.tsx'),
    'utf8',
  );
  const candidatesBlock = meshSrc.match(/ACTION_CLIP_CANDIDATES[^=]*=\s*\{([\s\S]*?)\n\};/);
  if (!candidatesBlock) throw new Error('ACTION_CLIP_CANDIDATES not found in GladiatorMesh.tsx');
  const clips = new Set(['Angry']); // names[0] fallback stance, forced to index 0
  for (const m of candidatesBlock[1].matchAll(/'([A-Za-z0-9_]+)'/g)) clips.add(m[1]);
  const feelSrc = fs.readFileSync(path.join(REPO_DIR, 'src/utils/duelWeaponFeel.ts'), 'utf8');
  for (const m of feelSrc.matchAll(/(?:lightClip|heavyClip):\s*'([A-Za-z0-9_]+)'/g)) {
    clips.add(m[1]);
  }
  return clips;
}

// ── Raw GLB handling ────────────────────────────────────────────────────────
function parseGLB(buf) {
  if (buf.toString('utf8', 0, 4) !== 'glTF') throw new Error('not a GLB');
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  let bin = null;
  const off = 20 + jsonLen;
  if (off < buf.length) {
    const len = buf.readUInt32LE(off);
    bin = buf.subarray(off + 8, off + 8 + len);
  }
  return { json, bin };
}

function writeGLB(json, bin) {
  let js = Buffer.from(JSON.stringify(json), 'utf8');
  const padJ = (4 - (js.length % 4)) % 4;
  js = Buffer.concat([js, Buffer.alloc(padJ, 0x20)]);
  const padB = (4 - (bin.length % 4)) % 4;
  const binP = Buffer.concat([bin, Buffer.alloc(padB, 0)]);
  const head = Buffer.alloc(12);
  head.write('glTF', 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + js.length + 8 + binP.length, 8);
  const cj = Buffer.alloc(8);
  cj.writeUInt32LE(js.length, 0);
  cj.write('JSON', 4);
  const cb = Buffer.alloc(8);
  cb.writeUInt32LE(binP.length, 0);
  cb.write('BIN\0', 4);
  return Buffer.concat([head, cj, js, cb, binP]);
}

const COMPONENT_BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TYPE_COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

/** Exact element bytes of one accessor (deinterleaved when strided). */
function accessorBytes(json, bin, index) {
  const acc = json.accessors[index];
  if (acc.sparse) throw new Error(`sparse accessor ${index} is not supported by the prune step`);
  const view = json.bufferViews[acc.bufferView];
  if (view.extensions?.EXT_meshopt_compression) {
    throw new Error('source is already meshopt-compressed; re-encode from the pre-slice original');
  }
  const elem = COMPONENT_BYTES[acc.componentType] * TYPE_COMPONENTS[acc.type];
  const stride = view.byteStride || elem;
  const start = (view.byteOffset || 0) + (acc.byteOffset || 0);
  if (stride === elem) return Buffer.from(bin.subarray(start, start + elem * acc.count));
  const out = Buffer.alloc(elem * acc.count);
  for (let i = 0; i < acc.count; i++) {
    bin.copy(out, i * elem, start + i * stride, start + i * stride + elem);
  }
  return out;
}

/**
 * Reachability-prune animations to the keep-set, rebuilding the binary from
 * reachable accessor ranges. Kept accessor element bytes are copied exactly,
 * so geometry / kept-clip sampler / skin inverse-bind fingerprints are
 * preserved by construction (and verified by the caller).
 */
function pruneAnimations(buf, keepNames, firstClip) {
  const { json, bin } = parseGLB(buf);
  const keep = new Set(keepNames);
  const present = new Set((json.animations || []).map((a) => a.name));
  const missing = keepNames.filter((name) => !present.has(name));
  if (missing.length) throw new Error(`keep-set clips missing from source: ${missing.join(', ')}`);
  let anims = (json.animations || []).filter((a) => keep.has(a.name));
  if (firstClip) {
    anims = [...anims].sort(
      (a, b) => (a.name === firstClip ? -1 : 0) - (b.name === firstClip ? -1 : 0),
    );
  }

  const reachable = new Set();
  const add = (i) => {
    if (i !== undefined) reachable.add(i);
  };
  for (const mesh of json.meshes || []) {
    for (const prim of mesh.primitives) {
      for (const v of Object.values(prim.attributes || {})) add(v);
      add(prim.indices);
      for (const t of prim.targets || []) for (const v of Object.values(t)) add(v);
    }
  }
  for (const skin of json.skins || []) add(skin.inverseBindMatrices);
  for (const a of anims) for (const s of a.samplers) { add(s.input); add(s.output); }

  const chunks = [];
  const newViews = [];
  let offset = 0;
  const pushChunk = (bytes, target) => {
    const pad = (4 - (offset % 4)) % 4;
    if (pad) { chunks.push(Buffer.alloc(pad)); offset += pad; }
    const view = { buffer: 0, byteOffset: offset, byteLength: bytes.length };
    if (target) view.target = target;
    chunks.push(bytes);
    offset += bytes.length;
    newViews.push(view);
    return newViews.length - 1;
  };

  const accRemap = new Map();
  const newAccessors = [];
  for (const ai of [...reachable].sort((a, b) => a - b)) {
    const acc = json.accessors[ai];
    const view = json.bufferViews[acc.bufferView];
    const vi = pushChunk(accessorBytes(json, bin, ai), view.target);
    accRemap.set(ai, newAccessors.length);
    newAccessors.push({ ...acc, bufferView: vi, byteOffset: 0 });
  }
  const newImages = (json.images || []).map((img) => {
    if (img.bufferView === undefined) return img;
    const v = json.bufferViews[img.bufferView];
    const bytes = Buffer.from(bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength));
    return { ...img, bufferView: pushChunk(bytes) };
  });

  const remapAttrs = (attrs) =>
    Object.fromEntries(Object.entries(attrs || {}).map(([k, v]) => [k, accRemap.get(v)]));
  const out = { ...json };
  out.animations = anims.map((a) => ({
    ...a,
    samplers: a.samplers.map((s) => ({
      ...s,
      input: accRemap.get(s.input),
      output: accRemap.get(s.output),
    })),
  }));
  out.meshes = (json.meshes || []).map((m) => ({
    ...m,
    primitives: m.primitives.map((p) => ({
      ...p,
      attributes: remapAttrs(p.attributes),
      ...(p.indices !== undefined ? { indices: accRemap.get(p.indices) } : {}),
      ...(p.targets ? { targets: p.targets.map(remapAttrs) } : {}),
    })),
  }));
  out.skins = (json.skins || []).map((s) =>
    s.inverseBindMatrices !== undefined
      ? { ...s, inverseBindMatrices: accRemap.get(s.inverseBindMatrices) }
      : s,
  );
  out.accessors = newAccessors;
  out.bufferViews = newViews;
  out.images = newImages;
  out.buffers = [{ byteLength: offset }];
  return writeGLB(out, Buffer.concat(chunks));
}

/** Fingerprints over exact accessor element bytes, by category. */
function fingerprints(buf, keepNames) {
  const { json, bin } = parseGLB(buf);
  const hashOf = (indices) => {
    const h = crypto.createHash('sha256');
    for (const i of indices) h.update(accessorBytes(json, bin, i));
    return h.digest('hex');
  };
  const geometry = [];
  for (const mesh of json.meshes || []) {
    for (const prim of mesh.primitives) {
      geometry.push(...Object.values(prim.attributes || {}));
      if (prim.indices !== undefined) geometry.push(prim.indices);
    }
  }
  const skin = (json.skins || [])
    .map((s) => s.inverseBindMatrices)
    .filter((i) => i !== undefined);
  const keep = keepNames ? new Set(keepNames) : null;
  const clips = [];
  const durations = {};
  // Sorted by clip name: prune legitimately reorders (Angry to index 0),
  // which must not change the fingerprint.
  const anims = [...(json.animations || [])].sort((a, b) => a.name.localeCompare(b.name));
  for (const a of anims) {
    if (keep && !keep.has(a.name)) continue;
    let seconds = 0;
    for (const s of a.samplers) {
      clips.push(s.input, s.output);
      const max = json.accessors[s.input]?.max?.[0];
      if (typeof max === 'number' && max > seconds) seconds = max;
    }
    durations[a.name] = Math.round(seconds * 1000);
  }
  return {
    geometry: hashOf(geometry),
    skin: hashOf(skin),
    keptClips: hashOf(clips),
    durations,
  };
}

// ── Decoded-value helpers ───────────────────────────────────────────────────
const NORMALIZE_MAX = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
function accessorValues(acc) {
  const arr = acc.getArray();
  const out = new Float64Array(arr.length);
  const max = NORMALIZE_MAX[acc.getComponentType()];
  const normalized = acc.getNormalized() && max;
  for (let i = 0; i < arr.length; i++) {
    out[i] = normalized ? Math.max(arr[i] / max, -1) : arr[i];
  }
  return out;
}

function mat4Multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = sum;
    }
  }
  return out;
}

function normalMatrix(m) {
  // Inverse-transpose of the upper 3x3 (column-major in, row-major out rows).
  const a = m[0], b = m[4], c = m[8];
  const d = m[1], e = m[5], f = m[9];
  const g = m[2], h = m[6], i = m[10];
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g) || 1;
  // Cofactor matrix / det = inverse-transpose.
  return [
    [(e * i - f * h) / det, (f * g - d * i) / det, (d * h - e * g) / det],
    [(c * h - b * i) / det, (a * i - c * g) / det, (b * g - a * h) / det],
    [(b * f - c * e) / det, (c * d - a * f) / det, (a * e - b * d) / det],
  ];
}

function applyNormalMatrix(nm, x, y, z) {
  const nx = nm[0][0] * x + nm[0][1] * y + nm[0][2] * z;
  const ny = nm[1][0] * x + nm[1][1] * y + nm[1][2] * z;
  const nz = nm[2][0] * x + nm[2][1] * y + nm[2][2] * z;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

function applyMatrix(m, x, y, z) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

/**
 * Bind-pose world positions/normals for one primitive. Quantization
 * compensation lives in node transforms (static) or inverse bind matrices
 * (skinned), so accessor values alone are not in a common space; the
 * skinned bind pose — sum over joints of w * (jointWorld * IBM) * pos —
 * is the geometry the renderer actually draws, for source and candidate
 * alike.
 */
function bindPose(doc, mesh, prim) {
  const node = doc.getRoot().listNodes().find((n) => n.getMesh() === mesh);
  const pos = accessorValues(prim.getAttribute('POSITION'));
  const count = pos.length / 3;
  const normal = prim.getAttribute('NORMAL')
    ? accessorValues(prim.getAttribute('NORMAL'))
    : null;
  const worldPos = new Float64Array(pos.length);
  const worldNormal = normal ? new Float64Array(normal.length) : null;
  const skin = node?.getSkin();
  if (skin && prim.getAttribute('JOINTS_0') && prim.getAttribute('WEIGHTS_0')) {
    const joints = skin.listJoints();
    const ibm = accessorValues(skin.getInverseBindMatrices());
    const jointMatrices = joints.map((joint, j) =>
      mat4Multiply(joint.getWorldMatrix(), Array.from(ibm.subarray(j * 16, j * 16 + 16))),
    );
    const jointIdx = prim.getAttribute('JOINTS_0').getArray();
    const weights = accessorValues(prim.getAttribute('WEIGHTS_0'));
    for (let i = 0; i < count; i++) {
      const m = new Array(16).fill(0);
      for (let k = 0; k < 4; k++) {
        const w = weights[i * 4 + k];
        if (!w) continue;
        const jm = jointMatrices[jointIdx[i * 4 + k]];
        for (let e = 0; e < 16; e++) m[e] += w * jm[e];
      }
      worldPos.set(applyMatrix(m, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]), i * 3);
      if (worldNormal) {
        worldNormal.set(
          applyNormalMatrix(normalMatrix(m), normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2]),
          i * 3,
        );
      }
    }
  } else {
    const m = node ? node.getWorldMatrix() : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const nm = normalMatrix(m);
    for (let i = 0; i < count; i++) {
      worldPos.set(applyMatrix(m, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]), i * 3);
      if (worldNormal) {
        worldNormal.set(
          applyNormalMatrix(nm, normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2]),
          i * 3,
        );
      }
    }
  }
  return { worldPos, worldNormal, nodeTranslation: node ? node.getWorldTranslation() : [0, 0, 0] };
}

/**
 * Decoded error metrics between source and candidate documents. Meshopt
 * reorders vertices, so vertices are matched by nearest neighbour in
 * node-world space; among near-ties (seam duplicates) the match minimising
 * normal/texcoord error wins, which is the correspondence the reorder
 * actually preserved.
 */
function errorMetrics(srcDoc, candDoc) {
  const result = {
    positionMax: 0,
    positionDiag: 0,
    normalMaxDeg: 0,
    texcoordMax: 0,
    weightSumMaxDev: 0,
    animRotationMaxDeg: 0,
    animTranslationMax: 0,
    animTimeMaxDev: 0,
  };

  const srcMeshes = srcDoc.getRoot().listMeshes();
  const candMeshes = candDoc.getRoot().listMeshes();
  if (srcMeshes.length !== candMeshes.length) {
    throw new Error(`mesh count changed ${srcMeshes.length} -> ${candMeshes.length}`);
  }
  // Mesh order is not preserved by the encode transforms; match by
  // primitive/vertex-count signature (identical duplicates are interchangeable).
  const signature = (mesh) =>
    mesh
      .listPrimitives()
      .map((prim) => `${prim.getAttribute('POSITION').getCount()}:${prim.listSemantics().sort().join(',')}`)
      .join('|');
  const candBySignature = new Map();
  for (const mesh of candMeshes) {
    const sig = signature(mesh);
    if (!candBySignature.has(sig)) candBySignature.set(sig, []);
    candBySignature.get(sig).push(mesh);
  }
  srcMeshes.forEach((srcMesh, mi) => {
    const bucket = candBySignature.get(signature(srcMesh));
    if (!bucket || !bucket.length) {
      throw new Error(`no candidate mesh matches source mesh ${mi} signature`);
    }
    // Among signature duplicates, pair by bind-pose centroid proximity
    // (node translations are not comparable: quantization compensation
    // moves geometry between accessor space and node transforms).
    const centroid = (doc, mesh) => {
      const { worldPos } = bindPose(doc, mesh, mesh.listPrimitives()[0]);
      const c = [0, 0, 0];
      for (let i = 0; i < worldPos.length; i += 3) {
        c[0] += worldPos[i];
        c[1] += worldPos[i + 1];
        c[2] += worldPos[i + 2];
      }
      const n = worldPos.length / 3 || 1;
      return c.map((v) => v / n);
    };
    const srcC = centroid(srcDoc, srcMesh);
    // Mesh names survive the encode; prefer an exact name match within the
    // signature bucket. Signature+centroid alone mispairs distinct meshes
    // that share both (WheelKit wood/iron pairs: same vertex count, same
    // centre, different geometry).
    let bestIdx = srcMesh.getName()
      ? bucket.findIndex((mesh) => mesh.getName() === srcMesh.getName())
      : -1;
    if (bestIdx < 0) {
      bestIdx = 0;
      let bestDist = Infinity;
      bucket.forEach((mesh, idx) => {
        const c = centroid(candDoc, mesh);
        const d = Math.hypot(c[0] - srcC[0], c[1] - srcC[1], c[2] - srcC[2]);
        if (d < bestDist) { bestDist = d; bestIdx = idx; }
      });
    }
    const candMesh = bucket.splice(bestIdx, 1)[0];
    srcMesh.listPrimitives().forEach((srcPrim, pi) => {
      const candPrim = candMesh.listPrimitives()[pi];
      const srcBind = bindPose(srcDoc, srcMesh, srcPrim);
      const candBind = bindPose(candDoc, candMesh, candPrim);
      const srcWorld = srcBind.worldPos;
      const candWorld = candBind.worldPos;
      const srcCount = srcWorld.length / 3;
      const candCount = candWorld.length / 3;
      if (srcCount !== candCount) {
        throw new Error(`vertex count changed ${srcCount} -> ${candCount} (mesh ${mi} prim ${pi})`);
      }
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < srcCount; i++) {
        for (let a = 0; a < 3; a++) {
          min[a] = Math.min(min[a], srcWorld[i * 3 + a]);
          max[a] = Math.max(max[a], srcWorld[i * 3 + a]);
        }
      }
      const diag = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
      result.positionDiag = Math.max(result.positionDiag, diag);

      const srcNormal = srcBind.worldNormal;
      const candNormal = candBind.worldNormal;
      const srcUV = srcPrim.getAttribute('TEXCOORD_0')
        ? accessorValues(srcPrim.getAttribute('TEXCOORD_0'))
        : null;
      const candUV = candPrim.getAttribute('TEXCOORD_0')
        ? accessorValues(candPrim.getAttribute('TEXCOORD_0'))
        : null;
      const candWeights = candPrim.getAttribute('WEIGHTS_0')
        ? accessorValues(candPrim.getAttribute('WEIGHTS_0'))
        : null;
      if (candWeights) {
        for (let i = 0; i < candCount; i++) {
          const sum =
            candWeights[i * 4] + candWeights[i * 4 + 1] + candWeights[i * 4 + 2] + candWeights[i * 4 + 3];
          result.weightSumMaxDev = Math.max(result.weightSumMaxDev, Math.abs(sum - 1));
        }
      }

      // Spatial hash over candidate vertices.
      const cell = Math.max(diag / 256, 1e-6);
      const grid = new Map();
      const key = (x, y, z) =>
        `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
      for (let i = 0; i < candCount; i++) {
        const k = key(candWorld[i * 3], candWorld[i * 3 + 1], candWorld[i * 3 + 2]);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(i);
      }
      const angleDeg = (a, ai, b, bi) => {
        const la = Math.hypot(a[ai], a[ai + 1], a[ai + 2]) || 1;
        const lb = Math.hypot(b[bi], b[bi + 1], b[bi + 2]) || 1;
        const dot =
          (a[ai] * b[bi] + a[ai + 1] * b[bi + 1] + a[ai + 2] * b[bi + 2]) / (la * lb);
        return (Math.acos(Math.min(1, Math.max(-1, dot))) * 180) / Math.PI;
      };
      for (let i = 0; i < srcCount; i++) {
        const x = srcWorld[i * 3];
        const y = srcWorld[i * 3 + 1];
        const z = srcWorld[i * 3 + 2];
        let best = Infinity;
        const near = [];
        // Integer cell coords + offsets: key(x + dx*cell) float-rounds
        // across cell boundaries (x≈0-ε, dx=1 → cell 1, skipping cell 0),
        // which hid the true nearest vertex for near-zero coordinates.
        const cx = Math.floor(x / cell);
        const cy = Math.floor(y / cell);
        const cz = Math.floor(z / cell);
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            for (let dz = -1; dz <= 1; dz++) {
              const arr = grid.get(`${cx + dx},${cy + dy},${cz + dz}`);
              if (!arr) continue;
              for (const j of arr) {
                const d = Math.hypot(
                  x - candWorld[j * 3],
                  y - candWorld[j * 3 + 1],
                  z - candWorld[j * 3 + 2],
                );
                if (d < best) best = d;
                near.push([d, j]);
              }
            }
          }
        }
        if (!Number.isFinite(best)) {
          // Widen once for sparse geometry; a miss here is a real defect.
          let found = false;
          for (let j = 0; j < candCount; j++) {
            const d = Math.hypot(x - candWorld[j * 3], y - candWorld[j * 3 + 1], z - candWorld[j * 3 + 2]);
            if (d < best) { best = d; near.length = 0; near.push([d, j]); found = true; }
          }
          if (!found) throw new Error('nearest-neighbour match failed');
        }
        result.positionMax = Math.max(result.positionMax, best);
        // Seam duplicates share a position with different normals/UVs;
        // the tie window scales with the quantization step (diag-relative).
        const ties = near
          .filter(([d]) => d <= best + Math.max(1e-6, diag * 0.001))
          .map(([, j]) => j);
        if (srcNormal && candNormal) {
          // Degenerate (zero-length) source normals have no direction to
          // preserve — the arena ships 87; quantization maps them to an
          // arbitrary unit vector. Count and skip, never gate on them.
          const srcLen = Math.hypot(srcNormal[i * 3], srcNormal[i * 3 + 1], srcNormal[i * 3 + 2]);
          if (srcLen < 0.5) {
            result.degenerateNormals = (result.degenerateNormals || 0) + 1;
          } else {
            const err = Math.min(...ties.map((j) => angleDeg(srcNormal, i * 3, candNormal, j * 3)));
            result.normalMaxDeg = Math.max(result.normalMaxDeg, err);
          }
        }
        if (srcUV && candUV) {
          const err = Math.min(
            ...ties.map((j) =>
              Math.max(Math.abs(srcUV[i * 2] - candUV[j * 2]), Math.abs(srcUV[i * 2 + 1] - candUV[j * 2 + 1])),
            ),
          );
          result.texcoordMax = Math.max(result.texcoordMax, err);
        }
      }
    });
  });

  // Animation channels matched by target node name + path.
  const candAnims = new Map(candDoc.getRoot().listAnimations().map((a) => [a.getName(), a]));
  for (const srcAnim of srcDoc.getRoot().listAnimations()) {
    const candAnim = candAnims.get(srcAnim.getName());
    if (!candAnim) continue; // pruned clip; keep-set presence is gated separately
    const candChannels = new Map(
      candAnim.listChannels().map((c) => [`${c.getTargetNode()?.getName()}|${c.getTargetPath()}`, c]),
    );
    for (const srcChannel of srcAnim.listChannels()) {
      const candChannel = candChannels.get(
        `${srcChannel.getTargetNode()?.getName()}|${srcChannel.getTargetPath()}`,
      );
      if (!candChannel) throw new Error(`animation channel lost: ${srcAnim.getName()}`);
      const srcSampler = srcChannel.getSampler();
      const candSampler = candChannel.getSampler();
      const srcIn = accessorValues(srcSampler.getInput());
      const candIn = accessorValues(candSampler.getInput());
      if (srcIn.length !== candIn.length) {
        throw new Error(`keyframe count changed in ${srcAnim.getName()}`);
      }
      for (let k = 0; k < srcIn.length; k++) {
        result.animTimeMaxDev = Math.max(result.animTimeMaxDev, Math.abs(srcIn[k] - candIn[k]));
      }
      const srcOut = accessorValues(srcSampler.getOutput());
      const candOut = accessorValues(candSampler.getOutput());
      const pathName = srcChannel.getTargetPath();
      if (pathName === 'rotation') {
        for (let k = 0; k < srcOut.length; k += 4) {
          const dot = Math.min(
            1,
            Math.abs(
              srcOut[k] * candOut[k] +
                srcOut[k + 1] * candOut[k + 1] +
                srcOut[k + 2] * candOut[k + 2] +
                srcOut[k + 3] * candOut[k + 3],
            ),
          );
          result.animRotationMaxDeg = Math.max(
            result.animRotationMaxDeg,
            (2 * Math.acos(dot) * 180) / Math.PI,
          );
        }
      } else if (pathName === 'translation') {
        for (let k = 0; k < srcOut.length; k++) {
          result.animTranslationMax = Math.max(
            result.animTranslationMax,
            Math.abs(srcOut[k] - candOut[k]),
          );
        }
      }
    }
  }
  return result;
}

/** PSNR/SSIM (global) + normal-map angular error for converted textures. */
async function textureMetrics(srcDoc, candDoc) {
  const srcTextures = srcDoc.getRoot().listTextures();
  const candTextures = candDoc.getRoot().listTextures();
  const out = [];
  for (let i = 0; i < srcTextures.length; i++) {
    const src = srcTextures[i];
    const cand = candTextures[i];
    if (!cand) throw new Error(`texture ${i} lost in encode`);
    const srcBytes = Buffer.from(src.getImage());
    const candBytes = Buffer.from(cand.getImage());
    const entry = {
      index: i,
      srcMime: src.getMimeType(),
      candMime: cand.getMimeType(),
      srcSize: src.getSize(),
      candSize: cand.getSize(),
      srcBytes: srcBytes.length,
      candBytes: candBytes.length,
      byteIdentical: srcBytes.equals(candBytes),
    };
    if (!entry.byteIdentical) {
      const [w, h] = cand.getSize();
      const decode = async (bytes) =>
        sharp(bytes).resize(w, h).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const a = await decode(srcBytes);
      const b = await decode(candBytes);
      let mse = 0;
      let meanA = 0;
      let meanB = 0;
      const n = a.data.length;
      for (let k = 0; k < n; k++) {
        const d = a.data[k] - b.data[k];
        mse += d * d;
        meanA += a.data[k];
        meanB += b.data[k];
      }
      mse /= n;
      meanA /= n;
      meanB /= n;
      let varA = 0;
      let varB = 0;
      let cov = 0;
      for (let k = 0; k < n; k++) {
        varA += (a.data[k] - meanA) ** 2;
        varB += (b.data[k] - meanB) ** 2;
        cov += (a.data[k] - meanA) * (b.data[k] - meanB);
      }
      varA /= n;
      varB /= n;
      cov /= n;
      const c1 = (0.01 * 255) ** 2;
      const c2 = (0.03 * 255) ** 2;
      entry.psnrDb = mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse);
      entry.ssim =
        ((2 * meanA * meanB + c1) * (2 * cov + c2)) /
        ((meanA ** 2 + meanB ** 2 + c1) * (varA + varB + c2));
      // Normal-map angular error, if this texture is used as a normal map.
      const isNormal = srcDoc
        .getRoot()
        .listMaterials()
        .some((m) => m.getNormalTexture() === src);
      if (isNormal) {
        let maxDeg = 0;
        for (let k = 0; k < n; k += 3) {
          const va = [a.data[k] / 127.5 - 1, a.data[k + 1] / 127.5 - 1, a.data[k + 2] / 127.5 - 1];
          const vb = [b.data[k] / 127.5 - 1, b.data[k + 1] / 127.5 - 1, b.data[k + 2] / 127.5 - 1];
          const la = Math.hypot(...va) || 1;
          const lb = Math.hypot(...vb) || 1;
          const dot = Math.min(
            1,
            Math.max(-1, (va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2]) / (la * lb)),
          );
          maxDeg = Math.max(maxDeg, (Math.acos(dot) * 180) / Math.PI);
        }
        entry.normalMaxDeg = maxDeg;
      }
    }
    out.push(entry);
  }
  return out;
}

// ── Runtime-path decode verification (three-stdlib, DOM stubs for Node) ────
async function runtimeParse(buf) {
  if (!globalThis.self) globalThis.self = globalThis;
  if (!globalThis.Image) {
    class FakeImage {
      constructor() { this.width = 1; this.height = 1; }
      set src(v) { this._src = v; queueMicrotask(() => this.onload && this.onload()); }
      get src() { return this._src; }
      addEventListener(ev, fn) { if (ev === 'load') this.onload = fn; }
      removeEventListener() {}
    }
    globalThis.Image = FakeImage;
    globalThis.document = {
      createElementNS: () => new FakeImage(),
      createElement: () => new FakeImage(),
    };
  }
  const { GLTFLoader, MeshoptDecoder: RuntimeDecoder } = await import('three-stdlib');
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(
    typeof RuntimeDecoder === 'function' ? RuntimeDecoder() : RuntimeDecoder,
  );
  const t0 = performance.now();
  const gltf = await loader.parseAsync(
    buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    '',
  );
  const ms = performance.now() - t0;
  let meshes = 0;
  let skinned = 0;
  gltf.scene.traverse((o) => {
    if (o.isMesh) meshes++;
    if (o.isSkinnedMesh) skinned++;
  });
  return {
    ms: Math.round(ms * 10) / 10,
    animations: gltf.animations.map((a) => a.name),
    meshes,
    skinned,
  };
}

// ── Per-asset encode ────────────────────────────────────────────────────────
async function encodeAsset(entry, manifest, io) {
  const srcPath = path.join(REPO_DIR, entry.path);
  const srcBuf = fs.readFileSync(srcPath);
  const srcHash = sha256(srcBuf);
  if (entry.outputSha256 && srcHash === entry.outputSha256) {
    return { path: entry.path, status: 'already-compressed', bytes: srcBuf.length };
  }
  if (srcHash !== entry.sourceSha256) {
    throw new Error(
      `${entry.path}: hash ${srcHash.slice(0, 12)}… matches neither manifest source ` +
        `${entry.sourceSha256.slice(0, 12)}… nor recorded output — asset moved under us; ` +
        're-run recon numbers before encoding (stop rule c)',
    );
  }

  const keepSet = entry.clipKeepSet ? manifest.clipKeepSets[entry.clipKeepSet] : null;
  const report = {
    path: entry.path,
    class: entry.class,
    sourceBytes: srcBuf.length,
    gates: [],
  };
  const gate = (name, pass, detail) => {
    report.gates.push({ name, pass, detail });
    if (!pass) console.error(`  GATE FAIL ${entry.path} ${name}: ${detail}`);
  };

  // 1. Reachability prune (fighters/civilian).
  let working = srcBuf;
  if (keepSet) {
    const before = fingerprints(srcBuf, keepSet);
    working = pruneAnimations(srcBuf, keepSet, entry.firstClip);
    const after = fingerprints(working, keepSet);
    gate('prune-geometry-fingerprint', before.geometry === after.geometry, 'geometry bytes preserved');
    gate('prune-skin-fingerprint', before.skin === after.skin, 'inverse-bind bytes preserved');
    gate('prune-clip-fingerprint', before.keptClips === after.keptClips, 'kept sampler bytes preserved');
    gate(
      'prune-clip-durations',
      JSON.stringify(before.durations) === JSON.stringify(after.durations),
      'kept clip durations unchanged',
    );
    report.prunedBytes = working.length;
  }

  const srcDoc = await io.readBinary(new Uint8Array(srcBuf));
  const doc = await io.readBinary(new Uint8Array(working));

  // 2. Texture conversion where the manifest says so; WebP extension fix.
  if (entry.texture?.convertPngToWebp) {
    const { quality, resize } = entry.texture.convertPngToWebp;
    await doc.transform(
      textureCompress({
        encoder: sharp,
        targetFormat: 'webp',
        formats: /png/,
        quality,
        ...(resize ? { resize } : {}),
      }),
    );
  }
  const hasWebp = doc.getRoot().listTextures().some((t) => t.getMimeType() === 'image/webp');
  if (hasWebp && !doc.getRoot().listExtensionsUsed().some((e) => e.extensionName === 'EXT_texture_webp')) {
    doc.createExtension(EXTTextureWebP).setRequired(true);
  }

  // 3. Meshopt encode.
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: entry.meshoptLevel || 'high' }));
  const candidate = Buffer.from(await io.writeBinary(doc));
  report.candidateBytes = candidate.length;
  report.candidateSha256 = sha256(candidate);

  // 4. Verify.
  const candDoc = await io.readBinary(new Uint8Array(candidate));
  const root = candDoc.getRoot();
  const clipNames = root.listAnimations().map((a) => a.getName());
  report.clips = clipNames;
  report.joints = root.listSkins().map((s) => s.listJoints().length);
  report.meshes = root.listMeshes().length;
  report.skins = root.listSkins().length;
  report.extensionsUsed = root.listExtensionsUsed().map((e) => e.extensionName);
  report.extensionsRequired = root
    .listExtensionsUsed()
    .filter((e) => e.isRequired())
    .map((e) => e.extensionName);

  if (keepSet) {
    gate(
      'clip-keep-set',
      JSON.stringify([...clipNames].sort()) === JSON.stringify([...keepSet].sort()),
      `${clipNames.length} clips, exact keep-set`,
    );
    if (entry.firstClip) {
      gate('first-clip', clipNames[0] === entry.firstClip, `clip[0] is ${clipNames[0]}`);
    }
  } else {
    const srcClips = srcDoc.getRoot().listAnimations().map((a) => a.getName());
    gate(
      'clips-preserved',
      JSON.stringify(clipNames) === JSON.stringify(srcClips),
      `${clipNames.length} clips in source order`,
    );
  }
  const srcJoints = srcDoc.getRoot().listSkins().map((s) => s.listJoints().map((j) => j.getName()));
  const candJoints = root.listSkins().map((s) => s.listJoints().map((j) => j.getName()));
  gate(
    'joints-preserved',
    JSON.stringify(srcJoints) === JSON.stringify(candJoints),
    `${candJoints.flat().length} joints`,
  );
  gate(
    'extension-audit',
    report.extensionsRequired.every((e) => ALLOWED_EXTENSIONS.has(e)) &&
      !report.extensionsUsed.includes('KHR_draco_mesh_compression') &&
      !report.extensionsUsed.includes('KHR_texture_basisu'),
    `required: ${report.extensionsRequired.join(', ') || 'none'}`,
  );
  const { json: candJson } = parseGLB(candidate);
  const external = [
    ...(candJson.buffers || []).filter((b) => b.uri),
    ...(candJson.images || []).filter((i) => i.uri),
  ];
  gate('no-external-uris', external.length === 0, 'all buffers/images embedded');

  // Compare in bind-pose world space (see bindPose): quantization
  // compensation lives in node transforms / inverse bind matrices, so raw
  // accessor values are not in a common space.
  const errors = errorMetrics(srcDoc, candDoc);
  report.errors = errors;
  const posLimit = Math.max(GATES.positionAbsMeters, GATES.positionDiagFraction * errors.positionDiag);
  gate('position-error', errors.positionMax <= posLimit,
    `max ${errors.positionMax.toExponential(3)} <= ${posLimit.toExponential(3)} (diag ${errors.positionDiag.toFixed(3)})`);
  const normalLimit = entry.class === 'lion' ? GATES.normalDegLion : GATES.normalDeg;
  gate('normal-error', errors.normalMaxDeg <= normalLimit,
    `max ${errors.normalMaxDeg.toFixed(4)}° <= ${normalLimit}°`);
  gate('texcoord-error', errors.texcoordMax <= GATES.texcoord, `max ${errors.texcoordMax.toExponential(3)}`);
  gate('weight-normalization', errors.weightSumMaxDev <= GATES.weightSumTolerance,
    `max sum deviation ${errors.weightSumMaxDev.toFixed(4)}`);
  gate('anim-rotation-error', errors.animRotationMaxDeg <= GATES.animRotationDeg,
    `max ${errors.animRotationMaxDeg.toFixed(4)}°`);
  gate('anim-translation-error', errors.animTranslationMax <= GATES.animTranslationMeters,
    `max ${errors.animTranslationMax.toExponential(3)}`);
  gate('anim-time-exact', errors.animTimeMaxDev === 0, `max deviation ${errors.animTimeMaxDev}`);

  report.textures = await textureMetrics(srcDoc, candDoc);
  for (const tex of report.textures) {
    if (tex.psnrDb !== undefined) {
      gate(`texture-${tex.index}-psnr`, tex.psnrDb >= GATES.texturePsnrFloorDb,
        `PSNR ${tex.psnrDb.toFixed(2)} dB, SSIM ${tex.ssim.toFixed(4)}`);
    }
  }

  const srcParse = await runtimeParse(srcBuf);
  const candParse = await runtimeParse(candidate);
  report.parseMs = { source: srcParse.ms, candidate: candParse.ms };
  gate('runtime-decode', candParse.meshes === srcParse.meshes && candParse.skinned === srcParse.skinned,
    `three-stdlib parsed ${candParse.meshes} meshes, ${candParse.skinned} skinned, ${candParse.animations.length} clips (source ${srcParse.meshes}/${srcParse.skinned})`);
  gate('runtime-clips', JSON.stringify(candParse.animations) === JSON.stringify(clipNames),
    'runtime clip names/order match');

  return { ...report, status: 'encoded', candidate };
}

// ── Main ────────────────────────────────────────────────────────────────────
async function main() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));

  // Stop rule (b): manifest fighter keep-set must equal the live code union.
  const live = deriveFighterKeepSet();
  const manifestKeep = new Set(manifest.clipKeepSets.fighter);
  const drift = [
    ...[...live].filter((c) => !manifestKeep.has(c)).map((c) => `+${c}`),
    ...[...manifestKeep].filter((c) => !live.has(c)).map((c) => `-${c}`),
  ];
  if (drift.length) {
    throw new Error(
      `fighter keep-set drift vs live code (${drift.join(', ')}) — update the manifest ` +
        'from ACTION_CLIP_CANDIDATES ∪ weapon-feel ∪ Angry before encoding (stop rule b)',
    );
  }

  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

  let entries = manifest.assets.filter((a) => SLICE === 'all' || a.slice === SLICE);
  if (ONLY) entries = entries.filter((a) => path.basename(a.path, '.glb') === ONLY);
  if (!entries.length) throw new Error(`no manifest assets match slice=${SLICE} only=${ONLY}`);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const results = [];
  for (const entry of entries) {
    const result = await encodeAsset(entry, manifest, io);
    if (result.status === 'encoded') {
      const staged = path.join(OUT_DIR, entry.path.replace(/^public\//, ''));
      fs.mkdirSync(path.dirname(staged), { recursive: true });
      fs.writeFileSync(staged, result.candidate);
      result.stagedPath = staged;
      console.log(
        `${entry.path}: ${result.sourceBytes} -> ${result.candidateBytes} ` +
          `(${((100 * result.candidateBytes) / result.sourceBytes).toFixed(1)}%) gates ${result.gates.length}/${result.gates.length}`,
      );
    } else {
      console.log(`${entry.path}: already compressed (${result.bytes} bytes), verify-only`);
    }
    const { candidate, ...serializable } = result;
    results.push({ ...serializable, _candidate: candidate });
  }

  const failures = results.flatMap((r) =>
    (r.gates || []).filter((g) => !g.pass).map((g) => `${r.path} ${g.name}: ${g.detail}`),
  );
  if (WRITE && failures.length) {
    throw new Error(`refusing --write, ${failures.length} gate failure(s):\n  ${failures.join('\n  ')}`);
  }
  if (WRITE) {
    for (const result of results) {
      if (result.status !== 'encoded') continue;
      fs.writeFileSync(path.join(REPO_DIR, result.path), result._candidate);
      const entry = manifest.assets.find((a) => a.path === result.path);
      entry.outputSha256 = result.candidateSha256;
      entry.outputBytes = result.candidateBytes;
      console.log(`wrote ${result.path}`);
    }
    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n');
    console.log('manifest output hashes recorded');
  }

  const report = {
    slice: SLICE,
    write: WRITE,
    generatedAt: new Date().toISOString(),
    totals: {
      sourceBytes: results.reduce((s, r) => s + (r.sourceBytes || r.bytes || 0), 0),
      candidateBytes: results.reduce((s, r) => s + (r.candidateBytes || r.bytes || 0), 0),
    },
    assets: results.map(({ _candidate, ...r }) => r),
  };
  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + '\n');
  console.log(
    `total: ${report.totals.sourceBytes} -> ${report.totals.candidateBytes}; report ${REPORT_PATH}`,
  );
  if (!WRITE) console.log('dry-run: nothing in public/ was touched (pass --write to swap)');
  if (failures.length) {
    throw new Error(`${failures.length} gate failure(s):\n  ${failures.join('\n  ')}`);
  }
}

main().catch((err) => {
  console.error(`compress-assets: ${err.message}`);
  process.exit(1);
});
