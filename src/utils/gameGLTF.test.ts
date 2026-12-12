/**
 * COMPRESSION-1A-0 — fence for the runtime decoder contract.
 *
 * Every GLB load/preload goes through `gameGLTF.ts`, which always passes
 * `useDraco=false, useMeshopt=true` to drei's `useGLTF`. This suite pins:
 *   1. the wrapper's decoder options, in source;
 *   2. that no other non-test file in `src/` imports `useGLTF` from drei
 *      (static or dynamic), so the contract cannot be bypassed by a new
 *      call site reaching for the library default;
 *   3. that no CDN decoder host string exists in shipped `src/` source,
 *      and no decoder path on that host exists anywhere in `src/`.
 *
 * Run with: bun test src/utils/gameGLTF.test.ts
 */
// @ts-ignore — bun:test is available at runtime via bun test
import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC_DIR = fileURLToPath(new URL('../', import.meta.url));
const WRAPPER = join(SRC_DIR, 'utils/gameGLTF.ts');
// Built dynamically so this fence does not trip over its own needle.
const CDN_DECODER_HOST = ['gstatic', 'com'].join('.');
// The decoder path on that host — built dynamically for the same reason.
const CDN_DECODER_PATH = `${CDN_DECODER_HOST}/draco`;

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return walk(path);
    return entry.isFile() && /\.(ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}

const ALL_FILES = walk(SRC_DIR);
const SOURCE_FILES = ALL_FILES.filter((path) => !/\.test\.(ts|tsx)$/.test(path));

describe('COMPRESSION-1A-0 — decoder contract fence', () => {
  test('the wrapper always disables Draco and enables meshopt', () => {
    const wrapper = readFileSync(WRAPPER, 'utf8');
    expect(wrapper).toContain('useGLTF(path, false, true)');
    expect(wrapper).toContain('useGLTF.preload(path, false, true)');
    expect(wrapper).toContain('useGLTF.clear(path)');
  });

  test('no file outside the wrapper imports useGLTF from drei', () => {
    const importPattern = /import\s*\{[^}]*\buseGLTF\b[^}]*\}\s*from\s*['"]@react-three\/drei/;
    const dynamicPattern = /import\(\s*['"]@react-three\/drei/;
    const offenders = SOURCE_FILES.filter((path) => {
      if (path === WRAPPER) return false;
      const source = readFileSync(path, 'utf8');
      return importPattern.test(source) || dynamicPattern.test(source);
    });
    expect(offenders).toEqual([]);
  });

  test('no CDN decoder host string exists in src/', () => {
    // FONTSOURCE-1 REBASE, not a weakening: `selfHostedFonts.test.ts` names
    // the font host (`fonts.` + the CDN host) in a NEGATIVE assertion — a
    // test literal, never shipped, and not a decoder. The fence therefore
    // splits by what it actually guards: shipped (non-test) source still
    // may not contain the host at all, and NO file in src/, tests included,
    // may contain the decoder path on it.
    const shippedOffenders = SOURCE_FILES.filter((path) =>
      readFileSync(path, 'utf8').includes(CDN_DECODER_HOST),
    );
    expect(shippedOffenders).toEqual([]);
    const decoderOffenders = ALL_FILES.filter((path) =>
      readFileSync(path, 'utf8').includes(CDN_DECODER_PATH),
    );
    expect(decoderOffenders).toEqual([]);
  });

  test('every model load site uses the wrapper', () => {
    // A direct `useGLTF(` call outside the wrapper is a bypass even if the
    // import fence above somehow missed how the binding arrived.
    const offenders = SOURCE_FILES.filter((path) => {
      if (path === WRAPPER) return false;
      return /\buseGLTF\s*\(/.test(readFileSync(path, 'utf8'));
    });
    expect(offenders).toEqual([]);
  });
});
