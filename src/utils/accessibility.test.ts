/**
 * accessibility.test.ts — item 8 (Dec 9 2026): text-size setting, rarity
 * shape/label redundancy, and WCAG contrast floors for the shipped
 * rarity palette. Run with: bun test src/utils/accessibility.test.ts
 */

// @ts-ignore — bun:test is available at runtime via bun test
import { describe, test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';

import {
  DEFAULT_SETTINGS,
  TEXT_SCALE_FACTORS,
  applyTextScale,
  getTextScaleFactor,
  resolveSettings,
} from '../services/settings';
import { RARITY_BORDER_STYLES, RARITY_MARKS, rarityLabel } from './rarityMarks';

describe('text size setting', () => {
  test('defaults to standard (shipped layout unchanged)', () => {
    expect(DEFAULT_SETTINGS.textScale).toBe('standard');
    expect(resolveSettings({}).textScale).toBe('standard');
    expect(getTextScaleFactor(DEFAULT_SETTINGS)).toBe(1);
  });
  test('large and xl resolve and scale up', () => {
    expect(resolveSettings({ textScale: 'large' }).textScale).toBe('large');
    expect(resolveSettings({ textScale: 'xl' }).textScale).toBe('xl');
    expect(TEXT_SCALE_FACTORS.large).toBeGreaterThan(1);
    expect(TEXT_SCALE_FACTORS.xl).toBeGreaterThan(TEXT_SCALE_FACTORS.large);
  });
  test('damaged values fall back to standard', () => {
    expect(resolveSettings({ textScale: 'huge' }).textScale).toBe('standard');
    expect(resolveSettings({ textScale: 42 }).textScale).toBe('standard');
    expect(resolveSettings(null).textScale).toBe('standard');
  });
  test('applyTextScale writes root size + attribute; standard clears it', () => {
    const root = {
      style: { fontSize: 'unset' },
      attrs: {} as Record<string, string>,
      setAttribute(n: string, v: string) { this.attrs[n] = v; },
    };
    applyTextScale({ ...DEFAULT_SETTINGS, textScale: 'xl' }, root);
    expect(root.style.fontSize).toBe('20px');
    expect(root.attrs['data-text-scale']).toBe('xl');
    applyTextScale(DEFAULT_SETTINGS, root);
    expect(root.style.fontSize).toBe('');
    expect(root.attrs['data-text-scale']).toBe('standard');
  });
  test('settings modal exposes the Text Size row in Accessibility', () => {
    const modal = readFileSync(
      new URL('../components/hub/SettingsModal.tsx', import.meta.url), 'utf8');
    expect(modal).toContain('label="Text Size"');
    expect(modal).toContain('textScale');
  });
});

describe('rarity is never colour-only', () => {
  test('every tier has a distinct shape mark', () => {
    const marks = Object.values(RARITY_MARKS);
    expect(new Set(marks).size).toBe(marks.length);
    expect(marks.length).toBe(5);
  });
  test('label carries mark + name', () => {
    expect(rarityLabel('epic')).toBe('★ epic');
    expect(rarityLabel('common')).toBe('○ common');
  });
  test('border styles differ across the ladder', () => {
    expect(new Set(Object.values(RARITY_BORDER_STYLES)).size).toBeGreaterThan(1);
  });
  test('Fate draft renders mark+label and border style', () => {
    const fate = readFileSync(
      new URL('../components/hub/FateDraftModal.tsx', import.meta.url), 'utf8');
    expect(fate).toContain('rarityLabel(card.rarity)');
    expect(fate).toContain('RARITY_BORDER_STYLES[card.rarity]');
  });
});

describe('WCAG contrast floors (fate rarity text on neutral-900)', () => {
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const lum = (hex: string) =>
    [0.2126, 0.7152, 0.0722].reduce(
      (acc, w, i) => acc + w * lin(parseInt(hex.slice(i * 2, i * 2 + 2), 16) / 255), 0);
  const ratio = (a: string, b: string) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  // Tailwind 300-step text colours used by RARITY_STYLES, on neutral-900.
  const palette: Record<string, string> = {
    common: 'd4d4d4', uncommon: '6ee7b7', rare: '7dd3fc',
    epic: 'c4b5fd', legendary: 'fcd34d',
  };
  for (const [tier, hex] of Object.entries(palette)) {
    test(`${tier} text passes AA 4.5:1`, () => {
      expect(ratio(hex, '171717')).toBeGreaterThanOrEqual(4.5);
    });
  }
});
