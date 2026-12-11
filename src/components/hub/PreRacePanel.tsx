import React, { useMemo, useState } from 'react';
import { PlayerProfile } from '../../types/game';
import { Eye, Flag, Info, Trophy, Wrench } from 'lucide-react';
import { getSelectedRacingConfig } from '../../utils/racingProgression';
import { leagueStandingLine, resolveLeagueStanding } from '../../utils/racingLeague';
import { resolveChariotLoadout } from '../../utils/chariotLoadout';
import { getChariotPart } from '../../data/chariotParts';
import { resolveRungLockState, formatRacePlace, resolveQualifyingSlot } from '../../utils/raceGrid';
import { resolveRaceTier } from '../../data/raceTiers';
import { fortunasHandRatesText } from '../../utils/fortunasHand';
import type { RaceRungId } from '../../utils/raceCompetitors';
// Day/Night T3 — the race card names the light it will run under. Copy only.
import { racePhaseLine } from '../../utils/phaseFlavor';
import { resolveDisplayClock } from '../../utils/dayRollover';
import { formatRaceElapsed } from '../../utils/raceState';
import { MAX_RECORDED_RACE_TIME_MS } from '../../utils/raceRecords';

interface PreRacePanelProps {
  profile: PlayerProfile;
  /** Close the panel and hand control back to the city, exactly as it was. */
  onLeave: () => void;
  /**
   * Phase C-8.70B Stage 1, Slice 1 — "Start Race": leave the city for the race
   * scene.  The city captures the pose it must return the player to and hands it
   * up to `App`; this panel itself still writes nothing.
   *
   * LADDER-1B: the start carries the selected rung (`district` | `league`),
   * chosen in the rung picker below. The rung is session-only — the panel
   * writes nothing, and the scene never persists it.
   */
  onStartRace: (rung: RaceRungId) => void;
}

/**
 * Phase C-8.70B — the pre-race entry panel.
 *
 * It is the East Circus District's race entry point's own screen: the district's
 * signed signpost (a `HUB_LOCATIONS` trigger — the city's existing interaction
 * component, not a parallel system) opens it, and it shows what the player would
 * race with.
 *
 * What it reads, and where each figure comes from:
 *   • the team, by name and horse count, from `getSelectedRacingConfig(profile)`
 *     — the same `selected` source of truth `RacingConfigSection` writes, so a
 *     fresh profile shows Biga with 2 horses and an unlocked-but-unselected
 *     Triga still shows the size actually selected;
 *   • the fitted loadout from `resolveChariotLoadout(profile)`, the same pure
 *     read the Chariot Workshop uses.
 *
 * Save safety — the whole point of this slice.  The panel is READ-ONLY: it
 * imports no storage and calls no save writer, so opening it, pressing
 * "Start Race" or pressing "Leave" cannot move gold, ownership, unlocks or the
 * selection.  "Start Race" now hands off to the race scene (Stage 1, Slice 1):
 * it calls the callback the city gave it, which lets go of the panel, captures
 * the pose the city must restore the player to and swaps the screen — it is
 * still the city that owns that pose, and nothing is written to a save.  "Leave"
 * calls back to the city, which simply closes the panel.  Both controls are
 * ordinary buttons, so touch and mouse/keyboard drive them identically.
 *
 * LADDER-1E Part 5 — the card also reads, still read-only: the per-rung best
 * finish for the selected rung (the team's best time stays keyed by team
 * size, with the rung's best finish beside it — the `bestTimes` key does not
 * change); Fortuna's Hand rates for the selected rung, from the Hand's own
 * rate table; the qualifying slot the best finish earns; and the purse
 * figures from the tier config's economy table (base 80/120/200 + victory
 * bonus 20/30/50), never the "100/150/250" shorthand.
 */
