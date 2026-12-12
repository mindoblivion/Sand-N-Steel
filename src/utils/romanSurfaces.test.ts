// @ts-ignore — bun:test is available at runtime via bun test
import { describe, expect, test } from 'bun:test';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ROMAN_SURFACE_PATHS } from './romanSurfaces';
import { AUDIO_CREDIT_LINES } from '../data/credits';

const root = process.cwd();

describe('ROMAN-SURFACES + audio credits gate', () => {
  test('surface payload is pruned WebP totalling <=2MB', () => {
    let total = 0;
    for (const p of Object.values(ROMAN_SURFACE_PATHS)) {
      const bytes = readFileSync(join(root, 'public', p));
      expect(bytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(bytes.subarray(8, 12).toString('ascii')).toBe('WEBP');
      total += statSync(join(root, 'public', p)).size;
    }
    expect(total).toBeLessThanOrEqual(2_000_000);
  }, 30_000); // file-IO: explicit budget, Bun's 5 s default flakes under load (Dec 11 audit)
  test('in-game credits carry every shipped CC BY music attribution', () => {
    const joined = AUDIO_CREDIT_LINES.join('\n');
    for (const needle of ['Alexander Nakarada', 'Kevin MacLeod', 'CC BY 4.0',
      'creativecommons.org/licenses/by/4.0', 'The Great Battle', 'Battle Loop',
      'The Final Stand', 'Desert City', 'Tabuk']) {
      expect(joined).toContain(needle);
    }
  });
  test('ledger records audio CC BY and Poly Haven + ambientCG CC0 rows', () => {
    const ledger = readFileSync(join(root, 'docs/license-ledger.md'), 'utf8');
    for (const needle of ['Alexander Nakarada', 'Kevin MacLeod', 'Poly Haven', 'ambientCG', 'CC0']) {
      expect(ledger).toContain(needle);
    }
  });
});
