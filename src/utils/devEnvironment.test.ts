/**
 * Environment gate — the dev environment's own regression suite.
 *
 * Run with: `bun test src/utils/devEnvironment.test.ts`
 *
 * ── WHY THIS SUITE EXISTS ─────────────────────────────────────────────────────
 * Local Docker development, GitHub Codespaces and the Android release workflow use the
 * same Vite configuration, package scripts and CI gate. The local compose file is
 * deliberately platform-neutral; no hosted-editor metadata is required.
 *
 * Those files had no test. A stray `npm install` (a `package-lock.json` beside
 * `bun.lock`), a compose edit that serves a built bundle instead of the dev server,
 * or a host/port drift all break "edits appear in the preview" while every gameplay
 * suite still passes — the environment dies silently, which is exactly what happened
 * before this phase (a committed terminal dump, an untracked npm lockfile, and no CI
 * gate on any of it).
 *
 * §A  the compose wiring: port 3000, the dev command, the source mount, health, restart
 * §B  the Vite bind address agrees with the local development port
 * §C  the commands the guard and the CI gate depend on still exist
 * §D  the startup assets the boot shell needs are present in `public/`
 * §E  the repository root carries no stray lockfile, core dump or terminal dump
 * §F  the CI gate runs every suite this phase relies on
 */
// @ts-ignore — bun:test is available at runtime via bun test
import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STARTUP_ASSETS, assetRepoPath } from './startupAssets';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

function read(relPath: string): string {
  return readFileSync(resolve(ROOT, relPath), 'utf8');
}

const compose = read('docker-compose.dev.yml');
const vite = read('vite.config.ts');
const pkg = JSON.parse(read('package.json')) as {
  scripts: Record<string, string>;
  dependencies: Record<string, string>;
};
const gitignore = read('.gitignore');
const workflow = read('.github/workflows/environment.yml');

describe('§A — the compose wiring keeps the preview on live source', () => {
  test('the web entry point is host port 3000', () => {
    expect(compose).toMatch(/-\s*"?3000:3000"?/);
    expect(compose).toMatch(/^services:\s*$/m);
    expect(compose).toMatch(/^\s{2}web:\s*$/m);
  });

  test('the app runs FROM THE CLONED SOURCE on a runtime image, never a bundled build', () => {
    // A plain runtime base, bind-mounted source, and the Vite DEV server.
    expect(compose).toMatch(/image:\s*oven\/bun/);
    expect(compose).toContain('.:/app');
    expect(compose).toContain('web_node_modules:/app/node_modules');
    expect(compose).toContain('exec bun run dev');
    // Serving a prebuilt bundle would make every edit invisible — refuse it.
    expect(compose).not.toMatch(/vite preview|bun run preview|serve\s+dist/);
    expect(compose).not.toMatch(/image:\s*(ghcr\.io|registry\.)/);
  });

  test('dependencies install from the committed lockfile before the server starts', () => {
    expect(compose).toContain('bun install --frozen-lockfile');
    expect(pkg.scripts.dev).toBe('vite');
  });

  test('the service is probed over HTTP on 3000 and restarts on failure', () => {
    expect(compose).toContain('healthcheck:');
    expect(compose).toContain('127.0.0.1:3000/');
    expect(compose).toMatch(/restart:\s*on-failure/);
  });
});

describe('§B — the local development configuration and Vite bind agree', () => {
  test('Vite binds 0.0.0.0:3000 so the local/container host can reach it', () => {
    expect(vite).toMatch(/port:\s*3000/);
    expect(vite).toMatch(/host:\s*'0\.0\.0\.0'/);
  });
});

