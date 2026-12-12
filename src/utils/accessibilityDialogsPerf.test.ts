/**
 * accessibilityDialogsPerf.test.ts — A11Y/PERF audit slice (Dec 11 2026).
 *
 * Pins: (1) every full-screen modal surface carries dialog semantics
 * (role + aria-modal + accessible name) — Help/PreFight/PreRace/
 * DuelResult/GoogleDrive previously had none, Settings/Delete/Overwrite/
 * Tavern had a name but no aria-modal; (2) the email auth form's inputs
 * have real <label>s (placeholder-only fails axe `label`), its mode toggle
 * reports aria-pressed, its error is role="alert", and it no longer adds a
 * second <h1> over the title screen's; (3) a global :focus-visible
 * indicator exists; (4) the two auto-rotating preview canvases cap DPR at
 * 1.5 like the interiors (they were uncapped device DPR).
 *
 * Run with: bun test src/utils/accessibilityDialogsPerf.test.ts
 */
// @ts-ignore — bun:test is available at runtime via bun test
import { describe, test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(path, 'utf8');

describe('modal surfaces carry dialog semantics', () => {
  const cases: Array<[string, string]> = [
    ['src/components/hub/HelpModal.tsx', 'aria-label="Combat Notes"'],
    ['src/components/hub/PreFightModal.tsx', 'aria-label={`Arena challenge: ${opponent.name}`}'],
    ['src/components/hub/PreRacePanel.tsx', 'aria-label={`Circus race entry: ${team.name}`}'],
    ['src/components/hub/GoogleDriveSyncModal.tsx', 'aria-label="Google Drive Cloud Saves"'],
    ['src/components/hub/SettingsModal.tsx', 'aria-label="Settings"'],
    ['src/components/hub/DeleteAccountModal.tsx', 'aria-label="Delete account"'],
    ['src/components/hub/NewCharacterOverwriteModal.tsx', 'aria-label="Start over"'],
    ['src/components/3d/TavernInterior.tsx', 'aria-label="Roman tavern interior"'],
  ];
  for (const [path, label] of cases) {
    test(`${path} is a named modal dialog`, () => {
      const source = read(path);
      expect(source).toContain('role="dialog"');
      expect(source).toContain('aria-modal="true"');
      expect(source).toContain(label);
    });
  }

  test('duel result names its outcome', () => {
    const source = read('src/components/hub/DuelResultModal.tsx');
    expect(source).toContain('role="dialog"');
    expect(source).toContain('aria-modal="true"');
    expect(source).toContain("aria-label={didWin ? 'Victory'");
  });

  test('nested Drive confirms are alertdialogs', () => {
    const source = read('src/components/hub/GoogleDriveSyncModal.tsx');
    expect(source.match(/role="alertdialog"/g)).toHaveLength(3);
  });
});

describe('email auth form labelling (axe label)', () => {
  const source = () => read('src/components/hub/EmailAuthScreen.tsx');

  test('every input has an associated label and id', () => {
    const s = source();
    for (const id of ['email-auth-email', 'email-auth-password', 'email-auth-confirm-password']) {
      expect(s).toContain(`htmlFor="${id}"`);
      expect(s).toContain(`id="${id}"`);
    }
    expect(s).not.toContain('placeholder-neutral-500');
  });

  test('mode toggle reports pressed state; error is an alert; no second h1', () => {
    const s = source();
    expect(s).toContain("aria-pressed={mode === 'signin'}");
    expect(s).toContain("aria-pressed={mode === 'register'}");
    expect(s).toContain('<p role="alert"');
    expect(s.match(/<h1[\s>]/g)).toBeNull();
    expect(s).toContain('role="dialog"');
    expect(s).toContain('aria-modal="true"');
  });
});

describe('focus indicator and preview DPR caps', () => {
  test('index.css defines a :focus-visible outline', () => {
    const css = read('src/index.css');
    expect(css).toContain('button:focus-visible');
    expect(css).toContain('outline: 2px solid #fbbf24');
  });

  test('preview canvases take the preset DPR cap like the interiors (MO-360)', () => {
    for (const path of [
      'src/components/3d/GladiatorPreview.tsx',
      'src/components/3d/ChariotPreview.tsx',
    ]) {
      const s = read(path);
      expect(s).toContain('useStaticCanvasQuality');
      expect(s).toContain('dpr={canvasQuality.dpr}');
      expect(s).not.toContain('dpr={[1, 1.5]}');
    }
  });
});
