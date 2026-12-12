/**
 * COMPRESSION-1A-1 — fence for the compression pipeline manifest.
 *
 * Pins, from the tree (not restated from the brief):
 *   1. the manifest covers exactly the shipping GLB set — every GLB under
 *      `public/` minus the vite dev-only prune list;
 *   2. the fighter clip keep-set equals the live code union
 *      (ACTION_CLIP_CANDIDATES ∪ weapon-feel clips ∪ Angry) — the October
 *      staging went stale exactly here (Sword_Regular_B);
 *   3. no script defaults to Draco or in-place overwrite anymore, and the
 *      package scripts point at the manifest pipeline;
 *   4. sharp is a direct devDependency (build-time only) and is never
 *      imported from `src/`.
 *
 * Run with: bun test src/utils/compressionManifest.test.ts
 */
// @ts-ignore — bun:test is available at runtime via bun test
import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_DIR = fileURLToPath(new URL('../../', import.meta.url));

interface ManifestEntry {
  path: string;
  class: string;
  slice: string;
  clipKeepSet?: string;
  meshoptLevel: string;
  sourceSha256: string;
  outputSha256: string | null;
}
interface Manifest {
  clipKeepSets: Record<string, string[]>;
  assets: ManifestEntry[];
}
const manifest = JSON.parse(
  readFileSync(join(REPO_DIR, 'scripts/compress-assets.manifest.json'), 'utf8'),
) as Manifest;

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return walk(path);
    return [path];
  });
}

describe('COMPRESSION-1A-1 — manifest fence', () => {
  test('manifest covers exactly the shipping GLB set', () => {
    const viteConfig = readFileSync(join(REPO_DIR, 'vite.config.ts'), 'utf8');
    const devOnly = new Set(
      [...viteConfig.matchAll(/'(_workspace[^']+|colosseum-loading-assets\.zip)'/g)].map(
        (m) => m[1],
      ),
    );
    const shipping = walk(join(REPO_DIR, 'public'))
      .filter((p) => p.endsWith('.glb'))
      .map((p) => p.slice(REPO_DIR.length))
      .filter((p) => !devOnly.has(p.split('/').pop() as string))
      .sort();
    expect(manifest.assets.map((a) => a.path).sort()).toEqual(shipping);
  });

  test('fighter keep-set equals the live code union', () => {
    const meshSrc = readFileSync(
      join(REPO_DIR, 'src/components/3d/GladiatorMesh.tsx'),
      'utf8',
    );
    const block = meshSrc.match(/ACTION_CLIP_CANDIDATES[^=]*=\s*\{([\s\S]*?)\n\};/);
    expect(block).not.toBeNull();
    const live = new Set(['Angry']);
    for (const m of (block as RegExpMatchArray)[1].matchAll(/'([A-Za-z0-9_]+)'/g)) {
      live.add(m[1]);
    }
    const feelSrc = readFileSync(join(REPO_DIR, 'src/utils/duelWeaponFeel.ts'), 'utf8');
    for (const m of feelSrc.matchAll(/(?:lightClip|heavyClip):\s*'([A-Za-z0-9_]+)'/g)) {
      live.add(m[1]);
    }
    expect([...manifest.clipKeepSets.fighter].sort()).toEqual([...live].sort());
    expect(manifest.clipKeepSets.fighter).toHaveLength(32);
    expect(manifest.clipKeepSets.fighter[0]).toBe('Angry');
  });

  test('every entry is meshopt high with a recorded source hash', () => {
    for (const entry of manifest.assets) {
      expect(entry.meshoptLevel, entry.path).toBe('high');
      expect(entry.sourceSha256, entry.path).toMatch(/^[0-9a-f]{64}$/);
      expect(['1a', '1b', 'kaykit-1', 'mesh-wave-1'], entry.path).toContain(entry.slice);
    }
    expect(manifest.assets.filter((a) => a.slice === '1a')).toHaveLength(10);
    // Mesh-wave (Dec 11 2026): 23 keeper figures + 5 arena props, meshopt high.
    expect(manifest.assets.filter((a) => a.slice === 'mesh-wave-1')).toHaveLength(28);
  });

  test('no Draco-default or in-place script survives; package scripts repointed', () => {
    const pkg = JSON.parse(readFileSync(join(REPO_DIR, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
      devDependencies: Record<string, string>;
      dependencies: Record<string, string>;
    };
    expect(pkg.scripts['compress:glb']).toBe('node scripts/compress-assets.mjs');
    expect(pkg.scripts['optimize:glb']).toBe('node scripts/compress-assets.mjs');
    const scriptFiles = readdirSync(join(REPO_DIR, 'scripts'));
    expect(scriptFiles).not.toContain('gltf-transform-optimize.js');
    expect(scriptFiles).not.toContain('optimize-glb.js');
    expect(scriptFiles).not.toContain('prepare-civilian-glb.mjs');
    const pipeline = readFileSync(join(REPO_DIR, 'scripts/compress-assets.mjs'), 'utf8');
    expect(pipeline).not.toMatch(/from 'draco3dgltf'|require\(['"]draco/);
    expect(pipeline).toContain('Dry-run by default');
  });

  test('sharp is build-time only: direct devDependency, never imported in src/', () => {
    const pkg = JSON.parse(readFileSync(join(REPO_DIR, 'package.json'), 'utf8')) as {
      devDependencies: Record<string, string>;
      dependencies: Record<string, string>;
    };
    expect(pkg.devDependencies.sharp).toBeDefined();
    expect(pkg.dependencies.sharp).toBeUndefined();
    const srcFiles = walk(join(REPO_DIR, 'src')).filter((p) => /\.(ts|tsx)$/.test(p));
    const offenders = srcFiles.filter((p) =>
      /from\s+['"]sharp['"]|import\(\s*['"]sharp['"]\)/.test(readFileSync(p, 'utf8')),
    );
    expect(offenders).toEqual([]);
  });
});
