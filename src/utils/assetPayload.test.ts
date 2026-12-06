/**
 * COMPRESSION-1A — shipping payload pins (brief §4).
 *
 * "Shipping" is computed from the tree: everything under `public/` minus the
 * dev-only prune list declared in `vite.config.ts`
 * (`DEV_ONLY_PUBLIC_FILES`), which this test reads from that file so the two
 * cannot drift silently. Exceeding a pin fails the gate; the pin does not
 * move to meet the payload. COMPRESSION-1B (static tail) tightens these to
 * GLBs ≤ 18,200,000 / public ≤ 39,000,000 / models ≤ 16,950,000.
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

function shippingPayload(): { publicBytes: number; glbBytes: number; glbCount: number } {
  const devOnly = devOnlyPublicFiles();
  let publicBytes = 0;
  let glbBytes = 0;
  let glbCount = 0;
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
      }
    }
  };
  walk(PUBLIC_DIR);
  return { publicBytes, glbBytes, glbCount };
}

describe('COMPRESSION-1A shipping payload pins', () => {
  const payload = shippingPayload();

  test('shipping GLBs stay within the 1A pin', () => {
    expect(payload.glbCount).toBeGreaterThan(0);
    expect(payload.glbBytes).toBeLessThanOrEqual(22_000_000);
  });

  test('shipping public/ stays within the 1A pin', () => {
    expect(payload.publicBytes).toBeLessThanOrEqual(42_800_000);
  });
});
