import { canDebitGold } from '../../utils/goldTransactions';
import React, { useEffect, useMemo, useState } from 'react';
import { ChariotSlot, PlayerProfile } from '../../types/game';
import { Coins, Check, Lock, Eye, Wrench, RotateCcw, Info, ShoppingCart } from 'lucide-react';
import { sounds } from '../../audio/soundEffects';
import { ChariotPreview } from '../3d/ChariotPreview';
import {
  CHARIOT_PARTS,
  CHARIOT_SLOTS,
  ChariotFinishKey,
  ChariotPart,
  ChariotWheelVariantKey,
  chariotPartCurrency,
  chariotPartsBySlot,
  getChariotPart,
} from '../../data/chariotParts';
import {
  describeChariotRejection,
  getChariotEquipEligibility,
  getChariotPurchaseEligibility,
  ownsChariotPart,
  resolveChariotLoadout,
} from '../../utils/chariotLoadout';

import { ChariotTuningPanel } from './ChariotTuningPanel';
import { describeChariotPartRaceEffect } from '../../utils/chariotRaceEffect';

interface ChariotWorkshopTabProps {
  profile: PlayerProfile;
  onBuyPart: (partId: string) => void;
  onEquipPart: (partId: string) => void;
  onUpdateProfile?: (updated: PlayerProfile) => void;
}

/**
 * P6 — every slot the catalogue sells, in catalogue order.  The list is DERIVED
 * from `CHARIOT_PARTS` (`CHARIOT_SLOTS`), so a slot added to the catalogue is
 * rendered here with no edit; this component keeps no slot list of its own.
 */
const SLOT_SECTIONS = CHARIOT_SLOTS.map((slot) => ({ slot, parts: chariotPartsBySlot(slot) }));

/**
 * Presentation copy per slot: the section heading, the badge on each card and
 * the icon that heads the section.  Names only — no price, no rule, no part.
 */
const SLOT_META: Record<ChariotSlot, { title: string; badge: string; icon: React.ReactNode }> = {
  wheels: { title: 'Wheel Sets', badge: 'Wheel set', icon: <Wrench className="w-5 h-5" /> },
  finish: { title: 'Finishes & Triumph Livery', badge: 'Cosmetic finish', icon: <Eye className="w-5 h-5" /> },
  axle: { title: 'Axle', badge: 'Axle', icon: <Wrench className="w-5 h-5" /> },
  harness: { title: 'Harness', badge: 'Harness', icon: <Wrench className="w-5 h-5" /> },
  chassis: { title: 'Chassis', badge: 'Chassis', icon: <Wrench className="w-5 h-5" /> },
};

/**
 * Whether the 3D preview can SHOW this part.  Only the wheel kit and the finish
 * recolours have a model to drive, so the other slots' cards carry no Preview
 * control rather than one that does nothing.
 */
const canPreview = (part: ChariotPart): boolean =>
  part.wheelVariant !== undefined || part.finish !== undefined;

/**
 * The equip/buy control's width: it shares the row with the Preview control where
 * that control exists, and takes the whole row where it does not.
 */
const actionWidth = (part: ChariotPart): string =>
  canPreview(part) ? 'flex-1 min-w-[96px]' : 'w-full';

/**
 * Phase C-8.66B — the Chariot Workshop, mounted as a subview of the existing
 * Armory (gear) experience rather than as a sixth global tab.
 *
 * Preview selection is LOCAL, temporary state: it starts at the equipped
 * loadout, follows whatever card the player is looking at, and is discarded by
 * "Reset preview" — closing or leaving the view drops it too, because it lives
 * in this component. Nothing here writes to the profile; buying and equipping
 * go through the two callbacks, which use the existing gold and `saveProfile()`.
 */
