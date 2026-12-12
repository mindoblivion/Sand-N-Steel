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
 * OPT-SWEEP + GLTF-TRANSFORM (Dec 9 2026) tightens all three pins:
 * dead artwork/icon-source pruned from shipping, backdrop/icon PNGs
 * oxipng/sharp-optimized, static-tail GLBs re-optimized (29 files).
 * Measured at landing: public 35,450,342 / GLBs 17,828,784 /
 * models 16,662,280.
 * CC0-SURFACES-2 + KEEPER-VOICE (Dec 9 2026, Walter-approved wiring,
 * combined placement) deliberately raise the public pin to 38,500,000:
 * 10 WebP surfaces add 411,776 bytes (cc0-wire alone: pin 36,000,000,
 * measured 35,862,118) and the Piper keeper voice pack adds 2,505,565
 * bytes (60 OGG, public/audio/voice; voice-wire alone: pin 38,100,000).
 * Combined measured shipping public 38,367,683
 * (= 35,450,342 + 411,776 + 2,505,565). GLB/models pins do not move.
 * MUSIC-OPUS (Dec 11 2026) tightens the public pin (see combined pin below): the five
 * music tracks above ~110 kbps were re-encoded Vorbis -> Opus 96 kbps
 * constrained VBR (same .ogg filenames/container), saving 3,803,722 bytes
 * (music 11,404,407 -> 7,600,685; measured shipping public 34,563,961).
 * city_explore (48 kbps, 16 kHz) and defeat_cue (~95 kbps) were left as
 * Vorbis: re-encoding them would add generation loss for no byte saving.
 * GLB/models pins do not move.
 * FONTSOURCE-1 (Dec 11 2026, Walter-authorized) deliberately raises the
 * public pin to 38,650,000: self-hosted Cinzel/Rajdhani WOFF2 + OFL texts +
 * fonts.css add 168,792 bytes in public/fonts/ (plus font credit lines in
 * public/CREDITS.md), replacing the Google Fonts network dependency.
 * Measured shipping public after the slice: 38,537,589. GLB/models pins
 * do not move. Combined MUSIC-OPUS + FONTSOURCE-1 (both Dec 11 2026,
 * landed in the same tree): measured shipping public 34,733,867
 * (= 38,537,589 - 3,803,722), so the public pin is 34,900,000.
 * WAVE2-UNION (Dec 11 2026): wave2 Opus set (all 7 tracks, 56-64 kbps;
 * music 4,951,338) chosen over wave1 96 kbps set — ONE set ships.
 * Ear gate: Walter listen-check owed before freeze. Pins tightened:
 * public 32,300,000 / music 5,200,000.
 * MESH-WIRING (Dec 11 2026, Walter-ordered mesh wave): 23 rigged keeper
 * figures + 5 arena props wired into interiors, meshopt-optimized
 * (2,510,760 raw -> 1,034,600 shipped). Deliberate pin raise to measured
 * +~180KB headroom: public 33,300,000 / GLBs 19,050,000 / models
 * 17,900,000. Horse tiers NOT shipped (pale-coat defect, +8.78MB raw).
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
  musicBytes: number;
} {
  const devOnly = devOnlyPublicFiles();
  let publicBytes = 0;
  let glbBytes = 0;
  let glbCount = 0;
  let modelsBytes = 0;
  let musicBytes = 0;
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
        if (rel.startsWith('music/')) musicBytes += size;
      }
    }
  };
  walk(PUBLIC_DIR);
  return { publicBytes, glbBytes, glbCount, modelsBytes, musicBytes };
}

describe('COMPRESSION-1B shipping payload pins', () => {
  const payload = shippingPayload();

  test('shipping GLBs stay within the 1B pin', () => {
    expect(payload.glbCount).toBeGreaterThan(0);
    expect(payload.glbBytes).toBeLessThanOrEqual(19_050_000);
  });

  test('shipping public/ stays within the 1B pin', () => {
    expect(payload.publicBytes).toBeLessThanOrEqual(33_300_000);
  });

  test('public/models/ stays within the 1B pin', () => {
    expect(payload.modelsBytes).toBeLessThanOrEqual(17_900_000);
  });

  // MUSIC-OPUS: music was the largest non-GLB payload (11,404,407 bytes).
  // Pin the re-encoded total and the codec of the five converted tracks so
  // a future asset drop cannot silently restore 160 kbps Vorbis. Filenames
  // stay .ogg (Ogg container, Opus codec) so the service-worker ranged-media
  // handling and every track URL are unchanged.
  test('public/music/ stays within the MUSIC-OPUS pin', () => {
    expect(payload.musicBytes).toBeLessThanOrEqual(5_200_000);
  });

  test('re-encoded music tracks carry an OpusHead header', () => {
    for (const name of [
      'arena_combat',
      'boss_final',
      'ludus_train',
      'title_main',
      'victory_cue',
      'city_explore',
      'defeat_cue',
    ]) {
      const head = readFileSync(join(PUBLIC_DIR, 'music', `${name}.ogg`)).subarray(0, 64);
      expect(head.includes(Buffer.from('OpusHead'))).toBe(true);
    }
  });
});
