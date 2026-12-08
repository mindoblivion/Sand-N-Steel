// @ts-ignore — bun:test is available in the project test environment.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const app = readFileSync('src/App.tsx', 'utf8');
const main = readFileSync('src/main.tsx', 'utf8');
const bootstrap = readFileSync('src/TitleBootstrap.tsx', 'utf8');
const city = readFileSync('src/components/3d/city/CityHubScene.tsx', 'utf8');
const duel = readFileSync('src/components/duel/DuelScene.tsx', 'utf8');
const vite = readFileSync('vite.config.ts', 'utf8');

describe('phase 3 city, duel, and renderer boundaries', () => {
  test('city and duel are independent runtime entry chunks', () => {
    expect(app).toContain("const CityHubScene = React.lazy(() => import('./components/3d/city/CityHubScene')");
    expect(app).toContain("const DuelScene = React.lazy(() => import('./components/duel/DuelScene')");
    expect(app).not.toContain("import { CityHubScene } from './components/3d/city/CityHubScene'");
    expect(app).not.toContain("import { DuelScene } from './components/duel/DuelScene'");
  });

  test('the title shell has no renderer dependency', () => {
    expect(main).not.toMatch(/from ['\"](?:three|@react-three\/)/);
    expect(bootstrap).not.toMatch(/from ['\"](?:three|@react-three\/)/);
    expect(bootstrap).not.toContain("import('./components/3d/city/CityHubScene')");
    expect(bootstrap).not.toContain("import('./components/duel/DuelScene')");
  });

  test('renderer dependencies stay behind scene entry points', () => {
    expect(city).toContain("from '@react-three/fiber'");
    expect(city).toContain("from '@react-three/drei'");
    expect(duel).toContain("from '@react-three/fiber'");
    expect(duel).toContain("from '@react-three/drei'");
    expect(app).toContain("<React.Suspense fallback={<WaitSurface destination=\"city_hub\" />}");
    expect(app).toContain("<React.Suspense fallback={<WaitSurface destination=\"arena\" />}");
  });

  test('the build reports shared renderer chunks below the Rollup warning threshold', () => {
    expect(vite).toContain('item.code.length < 450 * 1024');
    expect(vite).not.toContain('manualChunks: rendererVendorChunk');
  });
});