export const PreRacePanel: React.FC<PreRacePanelProps> = ({ profile, onLeave, onStartRace }) => {
  const team = useMemo(() => getSelectedRacingConfig(profile), [profile]);
  const loadout = useMemo(() => resolveChariotLoadout(profile), [profile]);
  // ECON-2 — the League standing, read-only like everything else in this panel.
  const leagueStanding = useMemo(() => resolveLeagueStanding(profile), [profile]);
  // LADDER-1B — the rung picker. District is always open; League opens on a
  // top-2 District finish (`resolveRungLockState`), and the locked state shows
  // the plain-language requirement instead of a bare lock. The selection is
  // session-only: the panel writes nothing, and the scene never persists it.
  const rungLock = useMemo(() => resolveRungLockState(profile), [profile]);
  const [selectedRung, setSelectedRung] = useState<RaceRungId>('district');
  const leagueLocked = !rungLock.leagueOpen;
  // LADDER-1E Part 5 — the selected rung's tier config (laps, field size,
  // purse table), the per-rung best finish for the selected rung, and the
  // qualifying slot it earns. The best finish is validated here (an integer
  // 1-based place, else no finish at this rung) — a malformed save value
  // never prints a nonsense place and never earns a grid slot.
  const tier = useMemo(() => resolveRaceTier(selectedRung), [selectedRung]);
  const rungName = selectedRung === 'league' ? 'League' : 'District';
  const rungBestFinishRaw = selectedRung === 'league'
    ? profile.racing?.leagueBestFinish
    : profile.racing?.districtBestFinish;
  const rungBestFinish = typeof rungBestFinishRaw === 'number'
    && Number.isSafeInteger(rungBestFinishRaw)
    && rungBestFinishRaw >= 1
    ? rungBestFinishRaw
    : undefined;
  const fieldSize = tier.fieldSize + 1;
  const qualifyingSlot = resolveQualifyingSlot(rungBestFinish, fieldSize);

  // T3 — the hour, from the clock. Dusk renders golden and night renders dawn in the
  // ring (`utils/racePhaseLight.ts`), so those two read as last and first light.
  const racePhase = resolveDisplayClock(profile).phase;
  const wheels = getChariotPart(loadout.equipped.wheels);
  const finish = getChariotPart(loadout.equipped.finish);
  const wheelsName = wheels?.name ?? 'Standard Wheel Set';
  const finishName = finish?.name ?? 'Workshop Stock Finish';
  const storedBestTime = profile.racing?.bestTimes?.[team.horses];
  const hasValidBestTime = typeof storedBestTime === 'number' &&
    Number.isFinite(storedBestTime) &&
    storedBestTime > 0 &&
    storedBestTime <= MAX_RECORDED_RACE_TIME_MS;

  return (
    <div className="fixed inset-0 bg-neutral-950/80 backdrop-blur-md z-40 flex items-center justify-center p-4">
      <div role="dialog" aria-modal="true" aria-label={`Circus race entry: ${team.name}`} className="bg-neutral-900 border-2 border-amber-500/80 rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl animate-fadeIn text-amber-100 max-h-[92dvh] overflow-y-auto">
        <div className="text-center mb-5">
          <div className="w-16 h-16 rounded-full bg-amber-900/50 border border-amber-500 flex items-center justify-center mx-auto mb-3 shadow-[0_0_20px_rgba(245,158,11,0.5)]">
            <Flag className="w-8 h-8 text-amber-300" />
          </div>
          <span className="text-xs font-serif uppercase tracking-widest text-amber-400 font-bold">
            Circus Race Entry
          </span>
          <h3 className="font-serif font-black text-2xl text-amber-100 uppercase mt-1">
            {team.name}
          </h3>
          <p className="text-xs font-serif text-neutral-400 italic">
            {team.horses} horses on the yoke
          </p>
          <p
            data-race-phase={racePhase}
            className="mt-1 text-[11px] font-mono uppercase tracking-wider text-amber-300/90"
          >
            {racePhaseLine(racePhase)}
          </p>
        </div>

        <div className="bg-neutral-950 p-4 rounded-2xl border border-neutral-800 mb-5 flex flex-col gap-2 font-mono text-xs">
          <div className="flex justify-between">
            <span className="text-neutral-400">Selected team:</span>
            <span className="text-amber-300 uppercase" data-race-field="team">
              {team.name}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-neutral-400">Horses:</span>
            <span className="text-amber-300" data-race-field="horses">
              {team.horses}
            </span>
          </div>
          <div className="flex justify-between items-center gap-3">
            <span className="text-neutral-400 flex items-center gap-1.5">
              <Wrench className="w-3.5 h-3.5 text-cyan-400" />
              <span>Wheels:</span>
            </span>
            <span className="text-amber-200 text-right" data-race-field="wheels">
              {wheelsName}
            </span>
          </div>
          <div className="flex justify-between items-center gap-3">
            <span className="text-neutral-400 flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-purple-400" />
              <span>Finish:</span>
            </span>
            <span className="text-amber-200 text-right" data-race-field="finish">
              {finishName}
            </span>
          </div>

          <div className="flex justify-between items-center border-t border-neutral-800 pt-2 mt-1">
            <span className="text-neutral-400 flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5 text-yellow-400" />
              <span>Personal best:</span>
            </span>
            <span className="text-yellow-300 text-right tabular-nums" data-race-field="personal-best">
              {hasValidBestTime ? formatRaceElapsed(storedBestTime) : 'No recorded lap'}
            </span>
          </div>

          <div className="flex justify-between items-center">
            <span className="text-neutral-400 flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5 text-yellow-400" />
              <span>Best {rungName} finish:</span>
            </span>
            <span className="text-yellow-300 text-right tabular-nums" data-race-field="rung-best-finish">
              {rungBestFinish !== undefined ? formatRacePlace(rungBestFinish) : `No ${rungName} finish yet`}
            </span>
          </div>
        </div>

        <div className="flex items-start gap-2 text-[11px] font-serif text-neutral-400 bg-neutral-950/60 border border-neutral-800 rounded-2xl p-3 mb-4">
          <Trophy className="w-4 h-4 text-yellow-400 shrink-0 mt-0.5" />
          <p data-race-field="league-standing">{leagueStandingLine(leagueStanding)}</p>
        </div>

        <div
          className="bg-neutral-950/60 border border-neutral-800 rounded-2xl p-3 mb-4"
          data-race-field="rung-picker"
        >
          <div className="text-[10px] font-serif uppercase tracking-widest text-amber-400 mb-2">
            Race rung
          </div>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Race rung">
            <button
              type="button"
              onClick={() => setSelectedRung('district')}
              aria-pressed={selectedRung === 'district'}
              data-race-rung="district"
              className={`min-h-[48px] rounded-xl border-2 px-3 py-2 font-serif text-xs font-black uppercase tracking-wider cursor-pointer active:scale-95 transition-all ${selectedRung === 'district' ? 'border-amber-400 bg-amber-900/50 text-amber-100' : 'border-neutral-700 bg-neutral-900 text-neutral-300 hover:border-amber-500/60'}`}
            >
              District
              <span className="block mt-0.5 text-[10px] font-mono normal-case tracking-normal text-neutral-400">3 laps · 2 rivals</span>
            </button>
            <button
              type="button"
              onClick={() => { if (!leagueLocked) setSelectedRung('league'); }}
              aria-pressed={selectedRung === 'league'}
              aria-disabled={leagueLocked}
              disabled={leagueLocked}
              data-race-rung="league"
              className={`min-h-[48px] rounded-xl border-2 px-3 py-2 font-serif text-xs font-black uppercase tracking-wider transition-all ${leagueLocked ? 'border-neutral-800 bg-neutral-950 text-neutral-500 cursor-not-allowed' : selectedRung === 'league' ? 'border-amber-400 bg-amber-900/50 text-amber-100 cursor-pointer active:scale-95' : 'border-neutral-700 bg-neutral-900 text-neutral-300 hover:border-amber-500/60 cursor-pointer active:scale-95'}`}
            >
              League
              <span className="block mt-0.5 text-[10px] font-mono normal-case tracking-normal text-neutral-400">
                {leagueLocked ? rungLock.leagueRequirement : '5 laps · 4 rivals'}
              </span>
            </button>
          </div>
        </div>

        {/* LADDER-1E Part 5 — Fortuna's Hand rates for the selected rung
            (read from the Hand's own rate table, never typed here) and the
            qualifying slot the per-rung best finish earns. Both read-only,
            like everything else in this panel. */}
        <div className="bg-neutral-950/60 border border-neutral-800 rounded-2xl p-3 mb-4 flex flex-col gap-2">
          <p className="text-[11px] font-serif text-neutral-300" data-race-field="fortunas-hand">
            <span className="text-amber-300">Fortuna&apos;s Hand — {rungName}:</span>{' '}
            {fortunasHandRatesText(selectedRung)}.
          </p>
          <p className="text-[11px] font-serif text-neutral-300" data-race-field="qualifying-slot">
            {rungBestFinish !== undefined
              ? `Starting P${qualifyingSlot + 1} — best ${rungName} finish ${formatRacePlace(rungBestFinish)}`
              : 'Starting last — no finish at this rung yet'}
          </p>
        </div>

        <div className="flex items-start gap-2 text-[11px] font-serif text-neutral-400 bg-neutral-950/60 border border-neutral-800 rounded-2xl p-3 mb-4">
          <Info className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
          <p>
            Entry is free. A valid finish earns a {tier.economy.basePurse[team.horses]}g completion
            purse once per in-game day, with +{tier.economy.victoryBonus[team.horses]}g for the win.
            Abandoning the race earns nothing and changes no records.
          </p>
        </div>

        <div
          className="bg-neutral-950/60 border border-neutral-800 rounded-2xl p-3 mb-4"
          data-race-field="controls"
        >
          <div className="text-[10px] font-serif uppercase tracking-widest text-amber-400 mb-2">
            How to drive
          </div>
          <ul className="flex flex-col gap-1 font-mono text-[11px] text-neutral-300">
            <li>Throttle (hold) — <span className="text-amber-300">W</span> / <span className="text-amber-300">↑</span></li>
            <li>Brake &amp; reverse (hold) — <span className="text-amber-300">S</span> / <span className="text-amber-300">↓</span></li>
            <li>Steer — <span className="text-amber-300">A</span> / <span className="text-amber-300">D</span> or <span className="text-amber-300">←</span> / <span className="text-amber-300">→</span></li>
            <li>Touch — steering under one thumb, throttle and brake under the other</li>
            <li>Clean start — hold the throttle through the roll, release as the field crosses the line</li>
            <li>Abort — the Abort control, or <span className="text-amber-300">Esc</span></li>
          </ul>
        </div>

        <div className="flex gap-3">
          <button
            onClick={onLeave}
            data-race-action="leave"
            className="flex-1 min-h-[48px] py-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-serif font-bold text-xs uppercase cursor-pointer active:scale-95 transition-all"
          >
            Leave
          </button>
          <button
            onClick={() => onStartRace(selectedRung)}
            data-race-action="start"
            className="flex-1 min-h-[48px] py-3 rounded-xl bg-gradient-to-r from-amber-600 to-yellow-600 hover:from-amber-500 hover:to-yellow-500 text-neutral-950 font-serif font-black text-xs uppercase tracking-wider cursor-pointer shadow-lg active:scale-95 transition-all"
          >
            Start Race
          </button>
        </div>
      </div>
    </div>
  );
};