describe('§C — the commands the environment depends on exist', () => {
  test('the scripts the compose command, the guard and CI call are present and honest', () => {
    expect(pkg.scripts.build).toContain('vite build');
    expect(pkg.scripts.build).toContain('check:startup-assets');
    expect(pkg.scripts.lint).toBe('tsc --noEmit');
    // Dec 11 2026 tests/CI audit: the suite and the Biome ratchet get named
    // entry points instead of tribal knowledge. test:fast excludes only the
    // heavy soak/rig files; CI still runs the full `bun test`.
    expect(pkg.scripts.test).toBe('bun test');
    expect(pkg.scripts['test:fast']).toContain('bandRepinMeasurement');
    expect(pkg.scripts['lint:biome']).toBe('npx --yes @biomejs/biome@2.6.10 lint src');
  });

  test('one package manager pins the tree: bun owns bun.lock', () => {
    expect(existsSync(resolve(ROOT, 'bun.lock'))).toBe(true);
  });
});

describe('§D — the startup assets the boot shell needs are shipped', () => {
  test('every registered startup asset exists in public/', () => {
    const missing = STARTUP_ASSETS.filter((url) => !existsSync(resolve(ROOT, assetRepoPath(url))));
    expect(missing).toEqual([]);
  });

  test('the build check still reads that one registry, not a second list', () => {
    const check = read('scripts/startupAssetCheck.ts');
    expect(check).toContain("from '../src/utils/startupAssets'");
    expect(check).toContain('STARTUP_ASSETS');
  });
});

describe('§E — the repository root stays clean of environment artifacts', () => {
  test('no stray lockfile beside bun.lock (npm/yarn/pnpm installs are refused)', () => {
    for (const stray of ['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml']) {
      expect({ file: stray, present: existsSync(resolve(ROOT, stray)) }).toEqual({ file: stray, present: false });
    }
  });

  test('no terminal dump or core dump at the root', () => {
    for (const stray of ['codespace-diagnostics.txt', 'core', 'diagnostics.txt']) {
      expect({ file: stray, present: existsSync(resolve(ROOT, stray)) }).toEqual({ file: stray, present: false });
    }
  });

  test('.gitignore keeps build output, dependencies and the known artifacts out of git', () => {
    const ignored = gitignore.split('\n').map((line) => line.trim());
    for (const rule of [
      'dist/',
      'node_modules/',
      '*.backup.glb',
      'core',
      'package-lock.json',
      'yarn.lock',
      'pnpm-lock.yaml',
      'codespace-diagnostics.txt',
    ]) {
      expect({ rule, ignored: ignored.includes(rule) }).toEqual({ rule, ignored: true });
    }
  });
});

describe('§F — the CI gate runs the environment and gameplay suites', () => {
  test('the gate runs on pull requests and on main, on the pinned runner', () => {
    expect(workflow).toMatch(/^on:\s*$/m);
    expect(workflow).toContain('pull_request:');
    expect(workflow).toMatch(/push:[\s\S]*?branches:\s*\[main\]/);
    expect(workflow).toContain('runs-on: ubuntu-24.04');
  });

  test('the gate installs from the lockfile and runs every suite this phase relies on', () => {
    for (const command of [
      'bun install --frozen-lockfile',
      'bun run lint',
      'bun test',
      'bun run scripts/collisionTests.ts',
      'bun run scripts/combatTests.ts',
      'bun run build',
      // Biome ratchet: only the promoted-to-error rules gate (docs/biome-lint.md).
      'npx --yes @biomejs/biome@2.6.10 lint src --only=correctness/useHookAtTopLevel --only=correctness/useExhaustiveDependencies --only=a11y/useAriaPropsSupportedByRole',
    ]) {
      expect({ command, gated: workflow.includes(command) }).toEqual({ command, gated: true });
    }
  });

  test('the gate is reproducible and bounded: pinned Bun, job timeout', () => {
    // `bun-version: latest` let a Bun release break main with no repo change.
    expect(workflow).toContain('bun-version: 1.4.4');
    expect(workflow).not.toContain('bun-version: latest');
    expect(workflow).toMatch(/timeout-minutes:\s*25/);
  });
});
