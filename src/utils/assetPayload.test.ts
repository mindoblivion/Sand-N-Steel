/**
 * COMPRESSION-1 — shipping payload pins (brief §4), at the final 1B values.
 *
 * "Shipping" is computed from the tree: everything under `public/` minus the
 * dev-only prune list declared in `vite.config.ts`
 * (`DEV_ONLY_PUBLIC_FILES`), which this test reads from that file so the two
 * cannot drift silently. Exceeding a pin fails the gate; the pin does not
 * move to meet the payload. 1A landed GLBs ≤ 22,000,000 / public ≤
 * 42,800,000; 1B (static tail) tightened to the pins below
 * (measured at landing: GLBs 17,995,312 / public 38,799,140 /
 * models 16,763,460). ROMAN-SURFACES (Dec 8 2026) deliberately raises the
 * public pin to 39,250,000: authorized CC0 surface sets add 237,900 bytes
 * (recon cap 2MB) plus public/CREDITS.md; measured shipping public after
 * the slice is ~39.14MB. The GLB/models pins do not move.
 *
 * Run with: bun test src/utils/assetPayload.test.ts
 */
// @ts-ignore — bun:test is available at runtime via bun test
import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_DIR = fileURLToPath(new URL('../../', import.meta.url));
const PUBLIC_DIR = join(REPO_DIR, 'public');

function devOnlyPublicFiles(): Set<string> {
  const config = readFileSync(join(REPO_DIR, 'vite.config.ts'), 'utf8');
  const block = config.match(/DEV_ONLY_PUBLIC_FILES = \[([\s\S]*?)\]/);
  if (!block) throw new Error('DEV_ONLY_PUBLIC_FILES not found in vite.config.ts');
  return new Set([...block[1].matchAll(/'([^']+)'/g)].map((m) => m[1]));
}

function shippingPayload(): {
  publicBytes: number;
  glbBytes: number;
  glbCount: number;
  modelsBytes: number;
} {
  const devOnly = devOnlyPublicFiles();
  let publicBytes = 0;
  let glbBytes = 0;
  let glbCount = 0;
  let modelsBytes = 0;
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(path);
      } else {
        const rel = relative(PUBLIC_DIR, path);
        if (devOnly.has(rel)) continue;
        const size = statSync(path).size;
        publicBytes += size;
        if (rel.endsWith('.glb')) {
          glbBytes += size;
          glbCount += 1;
        }
        if (rel.startsWith('models/')) modelsBytes += size;
      }
    }
  };
  walk(PUBLIC_DIR);
  return { publicBytes, glbBytes, glbCount, modelsBytes };
}

describe('COMPRESSION-1B shipping payload pins', () => {
  const payload = shippingPayload();

  test('shipping GLBs stay within the 1B pin', () => {
    expect(payload.glbCount).toBeGreaterThan(0);
    expect(payload.glbBytes).toBeLessThanOrEqual(18_200_000);
  });

  test('shipping public/ stays within the 1B pin', () => {
    expect(payload.publicBytes).toBeLessThanOrEqual(39_250_000);
  });

  test('public/models/ stays within the 1B pin', () => {
    expect(payload.modelsBytes).toBeLessThanOrEqual(16_950_000);
  });
});
