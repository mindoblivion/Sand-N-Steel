/**
 * MESH-WIRING (Dec 11 2026) — registry vs shipped files.
 * Every wired keeper/prop GLB exists under public/, carries its clips, and
 * the pale-coat horse tiers stay unwired and out of public/.
 * Run with: bun test src/utils/meshWaveAssets.test.ts
 */
// @ts-ignore — bun:test is available at runtime via bun test
import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARENA_PROP_MODELS, HORSE_TIERS, KEEPER_MODELS } from '../data/meshWaveAssets';
import { KEEPERS } from '../data/keepers';

const PUBLIC_DIR = fileURLToPath(new URL('../../public/', import.meta.url));

function glbAnimationNames(path: string): string[] {
  const buf = readFileSync(join(PUBLIC_DIR, path));
  expect(buf.toString('ascii', 0, 4)).toBe('glTF');
  const jsonLength = buf.readUInt32LE(12);
  const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLength));
  return (json.animations ?? []).map((a: { name?: string }) => a.name ?? '');
}

describe('mesh-wave keeper wiring', () => {
  test('23 keeper figures registered, 20 matching the keeper registry', () => {
    expect(KEEPER_MODELS).toHaveLength(23);
    const registryIds = new Set(KEEPERS.map((k) => k.id));
    const matched = KEEPER_MODELS.filter((m) => registryIds.has(m.keeperId));
    expect(matched).toHaveLength(20);
    for (const model of matched) {
      const keeper = KEEPERS.find((k) => k.id === model.keeperId);
      expect(model.buildingId).toBe(keeper?.buildingId);
    }
  });

  test('every keeper GLB ships with Idle + Gesture clips', () => {
    for (const model of KEEPER_MODELS) {
      expect(existsSync(join(PUBLIC_DIR, model.path))).toBe(true);
      const clips = glbAnimationNames(model.path);
      expect(clips).toContain('Idle');
      expect(clips).toContain('Gesture');
    }
  });

  test('arena props ship; animated props carry their clip', () => {
    expect(ARENA_PROP_MODELS).toHaveLength(5);
    for (const prop of ARENA_PROP_MODELS) {
      expect(existsSync(join(PUBLIC_DIR, prop.path))).toBe(true);
      if (prop.clip) expect(glbAnimationNames(prop.path)).toContain(prop.clip);
    }
  });

  test('horse tiers stay flagged pale and unwired', () => {
    expect(HORSE_TIERS).toHaveLength(5);
    for (const horse of HORSE_TIERS) {
      expect(horse.wired).toBe(false);
      expect(horse.defect).toBe('pale-coat-bake');
      expect(existsSync(join(PUBLIC_DIR, 'models/horses', horse.file))).toBe(false);
      expect(existsSync(join(PUBLIC_DIR, 'models', horse.file))).toBe(false);
    }
  });
});
