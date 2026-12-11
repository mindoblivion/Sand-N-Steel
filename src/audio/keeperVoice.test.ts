// @ts-ignore — bun:test is available at runtime via bun test
import { describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KEEPERS } from '../data/keepers';
import { KEEPER_VOICE_SLUGS, keeperVoiceKindForVisit, keeperVoiceUrl, playKeeperVoice } from './keeperVoice';
import { DEFAULT_SETTINGS, saveSettings, updateSettings } from '../services/settings';

const PUBLIC_DIR = fileURLToPath(new URL('../../public/', import.meta.url));

describe('keeper voice pack', () => {
  test('every registry keeper has a voice slug and 3 clips on disk', () => {
    for (const keeper of KEEPERS) {
      const slug = KEEPER_VOICE_SLUGS[keeper.id];
      expect(slug).toBeTruthy();
      for (const kind of ['first', 'repeat', 'state'] as const) {
        expect(existsSync(join(PUBLIC_DIR, 'audio/voice', `${slug}-${kind}.ogg`))).toBe(true);
        expect(keeperVoiceUrl(keeper.id, kind)).toContain(`/audio/voice/${slug}-${kind}.ogg`);
      }
    }
  });
  test('unknown keeper has no voice url', () => {
    expect(keeperVoiceUrl('nobody', 'first')).toBeNull();
  });
  test('visit kind: first meeting greets, later visits rotate', () => {
    expect(keeperVoiceKindForVisit(false, 1)).toBe('first');
    expect(keeperVoiceKindForVisit(true, 1)).toBe('repeat');
    expect(keeperVoiceKindForVisit(true, 2)).toBe('state');
  });
});

describe('keeper voice settings, live', () => {
  test('muting or switching keeper voices off silences a clip already playing; volume follows', () => {
    // Recording fakes only — no browser storage, no real audio.
    const values: Record<string, string> = {};
    const clips: Array<{ volume: number; paused: boolean; src: string }> = [];
    class FakeAudio {
      volume = 1;
      preload = '';
      paused = false;
      onended: (() => void) | null = null;
      constructor(public src: string) { clips.push(this); }
      play() { return Promise.resolve(); }
      pause() { this.paused = true; }
      removeAttribute() { this.src = ''; }
    }
    const g = globalThis as unknown as Record<string, unknown>;
    const hadStorage = 'localStorage' in g;
    const hadAudio = 'Audio' in g;
    const oldStorage = g.localStorage;
    const oldAudio = g.Audio;
    g.localStorage = {
      getItem: (k: string) => (k in values ? values[k] : null),
      setItem: (k: string, v: string) => { values[k] = String(v); },
      removeItem: (k: string) => { delete values[k]; },
    };
    g.Audio = FakeAudio;
    try {
      saveSettings({ ...DEFAULT_SETTINGS, musicVolume: 0.5 });
      expect(playKeeperVoice(KEEPERS[0].id, 'first')).toBe(true);
      expect(clips).toHaveLength(1);
      expect(clips[0].volume).toBe(0.5);
      // The music slider moves a playing clip's level.
      updateSettings({ musicVolume: 0.25 });
      expect(clips[0].volume).toBe(0.25);
      expect(clips[0].paused).toBe(false);
      // Switching keeper voices off mid-line silences it at once…
      updateSettings({ keeperVoice: false });
      expect(clips[0].paused).toBe(true);
      // …and no new line starts while it is off.
      expect(playKeeperVoice(KEEPERS[0].id, 'first')).toBe(false);
      expect(clips).toHaveLength(1);
      // Mute does the same to a clip started after re-enabling.
      updateSettings({ keeperVoice: true });
      expect(playKeeperVoice(KEEPERS[0].id, 'repeat')).toBe(true);
      updateSettings({ muted: true });
      expect(clips[1].paused).toBe(true);
    } finally {
      saveSettings({ ...DEFAULT_SETTINGS });
      if (hadStorage) g.localStorage = oldStorage; else delete g.localStorage;
      if (hadAudio) g.Audio = oldAudio; else delete g.Audio;
    }
  });
});
