import React from 'react';
import type { Keeper } from '../../data/keepers';
import type { PlayerProfile } from '../../types/game';
import {
  KNOWN_SCORE,
  TRUSTED_SCORE,
  keeperTierLine,
  resolveKeeperState,
} from '../../utils/keeperErrands';

/**
 * KEEPER-ERRANDS — familiarity + the keeper's one errand chain, shown under
 * their plate at their own counter (keeper-lives.md §1–§2).
 *
 * A HEADER, like the plate: no control, nothing to mis-tap, and it never
 * blocks the panel's business. It shows the derived tier (Stranger / Known /
 * Trusted), the current errand step's objective in plain words, and — once
 * the chain closes — the backstory beat and the cosmetic by name. Rewards
 * are Laudes + cosmetic + story; this card sells nothing and prices nothing.
 */
export const KeeperErrandCard: React.FC<{
  keeper: Keeper;
  profile: PlayerProfile;
}> = ({ keeper, profile }) => {
  const state = resolveKeeperState(profile, keeper.id);
  if (!state) return null;
  const tierLabel =
    state.tier === 'trusted' ? 'Trusted' : state.tier === 'known' ? 'Known' : 'Stranger';
  const nextTier =
    state.tier === 'stranger'
      ? `Known at ${KNOWN_SCORE}`
      : state.tier === 'known'
        ? `Trusted at ${TRUSTED_SCORE} with an errand step done`
        : 'Trusted — their perk is yours';
  const tierLine = keeperTierLine(profile, keeper.id);
  const chain = state.chain;
  const current = chain && !state.chainComplete ? chain.steps[state.currentStepIndex] : undefined;
  const counterHint =
    current?.id === 'medica_hurt_duels'
      ? ` (${Math.min(3, state.counters.hurtDuels ?? 0)}/3)`
      : current?.id === 'doctore_train5'
        ? ` (${Math.min(5, state.counters.training ?? 0)}/5)`
        : '';

  return (
    <div
      data-keeper-errand={state.role}
      data-keeper-tier={state.tier}
      className="mt-3 rounded-2xl border border-amber-700/30 bg-neutral-900/60 p-3 text-left"
    >
      <p className="text-[11px] font-mono uppercase tracking-wider text-amber-400/90">
        {tierLabel} · familiarity {state.score} · {nextTier}
      </p>
      {tierLine && (
        <p className="mt-1 text-sm text-neutral-200 font-serif">{tierLine}</p>
      )}
      {chain && (
        <div className="mt-2">
          <p className="text-xs font-serif font-bold text-amber-100">
            Errand — {chain.title}
            {state.chainComplete
              ? ' · complete'
              : ` · step ${state.currentStepIndex + 1} of ${chain.steps.length}`}
          </p>
          {current && (
            <p className="mt-1 text-sm text-neutral-300">
              <span className="font-serif italic">{current.title}.</span> {current.objective}
              {counterHint}
            </p>
          )}
          {state.chainComplete && (
            <>
              <p className="mt-1 text-sm text-neutral-300 font-serif">{chain.backstory}</p>
              <p className="mt-1 text-xs text-amber-300/90">
                Yours now: {chain.cosmeticName}. {chain.trustedPerk}
              </p>
            </>
          )}
          {!state.chainComplete && state.tier === 'trusted' && (
            <p className="mt-1 text-xs text-amber-300/90">{chain.trustedPerk}</p>
          )}
        </div>
      )}
    </div>
  );
};
