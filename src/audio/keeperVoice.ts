/**
 * Keeper voice lines — Piper TTS pack wired Dec 9, 2026 (Walter approved).
 *
 * 20 keepers × 3 lines (first / repeat / state) as OGG under
 * `public/audio/voice/`, generated offline with pinned Piper v1.2.0 (MIT)
 * from public-domain voices (en_US-john-medium, en_US-ljspeech-medium).
 * See docs/license-ledger.md. EN audio only.
 *
 * Lazy by design: nothing is fetched until a keeper plate mounts, one clip
 * plays at a time, and playback stops when the plate unmounts. Respects the
 * persisted settings record: `muted` (All sound) silences voice, the music
 * slider sets its level, and `keeperVoice: false` disables it entirely
 * (Settings → Sound → Keeper voices).
 */

import { assetUrl } from '../utils/assetUrl';
import type { Keeper } from '../data/keepers';
import { getSettings, subscribeSettings } from '../services/settings';

export type KeeperVoiceKind = 'first' | 'repeat' | 'state';

/** Registry keeper id → voice-pack slug (file stem in public/audio/voice). */
export const KEEPER_VOICE_SLUGS: Record<string, string> = {
  sextus_ferratus: 'ferratus',
  salvia_coriaria: 'coriaria',
  pasion_of_alexandria: 'pasion',
  gaius_norbanus_sura: 'sura',
  antiochis_of_pergamon: 'antiochis',
  barates_of_palmyra: 'barates',
  hanno_of_carthage: 'hanno',
  decimus_rotarius: 'rotarius',
  aulus_galerius_rufus: 'rufus',
  aelia_prisca: 'prisca',
  dionysios_of_athens: 'dionysios',
  scribonia: 'scribonia',
  cornelius_felix: 'felix',
  postumia: 'postumia',
  quintus_caecilius_niger: 'niger',
  gnaeus_octavius_mappa: 'mappa',
  straton_of_corinth: 'straton',
  gaius_pontius: 'pontius',
  belibni_of_babylon: 'belibni',
  titus_aufidius: 'aufidius',
};

export function keeperVoiceUrl(keeperId: string, kind: KeeperVoiceKind): string | null {
  const slug = KEEPER_VOICE_SLUGS[keeperId];
  if (!slug) return null;
  return assetUrl(`/audio/voice/${slug}-${kind}.ogg`);
}

/** Which clip a visit speaks: first meeting greets, later visits rotate. */
export function keeperVoiceKindForVisit(metBefore: boolean, visitCount: number): KeeperVoiceKind {
  if (!metBefore) return 'first';
  return visitCount % 2 === 0 ? 'state' : 'repeat';
}

/**
 * Which clip matches the line actually on the plate, or `null` for silence.
 *
 * The plate used to infer "met before" from `line !== firstVisitLine`, so a
 * FIRST visit that opened on a state line (broke/injured) or the night
 * clerk's line spoke a repeat/state clip, and later visits rotated to the
 * state clip even when the printed line was an ordinary repeat/origo line.
 * Category-matching the displayed line fixes both: state text speaks the
 * state clip, the greeting speaks the first clip, any other keeper line
 * speaks the repeat clip, and the night clerk — who is not the keeper and
 * has no clip in the pack — stays silent rather than borrowing the keeper's
 * voice.
 */
export function keeperVoiceKindForLine(
  keeper: Pick<Keeper, 'firstVisitLine' | 'nightLine'> & { stateLines?: Keeper['stateLines'] },
  line: string,
): KeeperVoiceKind | null {
  if (!line) return null;
  if (keeper.nightLine && line === keeper.nightLine) return null;
  if (keeper.stateLines && Object.values(keeper.stateLines).includes(line)) return 'state';
  if (line === keeper.firstVisitLine) return 'first';
  return 'repeat';
}

let current: HTMLAudioElement | null = null;
let watchingSettings = false;

/**
 * A clip already playing obeys the toggles too: muting or switching keeper
 * voices off mid-line silences it at once, and the music slider moves its
 * level live. Subscribed once, on first play — never at import time.
 */
function watchSettings(): void {
  if (watchingSettings) return;
  watchingSettings = true;
  subscribeSettings(() => {
    if (!current) return;
    const settings = getSettings();
    if (settings.muted || settings.keeperVoice === false) stopKeeperVoice();
    else current.volume = Math.max(0, Math.min(1, settings.musicVolume));
  });
}

export function stopKeeperVoice(): void {
  if (current) {
    current.pause();
    current.removeAttribute('src');
    current = null;
  }
}

/**
 * Play one keeper line. Returns false (silently) when voice is disabled,
 * muted, the keeper has no pack entry, or the browser refuses playback.
 */
export function playKeeperVoice(keeperId: string, kind: KeeperVoiceKind): boolean {
  const url = keeperVoiceUrl(keeperId, kind);
  if (!url || typeof Audio === 'undefined') return false;
  const settings = getSettings();
  if (settings.muted || settings.keeperVoice === false) return false;
  watchSettings();
  stopKeeperVoice();
  const audio = new Audio(url);
  audio.preload = 'auto';
  audio.volume = Math.max(0, Math.min(1, settings.musicVolume));
  current = audio;
  audio.onended = () => {
    if (current === audio) current = null;
  };
  audio.play().catch(() => {
    if (current === audio) current = null;
  });
  return true;
}
