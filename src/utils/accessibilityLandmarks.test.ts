/**
 * accessibilityLandmarks.test.ts — A11Y-1 (Dec 9 2026): the axe-core critical
 * `aria-allowed-attr` on the character-creation tabs, plus the landmark /
 * heading-one findings on the title and creation screens.
 *
 * The creation tabs carried `aria-selected` on plain buttons, which ARIA does
 * not allow outside a tablist. They now implement the APG tabs pattern
 * (tablist/tab/tabpanel, aria-controls/labelledby, roving tabindex, arrow-key
 * navigation). Title and creation roots are `<main>` landmarks with exactly
 * one `<h1>` each; the hub already had its own, so no app-wide wrapper (that
 * would nest landmarks).
 *
 * Run with: bun test src/utils/accessibilityLandmarks.test.ts
 */
// @ts-ignore — bun:test is available at runtime via bun test
import { describe, test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(path, 'utf8');
const creation = () => read('src/components/hub/CharacterCreation.tsx');
const title = () => read('src/components/hub/TitleScreen.tsx');

describe('A11Y-1 creation tabs (axe aria-allowed-attr)', () => {
  test('tabs live in a labelled tablist and each tab is a real tab', () => {
    const source = creation();
    expect(source).toContain('role="tablist"');
    expect(source).toContain('aria-label="Gladiator creation sections"');
    for (const tab of ['identity', 'body', 'features']) {
      expect(source).toContain(`role="tab"`);
      expect(source).toContain(`id="creation-tab-${tab}"`);
      expect(source).toContain(`aria-selected={activeTab === '${tab}'}`);
    }
    expect(source.match(/role="tab"/g)).toHaveLength(3);
    expect(source.match(/aria-controls="creation-tabpanel"/g)).toHaveLength(3);
  });

  test('the panel is a tabpanel labelled by the active tab', () => {
    const source = creation();
    expect(source).toContain('role="tabpanel"');
    expect(source).toContain('id="creation-tabpanel"');
    expect(source).toContain('aria-labelledby={`creation-tab-${activeTab}`}');
  });

  test('roving tabindex and arrow-key navigation follow the APG pattern', () => {
    const source = creation();
    expect(source).toContain("tabIndex={activeTab === 'identity' ? 0 : -1}");
    expect(source).toContain("event.key === 'ArrowRight'");
    expect(source).toContain("event.key === 'ArrowLeft'");
    expect(source).toContain("event.key === 'Home'");
    expect(source).toContain("event.key === 'End'");
  });
});

describe('A11Y-1 landmarks and heading-one', () => {
  test('creation screen root is a main landmark with one visible h1', () => {
    const source = creation();
    expect(source).toContain('<main className="relative w-full h-[100dvh]');
    expect(source.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(source).toContain('Gladiator Creation');
  });

  test('title screen root is a main landmark with a visually hidden h1', () => {
    const source = title();
    expect(source).toContain('<main');
    expect(source).toContain('data-title-phase={phase.id}');
    expect(source.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(source).toContain('<h1 className="sr-only">Sand &amp; Steel: 3D Gladiator Arena RPG</h1>');
  });
});
