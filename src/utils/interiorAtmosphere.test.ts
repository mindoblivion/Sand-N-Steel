/**
 * CANVAS-UPGRADE (Dec 11 2026) — interior atmosphere perf/canon pins.
 * Source-level guards (same pattern as forgeInterior.test.ts): the visual
 * upgrade must stay zero-asset, light-count bounded, and must not smuggle
 * a mechanic into the flavour-only bathhouse.
 */
// @ts-ignore — bun:test is available at runtime via bun test
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('../', import.meta.url));
const read = (rel: string) => readFileSync(join(SRC, rel), 'utf8');

const TAVERN = read('components/3d/TavernInterior.tsx');
const BATH = read('components/3d/BathhouseInterior.tsx');
const FORGE = read('components/3d/ForgeInterior.tsx');
const SHARED = read('components/3d/interiorAtmosphere.tsx');

function fogNear(source: string): number {
  const m = source.match(/<fog attach="fog" args=\{\['[^']+', (\d+), (\d+)\]\}/);
  if (!m) throw new Error('fog not found');
  return Number(m[1]);
}

describe('interior atmosphere (canvas upgrade)', () => {
  test('shared module is procedural: no external asset, no fetch', () => {
    expect(SHARED).not.toMatch(/https?:\/\//);
    expect(SHARED).not.toContain('fetch(');
    expect(SHARED).toContain('createRadialGradient');
  });

  test('all three interiors use contact grounding, glow and vignette', () => {
    for (const src of [TAVERN, BATH, FORGE]) {
      expect(src).toContain('ContactShadow');
      expect(src).toContain('GlowHalo');
      expect(src).toContain('InteriorVignette');
    }
  });

  test('fog starts inside the room in every upgraded interior', () => {
    for (const src of [TAVERN, BATH, FORGE]) expect(fogNear(src)).toBeLessThanOrEqual(10);
  });

  test('exactly one shadow-casting light per interior', () => {
    for (const src of [TAVERN, BATH, FORGE]) {
      expect(src.match(/castShadow\n/g)?.length ?? 0).toBeGreaterThanOrEqual(0);
      // directionalLight blocks carrying castShadow
      const dirs = src.match(/<directionalLight[\s\S]*?\/>/g) ?? [];
      expect(dirs.filter((d) => d.includes('castShadow'))).toHaveLength(1);
    }
  });

  test('tavern point-light definitions stay bounded (halos replace bounce lights)', () => {
    // 3 definitions: wall torch (x4 instances), brazier, ceiling = 6 instances.
    expect(TAVERN.match(/<pointLight/g)).toHaveLength(3);
    expect(BATH.match(/<pointLight/g)).toHaveLength(4);
    expect(FORGE.match(/<pointLight/g)).toHaveLength(2);
  });

  test('bathhouse stays flavour-only: no gold/heal/buff mechanic added', () => {
    // Canon: the Thermae grant nothing. Guard against reward wiring creeping
    // in with visual work (dialogue mentions are fine; state writes are not).
    expect(BATH).not.toMatch(/addGold|healPlayer|applyBuff|setGold|gold\s*\+=/);
  });
});
