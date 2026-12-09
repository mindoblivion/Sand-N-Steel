// @ts-ignore — bun:test is available at runtime via bun test
import { describe, expect, test } from 'bun:test';
import { KAYKIT_DONOR_CLIPS } from './kaykitDonor';
import { kayKitCueMs, kayKitWiredClips, resolveKayKitClip } from './kaykitCombat';

const ALL = Object.keys(KAYKIT_DONOR_CLIPS);
const resolve = (input: Parameters<typeof resolveKayKitClip>[0], names = ALL) =>
  resolveKayKitClip(input, names);

describe('KAYKIT-2 combat wiring', () => {
  test('spear thrusts and dual blades use both blades (re-cast replaced)', () => {
    expect(resolve({ action: 'attack_light', weaponType: 'spear' })).toBe('Melee_1H_Attack_Stab');
    expect(resolve({ action: 'attack_heavy', weaponType: 'spear' })).toBe('Melee_1H_Attack_Stab');
    expect(resolve({ action: 'attack_light', weaponType: 'dual_blades' })).toBe('Melee_Dualwield_Attack_Slice');
    expect(resolve({ action: 'attack_heavy', weaponType: 'dual_blades' })).toBe('Melee_Dualwield_Attack_Chop');
  });
  test('sword baseline and mace keep shipped clips (null = fallback)', () => {
    expect(resolve({ action: 'attack_light', weaponType: 'sword_shield' })).toBeNull();
    expect(resolve({ action: 'attack_heavy', weaponType: 'mace' })).toBeNull();
    expect(resolve({ action: 'idle', weaponType: 'spear' })).toBeNull();
    expect(resolve({ action: 'hit' })).toBeNull();
    expect(resolve({ action: 'death' })).toBeNull();
  });
  test('block trio, stagger, dodges', () => {
    expect(resolve({ action: 'block' })).toBe('Melee_Blocking');
    expect(resolve({ action: 'hit', isBlocking: true })).toBe('Melee_Block_Hit');
    expect(resolve({ action: 'hit', staggered: true })).toBe('Hit_B');
    expect(resolve({ action: 'dodge', isPlayer: true })).toBe('Dodge_Right');
    expect(resolve({ action: 'dodge', isPlayer: false })).toBe('Dodge_Forward');
  });
  test('cues override the action clip; cue holds match donor durations', () => {
    expect(resolve({ action: 'idle', cue: 'net_throw' })).toBe('Throw');
    expect(resolve({ action: 'hit', cue: 'resurrect' })).toBe('Skeletons_Death_Resurrect');
    expect(resolve({ action: 'attack_light', cue: 'counter' })).toBe('Melee_Block_Attack');
    expect(kayKitCueMs('net_throw')).toBe(1367);
    expect(kayKitCueMs('resurrect')).toBe(2700);
    expect(kayKitCueMs('counter')).toBe(1067);
  });
  test('donor absent -> every slot falls back to shipped clips', () => {
    for (const action of ['attack_light','attack_heavy','block','hit','dodge'] as const) {
      expect(resolve({ action, weaponType: 'spear', isBlocking: true }, ['Sword_Attack'])).toBeNull();
    }
    expect(resolve({ action: 'idle', cue: 'net_throw' }, [])).toBeNull();
  });
});

describe('KAYKIT-3 per-opponent signatures', () => {
  test('named signatures incl. Kaeso Falco', () => {
    expect(resolve({ action: 'attack_light', fighterName: 'Kaeso Falco', weaponType: 'sword_shield' })).toBe('Melee_1H_Attack_Slice_Diagonal');
    expect(resolve({ action: 'attack_heavy', fighterName: 'Kaeso Falco', weaponType: 'sword_shield' })).toBe('Melee_1H_Attack_Slice_Horizontal');
    expect(resolve({ action: 'attack_heavy', fighterName: 'Goliath the Pit Behemoth', weaponType: 'mace' })).toBe('Melee_2H_Slam');
    expect(resolve({ action: 'attack_heavy', fighterName: 'Brutus "The Anvil"' })).toBe('Melee_Unarmed_Attack_Kick');
    expect(resolve({ action: 'attack_heavy', fighterName: 'Ignis the Pyre Champion', weaponType: 'dual_blades' })).toBe('Melee_Dualwield_Attack_Stab');
    expect(resolve({ action: 'attack_heavy', fighterName: 'Valéria the Viper Queen', weaponType: 'spear' })).toBe('Melee_1H_Attack_Slice_Diagonal');
    expect(resolve({ action: 'attack_heavy', fighterName: 'Aurelius the Invincible Titan' })).toBe('Melee_1H_Attack_Slice_Horizontal');
  });
  test('signature names match the roster; all 16 donor clips are wired', () => {
    const roster = require('node:fs').readFileSync(
      require('node:path').join((import.meta as unknown as { dir: string }).dir, '../data/opponents.ts'), 'utf8');
    for (const name of ['Kaeso Falco','Goliath the Pit Behemoth','Brutus "The Anvil"',
      'Ignis the Pyre Champion','Valéria the Viper Queen','Aurelius the Invincible Titan',
      'Scaevola the Twice-Slain']) expect(roster).toContain(`name: '${name}'`);
    expect(kayKitWiredClips()).toEqual(ALL.sort());
  });
});
