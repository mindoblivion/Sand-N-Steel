/**
 * MO-360 (Dec 11 2026) — the mobile-optimization pass, pinned.
 *
 * Run with: bun test src/utils/mobileOpt360.test.ts
 *
 * What it pins, all measured against a 360×740 phone viewport:
 *   §A static canvases (interiors + previews) take the player's quality tier:
 *      Swift caps DPR at 1.25 with no shadow pass, Balanced is the old 1.5,
 *      Cinematic may use 2 — no scene hard-codes `dpr={[1, 1.5]}` any more;
 *   §B the px micro-labels (text-[8px]…text-[13px]) scale with the player's
 *      textScale setting via --tsf, standard rendering unchanged;
 *   §C form text floors at 16px on coarse pointers (no focus auto-zoom),
 *      text auto-inflation is off, overscroll/tap-flash are off, and the
 *      short-screen responsive button keeps a 44px touch floor;
 *   §D viewport resizes for the keyboard, title/hub use 100dvh (not 100vh),
 *      title chrome respects safe-area insets, and the three sub-44px
 *      buttons found by the audit carry min-h-[44px].
 */

// @ts-ignore — bun:test is available at runtime via bun test
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { CITY_TIERS, staticCanvasDpr } from '../hooks/useAdaptiveDpr';

const read = (path: string) => readFileSync(path, 'utf8');

const STATIC_CANVASES = [
  'src/components/3d/BathhouseInterior.tsx',
  'src/components/3d/TavernInterior.tsx',
  'src/components/3d/ForgeInterior.tsx',
  'src/components/3d/BountyHallInterior.tsx',
  'src/components/3d/GladiatorAcademyInterior.tsx',
  'src/components/3d/ColosseumInterior.tsx',
  'src/components/3d/GladiatorPreview.tsx',
  'src/components/3d/ChariotPreview.tsx',
  'src/components/3d/city/CityBlueprintScene.tsx',
];

describe('MO-360 §A static canvas quality tiers', () => {
  test('staticCanvasDpr is the tier ceiling: swift 1.25, balanced 1.5, cinematic 2', () => {
    expect(staticCanvasDpr('swift')).toEqual([1, 1.25]);
    expect(staticCanvasDpr('balanced')).toEqual([1, 1.5]);
    expect(staticCanvasDpr('cinematic')).toEqual([1, 2]);
    for (const preset of ['swift', 'balanced', 'cinematic'] as const) {
      expect(staticCanvasDpr(preset)[1]).toBe(CITY_TIERS[preset].dpr.max);
    }
  });

  test('swift static scenes skip the shadow pass; the others keep it', () => {
    expect(CITY_TIERS.swift.shadowCasting).toBe(false);
    expect(CITY_TIERS.balanced.shadowCasting).toBe(true);
    expect(CITY_TIERS.cinematic.shadowCasting).toBe(true);
  });

  test('every interior/preview canvas is wired to the tier, none hard-codes 1.5', () => {
    for (const path of STATIC_CANVASES) {
      const s = read(path);
      expect(s).toContain('useStaticCanvasQuality');
      expect(s).toContain('dpr={canvasQuality.dpr}');
      expect(s).not.toContain('dpr={[1, 1.5]}');
    }
    // ChariotPreview never cast shadows; the other eight take the tier's switch.
    for (const path of STATIC_CANVASES.filter((p) => !p.includes('ChariotPreview'))) {
      expect(read(path)).toContain('shadows={canvasQuality.shadowCasting}');
    }
  });
});

describe('MO-360 §B px micro-labels follow textScale', () => {
  const css = read('src/index.css');
  test('--tsf mirrors the applyTextScale factors', () => {
    expect(css).toContain(':root { --tsf: 1; }');
    expect(css).toContain(':root[data-text-scale="large"] { --tsf: 1.125; }');
    expect(css).toContain(':root[data-text-scale="xl"] { --tsf: 1.25; }');
  });
  test('each arbitrary px size multiplies by --tsf', () => {
    for (const px of [8, 9, 10, 11, 13]) {
      expect(css).toContain(
        `.text-\\[${px}px\\] { font-size: calc(${px}px * var(--tsf)); }`,
      );
    }
  });
});

describe('MO-360 §C input zoom, inflation, overscroll, touch floor', () => {
  const css = read('src/index.css');
  test('coarse-pointer form text floors at 16px', () => {
    expect(css).toContain('@media (pointer: coarse)');
    expect(css).toContain('font-size: max(16px, 1rem);');
  });
  test('text auto-inflation, pull-to-refresh and tap flash are off', () => {
    expect(css).toContain('-webkit-text-size-adjust: 100%;');
    expect(css).toContain('text-size-adjust: 100%;');
    expect(css).toContain('overscroll-behavior: none;');
    expect(css).toContain('-webkit-tap-highlight-color: transparent;');
  });
  test('short-screen responsive buttons keep 44px (2.75rem), never 36px', () => {
    expect(css).toContain('min-height: 2.75rem;');
    expect(css).not.toContain('min-height: 2.25rem;');
  });
});

describe('MO-360 §D viewport, dvh, safe-area, small buttons', () => {
  test('viewport resizes content for the on-screen keyboard', () => {
    expect(read('index.html')).toContain('interactive-widget=resizes-content');
    expect(read('index.html')).toContain('viewport-fit=cover');
  });
  test('title and ludus hub size to the dynamic viewport, not 100vh', () => {
    for (const path of [
      'src/components/hub/TitleScreen.tsx',
      'src/components/hub/GladiatorSchoolHub.tsx',
    ]) {
      const s = read(path);
      expect(s).toContain('min-h-[100dvh]');
      expect(s).not.toContain('min-h-screen');
    }
  });
  test('title chrome clears the safe-area insets', () => {
    const s = read('src/components/hub/TitleScreen.tsx');
    expect(s).toContain('top-[max(0.75rem,env(safe-area-inset-top))]');
    expect(s).toContain('bottom-[max(0.25rem,env(safe-area-inset-bottom))]');
    expect(s).toContain('bottom-[max(0.5rem,env(safe-area-inset-bottom))]');
  });
  test('the audited sub-44px buttons carry the 44px floor', () => {
    // The house floor is 48dp (uiControls B-10); MO-360 meets it, not just 44.
    expect(read('src/components/hub/BannerRow.tsx')).toContain('min-h-[48px]');
    expect(read('src/components/hub/DeviceChoosingPanel.tsx')).toContain('min-h-[48px]');
    expect(read('src/components/hub/TitleScreen.tsx')).toContain(
      'min-h-[48px] min-w-[48px]',
    );
  });
  test('Android activity resizes for the keyboard', () => {
    expect(read('android/app/src/main/AndroidManifest.xml')).toContain(
      'android:windowSoftInputMode="adjustResize"',
    );
  });
});
