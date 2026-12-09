/**
 * rarityMarks.ts — rarity is never colour-only (accessibility, Dec 9 2026).
 *
 * Every rarity carries a distinct shape mark beside its text label, so the
 * tier survives colour-vision deficiency, greyscale, and a washed-out
 * screen. Fate cards are the shipped consumer; item rarity shares the map.
 */

export type AnyRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

/** One distinct shape per tier (shape, not just count or colour). */
export const RARITY_MARKS: Record<AnyRarity, string> = {
  common: '○',
  uncommon: '●',
  rare: '◆',
  epic: '★',
  legendary: '♛',
};

/** Border style per tier — a second non-colour channel on cards. */
export const RARITY_BORDER_STYLES: Record<AnyRarity, 'solid' | 'dashed' | 'double'> = {
  common: 'solid',
  uncommon: 'dashed',
  rare: 'solid',
  epic: 'double',
  legendary: 'double',
};

export function rarityMark(rarity: AnyRarity): string {
  return RARITY_MARKS[rarity] ?? RARITY_MARKS.common;
}

/** "★ epic" — mark + label, the form surfaces render. */
export function rarityLabel(rarity: AnyRarity): string {
  return `${rarityMark(rarity)} ${rarity}`;
}
