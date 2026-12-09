// @ts-ignore — bun:test is available at runtime via bun test
import { describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KEEPERS } from '../data/keepers';
import { KEEPER_VOICE_SLUGS, keeperVoiceKindForVisit, keeperVoiceUrl } from './keeperVoice';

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
