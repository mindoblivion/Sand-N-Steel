/**
 * selfHostedFonts.test.ts — FONTSOURCE-1: Cinzel + Rajdhani are self-hosted
 * (public/fonts/, OFL-1.1 via Fontsource) and index.html carries no Google
 * Fonts network dependency. Pins the exact weights the old Google stylesheet
 * served, that every @font-face file exists and is real WOFF2, and that the
 * OFL texts ship beside the fonts.
 *
 * Run with: bun test src/utils/selfHostedFonts.test.ts
 */
// @ts-ignore — bun:test is available at runtime via bun test
import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_DIR = fileURLToPath(new URL('../../', import.meta.url));
const read = (rel: string): string => readFileSync(join(REPO_DIR, rel), 'utf8');

const FAMILIES = [
  { family: 'Cinzel', slug: 'cinzel', weights: [600, 800, 900] },
  { family: 'Rajdhani', slug: 'rajdhani', weights: [500, 600, 700] },
] as const;
const SUBSETS = ['latin', 'latin-ext'] as const;

describe('FONTSOURCE-1 self-hosted fonts', () => {
  test('index.html loads the local stylesheet and no Google Fonts host', () => {
    const html = read('index.html');
    expect(html).toContain('<link rel="stylesheet" href="/fonts/fonts.css" />');
    expect(html).not.toContain('fonts.googleapis.com');
    expect(html).not.toContain('fonts.gstatic.com');
  });

  test('fonts.css declares every family/weight/subset the Google sheet served', () => {
    const css = read('public/fonts/fonts.css');
    for (const { family, slug, weights } of FAMILIES) {
      for (const weight of weights) {
        for (const subset of SUBSETS) {
          expect(css).toContain(`font-family: '${family}'`);
          expect(css).toContain(`url('/fonts/${slug}-${subset}-${weight}-normal.woff2')`);
        }
      }
    }
    expect(css.match(/@font-face/g)?.length).toBe(12);
    expect(css).not.toMatch(/https?:\/\//);
  });

  test('every declared WOFF2 exists in public/fonts and carries the wOF2 signature', () => {
    for (const { slug, weights } of FAMILIES) {
      for (const weight of weights) {
        for (const subset of SUBSETS) {
          const path = join(REPO_DIR, 'public/fonts', `${slug}-${subset}-${weight}-normal.woff2`);
          expect(existsSync(path), path).toBe(true);
          expect(readFileSync(path).subarray(0, 4).toString('ascii')).toBe('wOF2');
        }
      }
    }
  });

  test('OFL-1.1 texts ship beside the fonts and the ledger records both families', () => {
    for (const slug of ['cinzel', 'rajdhani']) {
      const ofl = read(`public/fonts/OFL-${slug}.txt`);
      expect(ofl).toContain('SIL Open Font License, Version 1.1');
    }
    const ledger = read('docs/license-ledger.md');
    expect(ledger).toContain('FONTSOURCE-1');
    expect(ledger).toContain('OFL-cinzel.txt');
    expect(ledger).toContain('OFL-rajdhani.txt');
  });
});
