import React, { useEffect } from 'react';
import type { Keeper } from '../../data/keepers';
import { keeperVoiceKindForLine, playKeeperVoice, stopKeeperVoice } from '../../audio/keeperVoice';

/**
 * The plate that currently owns the voice, if any. Two plates can be on
 * screen at once (the Bounty Hall heads both its boards with one); without
 * an owner, the second plate's clip killed the first's the moment it
 * mounted, and either plate unmounting stopped the other's clip. The first
 * plate to mount speaks; later plates stay silent until it closes.
 */
let voiceOwner: symbol | null = null;

interface KeeperPlateProps {
  keeper: Keeper;
  /** The one line the keeper is saying right now (first-visit or repeat). */
  line: string;
}

/**
 * K1 — the keeper's name-plate, at the head of a storefront.
 *
 * A HEADER ONLY: it draws who is behind the counter and what they say, and adds
 * no control of any kind — no button, no toggle, nothing to mis-tap on a phone.
 * The plate is a placeholder in this slice (initials in the plate's own seal, no
 * image asset); the name and title are the real ones from `data/keepers.ts`.
 */

/** The initials the plate's seal carries: the first letters of the first two words. */
function initialsOf(name: string): string {
  return name
    .replace(/["',.]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('');
}

export const KeeperPlate: React.FC<KeeperPlateProps> = ({ keeper, line }) => {
  // Piper voice: speak on plate open, stop on close, with the clip that
  // matches the line on the plate (see keeperVoiceKindForLine — the night
  // clerk is silent). Only the owning plate speaks or stops the clip.
  // Mute/volume/disable are respected inside playKeeperVoice.
  // biome-ignore lint/correctness/useExhaustiveDependencies: speak once per plate open; keeper/line are read at open only, depending on line would re-speak on a mid-visit line change.
  useEffect(() => {
    const kind = keeperVoiceKindForLine(keeper, line);
    if (!kind || voiceOwner !== null) return;
    const owner = Symbol(keeper.id);
    voiceOwner = owner;
    playKeeperVoice(keeper.id, kind);
    return () => {
      if (voiceOwner === owner) {
        voiceOwner = null;
        stopKeeperVoice();
      }
    };
    // Speak once per plate open; a line change mid-visit (gold spent below
    // the floor, say) does not re-speak over the player.
  }, [keeper.id]);

  return (
  <div
    data-keeper={keeper.id}
    className="bg-neutral-900/80 border border-amber-700/40 rounded-3xl p-4 sm:p-5 shadow-lg flex items-start gap-4"
  >
    <div
      aria-hidden="true"
      className="w-12 h-12 shrink-0 rounded-2xl bg-gradient-to-br from-amber-600 to-yellow-600 border border-amber-300 flex items-center justify-center font-serif font-black text-neutral-950 text-base shadow-md"
    >
      {initialsOf(keeper.name)}
    </div>
    <div className="min-w-0">
      <p className="font-serif font-black text-base sm:text-lg text-amber-100 leading-tight">
        {keeper.name}
      </p>
      <p className="text-[11px] font-mono uppercase tracking-wider text-amber-400/80">
        {keeper.title}
      </p>
      <p data-keeper-line className="text-sm text-neutral-300 font-serif mt-2">
        {line}
      </p>
    </div>
  </div>
  );
};
