// @ts-ignore — bun:test is available in the project test environment.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(path, 'utf8');
const main = read('src/main.tsx');
const bootstrap = read('src/TitleBootstrap.tsx');
const app = read('src/App.tsx');
const title = read('src/components/hub/TitleScreen.tsx');

describe('phase 1/2 title bootstrap split', () => {
  test('normal entry has no static App import and preserves dev/public routing', () => {
    expect(main).not.toMatch(/import\s+App\s+from\s+['"]\.\/App['"]/);
    expect(main).toContain("import('./TitleBootstrap')");
    expect(main).toContain("import('./components/legal/LegalPages')");
    expect(main).toContain("import('./components/dev/CharacterTestHarness')");
    expect(main).toContain("import('./components/dev/RaceHarness')");
    expect(main).toContain("import('./components/3d/city/CityBlueprintScene')");
  });

  test('title mount does not preload; Continue/Play is the sole title-stage action', () => {
    expect(app).not.toContain('preloadTitleStage();');
    expect(title).not.toContain('preloadTapStage');
    expect(bootstrap).toContain("if (!action || action === 'new-character') preloadTitleStage();");
    expect(bootstrap).toContain("onContinueAdventure={() => launchRuntime('city_3d')}");
    // SAVE-SAFETY — Play/new-character hands off to App's overwrite gate, never
    // straight into creation: an unreadable stored save reads as no profile on
    // the title, and only the gate confirms before it is replaced.
    expect(bootstrap).toContain("onNewCharacter={() => action('new-character')}");
    expect(bootstrap).not.toContain("launchRuntime('create_character')");
    expect(app).toContain("else if (initialTitleAction === 'new-character') handleNewCharacter();");
  });

  test('handoff starts returning players in city and new players at the creation gate', () => {
    expect(bootstrap).toContain("launchRuntime('city_3d')");
    expect(bootstrap).toContain("action('new-character')");
    expect(app).toContain('initialProfile?: PlayerProfile | null');
    expect(app).toContain("currentScreen?: GameScreen");
    expect(app).toContain("useState<GameScreen>(initialScreen)");
    expect(app).toContain('useState<PlayerProfile | null>(initialProfile)');
    expect(app).toContain("if (initialProfile !== null || initialScreen !== 'title') return;");
  });

  test('account/settings actions still hand off to runtime actions', () => {
    expect(bootstrap).toContain("action('settings')");
    expect(bootstrap).toContain("action('google')");
    expect(bootstrap).toContain('initialTitleAction: action');
    expect(app).toContain("if (initialTitleAction === 'settings') handleOpenSettings();");
    expect(app).toContain("else if (initialTitleAction === 'google') void handleGoogleSignIn();");
  });
});