export const ChariotWorkshopTab: React.FC<ChariotWorkshopTabProps> = ({
  profile,
  onBuyPart,
  onEquipPart,
  onUpdateProfile,
}) => {
  const loadout = useMemo(() => resolveChariotLoadout(profile), [profile]);

  const equippedParts = useMemo(() => {
    const wheels = getChariotPart(loadout.equipped.wheels);
    const finish = getChariotPart(loadout.equipped.finish);
    return {
      wheels: wheels?.wheelVariant ?? ('standard' as ChariotWheelVariantKey),
      finish: finish?.finish ?? ('stock' as ChariotFinishKey),
    };
  }, [loadout]);

  const [previewWheels, setPreviewWheels] = useState<ChariotWheelVariantKey>(equippedParts.wheels);
  const [previewFinish, setPreviewFinish] = useState<ChariotFinishKey>(equippedParts.finish);

  // An equip is a committed choice, so discard any temporary preview and show
  // the new live setup. Purchases and unrelated profile updates leave preview
  // state alone because these dependencies are only the equipped visual parts.
  useEffect(() => {
    setPreviewWheels(equippedParts.wheels);
    setPreviewFinish(equippedParts.finish);
  }, [equippedParts.wheels, equippedParts.finish]);

  const isPreviewing =
    previewWheels !== equippedParts.wheels || previewFinish !== equippedParts.finish;

  const resetPreview = () => {
    sounds.playClick();
    setPreviewWheels(equippedParts.wheels);
    setPreviewFinish(equippedParts.finish);
  };

  const previewPart = (part: ChariotPart) => {
    sounds.playClick();
    if (part.slot === 'wheels' && part.wheelVariant) setPreviewWheels(part.wheelVariant);
    if (part.slot === 'finish' && part.finish) setPreviewFinish(part.finish);
  };

  const handleBuy = (part: ChariotPart) => {
    const eligibility = getChariotPurchaseEligibility(profile, part.id);
    if (!eligibility.ok) return;
    sounds.playCoin();
    onBuyPart(part.id);
  };

  const handleEquip = (part: ChariotPart) => {
    const eligibility = getChariotEquipEligibility(profile, part.id);
    if (!eligibility.ok) return;
    sounds.playClick();
    onEquipPart(part.id);
  };

  const previewedWheelPart = CHARIOT_PARTS.find(
    (part) => part.slot === 'wheels' && part.wheelVariant === previewWheels
  );
  const previewedFinishPart = CHARIOT_PARTS.find(
    (part) => part.slot === 'finish' && part.finish === previewFinish
  );

  const renderCard = (part: ChariotPart) => {
    const purchase = getChariotPurchaseEligibility(profile, part.id);
    // The module's own predicate — every slot's stock part counts as owned, so a
    // stock axle/harness/tub shows Equip rather than a free Buy control.
    const isOwned = ownsChariotPart(profile, part.id);
    const isEquipped = loadout.equipped[part.slot] === part.id;
    const isPreviewed =
      (part.slot === 'wheels' && part.wheelVariant === previewWheels) ||
      (part.slot === 'finish' && part.finish === previewFinish);
    // P-BANNER — the price and the balance are read in the part's OWN currency,
    // so a fame-priced row neither prints gold nor compares against the purse.
    const currency = chariotPartCurrency(part);
    const balance = currency === 'fame' ? profile.fame : profile.gold;
    const affordable = currency === 'fame' ? balance >= part.price : canDebitGold(balance, part.price);
    const stateLabel = isEquipped
      ? 'Equipped'
      : isOwned
      ? 'Owned'
      : affordable
      ? 'Available'
      : currency === 'fame'
      ? 'Insufficient fame'
      : 'Insufficient gold';

    return (
      <div
        key={part.id}
        className={`p-4 rounded-3xl border transition-all flex flex-col justify-between gap-3 ${
          isEquipped
            ? 'bg-amber-950/50 border-amber-400'
            : isPreviewed
            ? 'bg-neutral-900/90 border-cyan-500/60'
            : 'bg-neutral-900/80 border-amber-700/40'
        }`}
      >
        <div>
          <div className="flex justify-between items-start gap-2 mb-2">
            <h5 className="font-serif font-bold text-base text-amber-100">{part.name}</h5>
            {/* The price prints in the part's own currency: gold styling for gold,
                a cold violet for fame — never gold numerals on a fame price. */}
            <span
              className={`font-mono text-xs font-bold px-2 py-0.5 rounded border shrink-0 ${
                currency === 'fame'
                  ? 'text-violet-300 bg-violet-950/70 border-violet-700'
                  : 'text-yellow-400 bg-amber-950 border-amber-700'
              }`}
            >
              {part.price === 0 ? 'Free' : `${part.price} ${currency === 'fame' ? 'Fame' : 'Gold'}`}
            </span>
          </div>

          <div className="flex items-center gap-2 mb-2">
            <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-neutral-800 text-amber-300 border border-neutral-700">
              {SLOT_META[part.slot].badge}
            </span>
            <span
              className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border ${
                part.partClass === 'performance'
                  ? 'bg-cyan-950/60 text-cyan-300 border-cyan-800'
                  : 'bg-purple-950/50 text-purple-300 border-purple-800'
              }`}
            >
              {part.partClass === 'performance' ? 'Fit upgrade' : 'Cosmetic'}
            </span>
          </div>

          <p className="text-xs text-neutral-400 mb-2">{part.description}</p>
          <p data-part-race-effect={part.id} className="text-[11px] font-mono text-cyan-300/90 mb-2">
            {describeChariotPartRaceEffect(part)}
          </p>

          <div
            className={`text-[11px] font-mono flex items-center gap-1.5 ${
              isEquipped ? 'text-green-400' : isOwned ? 'text-amber-300' : affordable ? 'text-neutral-400' : 'text-red-400'
            }`}
          >
            {isEquipped ? (
              <Check className="w-3.5 h-3.5" />
            ) : isOwned ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <Lock className="w-3.5 h-3.5" />
            )}
            <span>{stateLabel}</span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {/* Only the wheel kit and the finishes have a model to drive, so the
              other slots carry no Preview control rather than one that does nothing. */}
          {canPreview(part) && (
            <button
              onClick={() => previewPart(part)}
              className={`flex-1 min-w-[96px] min-h-[48px] py-2.5 rounded-2xl font-serif font-bold text-[11px] uppercase tracking-wider transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-1.5 border ${
                isPreviewed
                  ? 'bg-cyan-900/60 text-cyan-200 border-cyan-600'
                  : 'bg-neutral-800 text-neutral-300 border-neutral-700 hover:text-amber-200'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{isPreviewed ? 'Previewing' : 'Preview'}</span>
            </button>
          )}

          {isOwned ? (
            <button
              onClick={() => handleEquip(part)}
              disabled={isEquipped}
              className={`${actionWidth(part)} min-h-[48px] py-2.5 rounded-2xl font-serif font-black text-[11px] uppercase tracking-wider transition-all active:scale-95 flex items-center justify-center gap-1.5 ${
                isEquipped
                  ? 'bg-green-800 text-green-200 cursor-default'
                  : 'bg-amber-600 hover:bg-amber-500 text-neutral-950 cursor-pointer'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>{isEquipped ? 'Equipped' : 'Equip'}</span>
            </button>
          ) : (
            <button
              onClick={() => handleBuy(part)}
              disabled={!purchase.ok}
              title={
                purchase.ok
                  ? `Buy for ${part.price} ${currency === 'fame' ? 'fame' : 'gold'}`
                  : describeChariotRejection(purchase.reason)
              }
              className={`${actionWidth(part)} min-h-[48px] py-2.5 rounded-2xl font-serif font-black text-[11px] uppercase tracking-wider transition-all active:scale-95 flex items-center justify-center gap-1.5 ${
                purchase.ok
                  ? currency === 'fame'
                    ? 'bg-gradient-to-r from-violet-600 to-fuchsia-700 hover:from-violet-500 hover:to-fuchsia-600 text-neutral-950 border border-violet-300 cursor-pointer'
                    : 'bg-gradient-to-r from-yellow-600 to-amber-600 hover:from-yellow-500 hover:to-amber-500 text-neutral-950 border border-yellow-300 cursor-pointer'
                  : 'bg-neutral-900 text-neutral-600 border border-neutral-800 cursor-not-allowed'
              }`}
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              <span>
                {purchase.ok
                  ? `Buy (${part.price} ${currency === 'fame' ? 'Fame' : 'Gold'})`
                  : describeChariotRejection(purchase.reason)}
              </span>
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-6 max-w-4xl mx-auto w-full pb-12">
      {/* HEADER */}
      <div className="bg-neutral-900/80 border-2 border-cyan-500/60 rounded-3xl p-5 sm:p-6 shadow-xl flex flex-wrap justify-between items-center gap-3">
        <div>
          <h3 className="font-serif font-black text-xl sm:text-2xl text-amber-100 uppercase mb-1">
            Chariot Workshop
          </h3>
          <p className="text-xs sm:text-sm text-neutral-300 font-serif">
            Fit and finish a racing chariot. Buy once, equip whenever you like.
          </p>
        </div>
        <div className="flex items-center gap-2 bg-neutral-950 px-4 py-2 rounded-2xl border border-yellow-500/60 font-mono font-bold text-yellow-400 text-lg shadow-inner">
          <Coins className="w-5 h-5" />
          <span>{profile.gold}</span>
        </div>
      </div>

      {/* LIVE PREVIEW */}
      <div className="bg-neutral-900/80 border border-amber-600/50 rounded-3xl p-4 sm:p-5 shadow-lg">
        <div className="flex flex-wrap justify-between items-center gap-2 mb-3">
          <div className="text-[11px] font-mono uppercase tracking-wider text-neutral-400">
            {isPreviewing ? 'Previewing (not equipped)' : 'Currently equipped'}
          </div>
          {isPreviewing && (
            <button
              onClick={resetPreview}
              className="min-h-[48px] px-3 py-1.5 rounded-xl bg-neutral-800 border border-amber-600/50 text-amber-200 font-serif font-bold text-[11px] uppercase tracking-wider active:scale-95 cursor-pointer flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset preview</span>
            </button>
          )}
        </div>

        <div className="w-full h-56 sm:h-72 rounded-2xl overflow-hidden border border-neutral-800 bg-neutral-950">
          <ChariotPreview wheelVariant={previewWheels} finish={previewFinish} />
        </div>

        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono text-neutral-400">
          <div>
            Wheels: <span className="text-amber-200">{previewedWheelPart?.name ?? 'Standard Wheel Set'}</span>
          </div>
          <div>
            Finish: <span className="text-amber-200">{previewedFinishPart?.name ?? 'Workshop Stock Finish'}</span>
          </div>
        </div>

        <div className="mt-3 flex items-start gap-2 text-[11px] font-serif text-neutral-400 bg-neutral-950/60 border border-neutral-800 rounded-2xl p-3">
          <Info className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
          <p>
            Drag the model to turn it. Equipped wheels and finishes are shown on your race chariot.
            Each card states its exact race effect; finishes are cosmetic only. These parts never change
            combat. The reinforced rim measures 0.0175 units lower than the standard wheel at the same axle
            height, so its tyre sits that much deeper at the ground line; it stays on its measured axle height.
          </p>
        </div>
      </div>

      {/* CHARIOT TUNING & PERFORMANCE PANEL */}
      {onUpdateProfile && (
        <ChariotTuningPanel profile={profile} onUpdateProfile={onUpdateProfile} />
      )}

      {/* ONE SECTION PER SLOT THE CATALOGUE SELLS, in catalogue order. */}
      {SLOT_SECTIONS.map(({ slot, parts }) => (
        <div key={slot} data-chariot-slot-section={slot}>
          <h4 className="font-serif font-bold text-lg text-amber-300 mb-3 flex items-center gap-2">
            {SLOT_META[slot].icon}
            <span>{SLOT_META[slot].title}</span>
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{parts.filter((part) => !part.visitorOnly || ownsChariotPart(profile, part.id)).map(renderCard)}</div>
        </div>
      ))}
    </div>
  );
};
