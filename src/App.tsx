import { canDebitGold } from './utils/goldTransactions';
import React, { useState, useEffect, useRef } from 'react';
import { PlayerProfile, OpponentConfig, DuelStatistics, WeaponItem, ArmorItem, ChariotTeamSize, ArmaturaId, BoutMode } from './types/game';
import { loadSavedProfile, saveProfile as writeSavedProfile, clearSavedProfile, createNewProfile, calculateTotalStats, readStoredProfileSummary, wasStoredSaveQuarantined } from './services/storage';
import type { StoredProfileSummary } from './services/storage';
import { TitleScreen } from './components/hub/TitleScreen';


const CityHubScene = React.lazy(() => import('./components/3d/city/CityHubScene').then((m) => ({ default: m.CityHubScene })));
const TavernInterior = React.lazy(() => import('./components/3d/TavernInterior').then((m) => ({ default: m.TavernInterior })));
const ColosseumInterior = React.lazy(() => import('./components/3d/ColosseumInterior').then((m) => ({ default: m.ColosseumInterior })));
const ForgeInterior = React.lazy(() => import('./components/3d/ForgeInterior').then((m) => ({ default: m.ForgeInterior })));
const BountyHallInterior = React.lazy(() => import('./components/3d/BountyHallInterior').then((m) => ({ default: m.BountyHallInterior })));
const BathhouseInterior = React.lazy(() => import('./components/3d/BathhouseInterior').then((m) => ({ default: m.BathhouseInterior })));
const GladiatorAcademyInterior = React.lazy(() => import('./components/3d/GladiatorAcademyInterior').then((m) => ({ default: m.GladiatorAcademyInterior })));

import type { GearView } from './components/hub/GearTab';
import type { StorefrontId } from './data/shops';
import { purchaseChariotPart, equipChariotPart, resolveChariotLoadout } from './utils/chariotLoadout';
import { settleDuelFame, settleDuelGold } from './utils/duelRewards';
import { purchaseRacingConfig, selectRacingConfig, resolveRacingState } from './utils/racingProgression';
import { settleRaceCompletion, type RaceCompletionOutcome, type RaceCompletionResult } from './utils/raceRecords';
// LADDER-1B — the rung type for the race handoff (session-only, never saved).
import type { RaceRungId } from './utils/raceCompetitors';
import { purchaseLaurel, selectDisplayedTitle, type LaurelResult } from './utils/laurels';
// A8 — TRIUMPHS: the retained deeds. The evaluator is pure and the ONE shipped
// call site is the duel result below (A8 — Director ruling R5); `withPeakGold` is
// the single records updater this file's save path uses wherever gold rises.
import {
  applyTriumphAwards,
  markTriumphsViewed,
  withPeakGold,
  type DuelTriumphStats,
  type TriumphAwardOutcome,
} from './utils/triumphs';
// A5 — THE CODEX: the one new record is a hub location's FIRST visit, written
// inside `records.codexLocations` and only when the id is not already there.
import { withCodexLocation } from './utils/codex';
import { processTraineesDayAdvance } from './utils/ludusTrainees';
import { consumeItem, purchaseConsumable } from './utils/consumables';
import { purchaseIntel } from './utils/intel';
import type { ConsumableItem } from './data/consumables';
import { sellItem } from './utils/selling';
import { nextBossKills } from './utils/bossKills';
import { purchaseFacility, trainingCost, type FacilityId } from './utils/facilityProgression';
import { purchaseTemper } from './utils/tempering';
import { craftForgeItems } from './utils/forgeCrafting';
import { purchaseStableConditioning, purchaseStableQuality } from './utils/stableProgression';
import { purchaseItem } from './utils/itemPurchase';
import { purchaseStorefrontItem } from './utils/storefrontPurchase';
import { weaponSupportsOffhandShield } from './data/itemsDB';
import { isTrainingActionScheduled } from './utils/trainingSchedule';
import { recordPhysicalRecovery, recordPhysicalTraining, type PhysicalTrainingStat } from './utils/physicalDevelopment';
import { applyIntensiveTraining, intensiveCourseCost, intensiveRefusalLine, intensiveSuccessLine } from './utils/intensiveTraining';

import type { LibraryPageId } from './components/hub/LibraryTab';
import { withArmaturaPledge } from './utils/armaturaPledge';
import { applyPalmaEarns, equipPalma, purchaseDoctorePalma, unequipPalma } from './utils/palmaeState';
import { evaluateBeats, markSeen, resolveSeenState } from './utils/coachMarks';
import { recordKeeperVisit } from './data/keepers';
import { applyKeeperEvent } from './utils/keeperErrands';
import { resolveTemperLevel } from './utils/tempering';
import { getChariotPart } from './data/chariotParts';
import { ludiDayName } from './utils/dayRollover';
import { recordVisitorEncounter } from './utils/visitorEncounter';
import { purchaseVisitorOffer, type VisitorPurchaseResult } from './utils/visitorPurchase';
const DuelScene = React.lazy(() => import('./components/duel/DuelScene').then((m) => ({ default: m.DuelScene })));
// Phase C-8.70B Stage 1, Slice 1 — the race scene, reached exactly the way the
// city hub and the duel arena are: one more screen value, one more lazy import
// and one more conditional render. No router and no second scene manager.
const RaceScene = React.lazy(() => import('./components/3d/RaceScene').then((m) => ({ default: m.RaceScene })));

import { HeraldToast } from './components/hub/HeraldToast';
// Legacy-named herald pointer — now announces the Rival Schools challenge.
import { circusPointerCry } from './utils/storyChapterTwo';

import { evaluateRoadMilestones, chooseBannerDevice } from './utils/roadMilestones';
// STORY-4a — MERCY OR GLORY (Pitch A9, duel form only).  The offer is decided at
// the duel's own write; the answer writes exactly once, through this file's normal
// save path.  Nothing in the module touches storage.
import {
  finishRival,
  isFirstMercyOfKind,
  mercyHeraldCries,
  spareRival,
  type MercyChoice,
} from './utils/mercyBouts';
// STORY-5a — THE LOADED DICE + the QUIET DICE chain.  The module owns every
// rule; this file owns the writes, exactly as it does for S7's intel.  It also
// carries the STORY-4a fence: `mercyOfferForDuel` is the ONLY way this file asks
// for an offer, so a trail bout can never raise Spare/Finish.
import {
  applyDiceChoice,
  isRumourServiceClosed,
  mercyOfferForDuel,
  withDiceChainClosed,
  withDiceTrailVictory,
  type DiceChoice,
} from './utils/diceTrail';
import type { BannerDevice } from './utils/heraldry';


import type { SettingsCategory, SettingsContext } from './components/hub/SettingsModal';
import { useSettings } from './hooks/useSettings';
import { resolveMotionAttribute, updateSettings } from './services/settings';
import { AssetLoadingOverlay } from './components/ui/AssetLoadingOverlay';
import { WaitSurface } from './components/ui/WaitSurface';
import { LazySceneBoundary } from './components/ui/LazySceneBoundary';
import { OfflineNotice } from './components/ui/GameFailureSurface';
import { PostOathNudge, usePostOathNudge } from './components/hub/PostOathNudge';

import {
  OATH_YARD_SPAWN,
  oathWriteOnCompletion,
  resolveOathBeatMode,
  shouldPlayOathBeat,
  withOathSworn,
  type OathBeatMode,
  type OathBeatState,
} from './utils/gladiatorOath';
import {
  HERALD_COLOSSEUM,
  aimHerald,
  heraldPointerVisible,
  readHeraldState,
  releaseHeraldForEntry,
  suppressHeraldForEntry,
  type HeraldState,
} from './utils/cityHerald';
// Firebase Auth is loaded only when the player signs in or opens account settings.
import type { User } from 'firebase/auth';

import { ALL_OPPONENTS, DOCTORE_TEST_OPPONENT } from './data/opponents';
import { RIVAL_SCHOOL_OPPONENT } from './data/rivalSchools';
import { isRivalSchoolOpponent, settleRivalSchoolBout } from './utils/rivalSchools';
import { isTrialOfEnduranceOpponent, settleTrialOfEnduranceRound } from './utils/trialOfEndurance';
import { resolveBracketAfterDuel, waveForOpponent } from './utils/bracket';
// C-8.70C — the bout mode is chosen on the pre-fight card and held for the
// length of the bout only: it is never written to the profile.
import { DEFAULT_BOUT_MODE } from './data/boutModes';
import {
  doctoreAttemptLine,
  doctoreTestResultLine,
  isDoctoreTestOpponent,
  isNoviceBoutDue,
  isNoviceBoutOpponent,
  meetsDoctoreRestriction,
  type DoctoreTestRestriction,
} from './utils/storyBeats';
import { resolveVictoryTier } from './utils/tierAdvancement';
import { resolveXpProgression, type DuelProgressionSummary } from './utils/levelProgression';
// PHASE2-FATE — the level-up draft: the queue is pure, this file owns the
// write, exactly as it does for the mercy answer and the cures.
import { queueFateLevelUps, chooseFateCard, resolveFateState } from './utils/gladiatorFate';
import { deriveRank, RANK_INDEX } from './utils/rank';
// STORY-4b — THE DESERTER'S PRICE. One pure module owns the ladder's rules; this
// file is where its two writes land, inside the duel-result write every bout
// already uses (a rung clear rides the victory write; the Deserter's answer is its
// own exactly-once write, the same shape STORY-4a's mercy answer takes).
import {
  applyDeserterChoice,
  BOUNTY_FINAL,
  resolveBountyVictory,
  withRungCleared,
  type BountyVictory,
  type DeserterChoice,
} from './utils/bountyLadder';
// C-8.70C — the grudge record's writes. A grudge's own result is recorded here in
// the SAME result write every duel uses; nothing on the grudge surfaces writes.
import {
  closeGrudge,
  isGrudgeBout,
  recordStandardVictory,
  settleGrudge,
} from './utils/grudgeBouts';
import { REST_PRICE, resolveInjuryAfterDuel, restAtInn, type DuelInjuryEvent } from './utils/injury';
import { restAtMedicalHouse } from './utils/restRecovery';
// DAY/NIGHT T2 — the clock's reads at the seams, and the day-boundary seam's own module.
// Only the seam files in this slice may touch these (see the re-scoped T0 guard in
// `utils/timeState.test.ts`): the duel result, the training session, the night at the inn,
// and the scene phase reads.
import {
  PHASES_PER_DAY,
  advanceTimeBy,
  advanceToNextDawn,
  resolveTimeState,
} from './utils/timeState';
import {
  applyDayRollover,
  dayBannerText,
  dayRolledTo,
  settleDuelClock,
} from './utils/dayRollover';
// LUDI PHASE A — THE LUDI CALENDAR. One settlement, run INSIDE the three existing save
// paths below (the duel result, a training session, a named hub visit), plus the shrine's
// alms and the day rollover. It reads the EXERTION day (`resolveTimeState(profile).day`)
// and never a wall clock; it pays the deeds' fame and gold, and the day's Laurel through
// the shared `records.laudes` counter — there is no second Laurel field.
import {
  applyLudiRollover,
  leaveShrineAlms,
  settleLudiDeeds,
  type LudiSettlement,
  type ShrineAlmsOutcome,
} from './utils/ludiCalendar';
// STORY-5b — THE ERASED CHAMPION: the Librarian chain's three read-triggered
// writes, the fragment read, the echo's once-ever line, and the exhibition fence
// (Director ruling R4) that this file's duel result honours.
import {
  ECHO_FIRST_VICTORY_LINE,
  LEGEND_ECHO_BOUT,
  echoRevealOwed,
  withCodexRead,
  withEchoWon,
  withFragmentFound,
  withLibrarianChainClosed,
} from './utils/librarianChain';

// FIRST SIXTY SECONDS (§5, retention build-order step 4: CORE ONLY) — the session's
// opening beat and its two one-line surfaces. Sequencing only: it reads the systems
// sections 2–4 already shipped and writes nothing.
import { SessionGreetingBanner } from './components/ui/SessionGreetingBanner';
import { resolveHeraldPointer, type HeraldPointer } from './utils/heraldPointer';
import {
  firstSixtySilencedThisSession,
  greetingFor,
  greetingShownThisSession,
  markGreetingShown,
  silenceFirstSixtyForSession,
  walkedOffCity,
} from './utils/firstSixtySeconds';
import { sounds } from './audio/soundEffects';
import { music } from './audio/musicEngine';

type GameScreen = 'title' | 'create_character' | 'city_3d' | 'hub_2d' | 'duel' | 'race';

/**
 * Phase C-8.70B Stage 1, Slice 1 — the city pose a race has to return the player
 * to: the position and facing the city held at the moment the race was entered.
 * It is captured there, held here for the length of the race and never written
 * anywhere (no save, no storage).
 */
interface CityExitPose {
  position: [number, number, number];
  rotationY: number;
}

const CharacterCreation = React.lazy(() => import('./components/hub/CharacterCreation').then((module) => ({ default: module.CharacterCreation })));
const NewCharacterOverwriteModal = React.lazy(() => import('./components/hub/NewCharacterOverwriteModal').then((module) => ({ default: module.NewCharacterOverwriteModal })));
const DuelResultModal = React.lazy(() => import('./components/hub/DuelResultModal').then((module) => ({ default: module.DuelResultModal })));
const FateDraftModal = React.lazy(() => import('./components/hub/FateDraftModal').then((module) => ({ default: module.FateDraftModal })));
const DeviceChoosingPanel = React.lazy(() => import('./components/hub/DeviceChoosingPanel').then((module) => ({ default: module.DeviceChoosingPanel })));
const GoogleDriveSyncModal = React.lazy(() => import('./components/hub/GoogleDriveSyncModal').then((module) => ({ default: module.GoogleDriveSyncModal })));
const SettingsModal = React.lazy(() => import('./components/hub/SettingsModal').then((module) => ({ default: module.SettingsModal })));
const DeleteAccountModal = React.lazy(() => import('./components/hub/DeleteAccountModal').then((module) => ({ default: module.DeleteAccountModal })));
const OathBeat = React.lazy(() => import('./components/hub/OathBeat').then((module) => ({ default: module.OathBeat })));
const DayBanner = React.lazy(() => import('./components/ui/DayBanner').then((module) => ({ default: module.DayBanner })));

const GladiatorSchoolHub = React.lazy(() => import('./components/hub/GladiatorSchoolHub').then((module) => ({ default: module.GladiatorSchoolHub })));

export interface AppProps {
  initialProfile?: PlayerProfile | null;
  currentScreen?: GameScreen;
  initialTitleAction?: 'settings' | 'drive' | 'google' | 'facebook' | 'apple' | 'microsoft' | 'email' | 'new-character';
  initialSaveQuarantineNotice?: boolean;
}

export function App({ initialProfile = null, currentScreen: initialScreen = 'title', initialTitleAction, initialSaveQuarantineNotice = false }: AppProps) {
  const [currentScreen, setCurrentScreen] = useState<GameScreen>(initialScreen);
  // Keep the supplied artwork over the title-to-creator transition until the preview GLB is ready.
  const [characterCreationTransitioning, setCharacterCreationTransitioning] = useState(false);
  const [tavernOpen, setTavernOpen] = useState(false);
  /* COLOSSEUM-INTERIOR — the enterable arena overlay (TavernInterior pattern). */
  const [colosseumOpen, setColosseumOpen] = useState(false);
  /* FORGE-INTERIOR — the smithing forge overlay (ColosseumInterior pattern). */
  const [forgeOpen, setForgeOpen] = useState(false);
  const [bountyHallOpen, setBountyHallOpen] = useState(false);
  const [bathhouseOpen, setBathhouseOpen] = useState(false);
  const [bathhouseRumors, setBathhouseRumors] = useState(false);
    const [academyOpen, setAcademyOpen] = useState(false);
    const [academyTalk, setAcademyTalk] = useState(false);
  const [tavernServices, setTavernServices] = useState<(() => void) | null>(null);
  const [bountyHallServices, setBountyHallServices] = useState<(() => void) | null>(null);
  const [profile, setProfile] = useState<PlayerProfile | null>(initialProfile);
  const [authError, setAuthError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);  
  const saveProfile = (next: PlayerProfile): boolean => {
    const saved = writeSavedProfile(next);
    setSaveError(saved ? null : 'Progress is not saved on this device. Free up storage or use Save Progress to create a cloud backup.');
    return saved;
  };
  // L4 — keep the latest committed save visible to duplicate purchase callbacks in the same tick.
  const profileRef = useRef<PlayerProfile | null>(null);
  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);
  /**
   * DAY/NIGHT T2 — the duel result's ONE time settlement is transaction-scoped: this flag
   * is armed when a bout is entered and consumed by the resolution write, so a second call
   * into the same resolution (a re-fired `onMatchComplete`, a stale control) cannot walk the
   * clock twice. Session only — never saved, and never a profile field.
   */
  const duelTimeSteppedRef = useRef(false);
  /**
   * STORY-4a — the mercy answer's ONCE guard for the current result.  It is the
   * rival id the answer has already been written for, so a double tap (or a stale
   * control) cannot write a second time; it is cleared when a new result is set.
   * Session only — never saved.
   */
  const mercyWrittenRef = useRef<string | null>(null);
  /**
   * STORY-4b — the Deserter answer's ONCE guard, session only: a double tap (or a
   * stale control) cannot pay the bounty twice. `story.deserterChoice` is the real
   * record and the module refuses a second answer on its own; this ref keeps the
   * tap itself from reaching a second `saveProfile`.
   */
  const deserterWrittenRef = useRef(false);
  /**
   * STORY-5a — is the bout on screen a DICE TRAIL bout?  Session only (it is a
   * fact about the entrance, not about the save): set when the tavern hands a
   * staged row up, read once in the victory write to record the card won, and
   * read by the mercy fence so Spare/Finish is never offered on one.  Consumed
   * and cleared at the result, so a later ordinary duel is unaffected.
   */
  const diceTrailBoutRef = useRef(false);
  /**
   * STORY-5b — is the bout on screen a LEGEND BOUT (an exhibition or the echo)?
   * Session only, exactly like `diceTrailBoutRef`: set at the Legend Bouts entry,
   * consumed and cleared at the result. Director ruling R4 reads it to fence the
   * ladder-identity bookkeeping (no felled id, no grudge, no mercy, no triumph
   * evaluation, no fight counters) while keeping the purse,
   * the duel's one time advance and the injury on a loss.
   */
  const exhibitionBoutRef = useRef(false);
  /** Rival Schools — session-only identity fence, consumed at duel settlement or abort. */
  const rivalBoutRef = useRef(false);
  /** Trial of Endurance — session-only fence, consumed by result or technical exit. */
  const trialBoutRef = useRef(false);
  /** Keeps the result-screen continuation on the tournament board after a Trial round. */
  const trialResultPendingRef = useRef(false);
  /** DAY/NIGHT T2 — the day-boundary beat the city plays (sleep veil + the new day's name). */
  const [dayBanner, setDayBanner] = useState<{ day: number; text: string } | null>(null);
  /**
   * FIRST SIXTY SECONDS — §5's session-scoped surfaces. All three are VIEW state over
   * `utils/firstSixtySeconds.ts`'s session scratch (the Acta-dismissal pattern): no
   * profile field, no save, no wall clock. The greeting shows once per session (the
   * module remembers), the pointer is resolved at city entry, and `firstSixtySilenced`
   * mirrors the module fact so the city can re-render the marker away.
   */
  const [firstSixtyGreeting, setFirstSixtyGreeting] = useState<{ day: number; text: string } | null>(null);
  const [firstSixtyPointer, setFirstSixtyPointer] = useState<HeraldPointer | null>(null);
  const [firstSixtySilenced, setFirstSixtySilenced] = useState(() => firstSixtySilencedThisSession());
  /**
   * The pointer's own line, held in a ref as well as in state: the greeting's `onDone`
   * and the herald's ✕ both read it outside the render that set it (the `DayBanner`
   * pattern already holds its callback this way). Session only, never saved.
   */
  const firstSixtyPointerRef = useRef<HeraldPointer | null>(null);
  const [activeOpponent, setActiveOpponent] = useState<OpponentConfig>(ALL_OPPONENTS[0]);
  /** C-8.70C — session-only: set by the pre-fight card, read by the duel, never saved. */
  const [boutMode, setBoutMode] = useState<BoutMode>(DEFAULT_BOUT_MODE);
  const [activeHubTab, setActiveHubTab] = useState<'tournament' | 'training' | 'shop' | 'gear' | 'stats' | 'library' | 'trainees'>('tournament');
    // ACADEMY-INTERIOR — which page the Records & Lore rack is showing. App owns
    // it now: the rack has three doors (the tab, the character sheet's "View Triumphs", the Academy's "Study" station), and one surface must answer all
    // three. The hub renders the page it is given and reports changes back.
    const [libraryPage, setLibraryPage] = useState<LibraryPageId>('road');
  // Phase C-8.66B: the Armory's own subview. The Imperial Stable's city
  // interaction opens the gear tab with this set to 'chariot'; the tab's own
  // switch flips it back to the gear list.
  const [gearView, setGearView] = useState<GearView>('armory');
  // Phase SHOP-2: the shop tab's own storefront. A city building's interaction
  // opens the shop tab with the building's id; the tab's own switch returns to
  // the open market.
  const [shopId, setShopId] = useState<StorefrontId>('market');
  // Phase C-8.70B Stage 1, Slice 1 — where the city must put the player back
  // after a race. Set when the race is entered, read when the city remounts,
  // in memory only.
  const [cityReturnPose, setCityReturnPose] = useState<CityExitPose | null>(null);
  // LADDER-1B — the rung the pre-race panel's picker selected for this race.
  // Session-only (never written to a save): set when the race is entered,
  // read by the race scene's mount, reset by the next entry.
  const [raceRung, setRaceRung] = useState<RaceRungId>('district');
  const [duelResult, setDuelResult] = useState<{
    didWin: boolean;
    stats: DuelStatistics;
    /**
     * STORY-2 — the beat's own lines for this result, decided at the write (the
     * novice bout's reading, and the Doctore's Test verdict) so the screen and
     * the save cannot disagree about what happened.
     */
    storyLines: string[];
    /**
     * S4 — what this duel did to the injury, decided at the same write, so the
     * result screen cannot disagree with the save: a fresh wound on a loss, or the
     * wound this duel closed. A duel that only advances a live injury's clock has
     * nothing new to say and carries `null`.
     */
    injuryEvent: DuelInjuryEvent | null;
    /** L8 — the injury after settlement, captured with this result's one save. */
    injury: PlayerProfile['injury'] | null;
    /**
     * CH-5 — the palma ids this victory NEWLY unlocked (empty on a defeat), so the
     * result screen announces exactly what the save already carries.
     */
    palmaEarned?: string[];
    /**
     * STORY-4a — the mercy offer riding this result (Pitch A9), decided at the
     * same write, plus the answer once it is taken.  Absent on every ineligible
     * victory and every defeat.
     */
    mercy?: {
      rivalId: string;
      rivalName: string;
      teaching: boolean;
      /** The duel's FINAL fame (after mode and crowd multipliers). */
      finalFame: number;
      chosen?: MercyChoice;
      extraFame?: number;
    } | null;
    /**
     * STORY-4b — what this bout did for the Bounty Hall's board, decided at the same
     * write: a rung's clear (and the bounty it paid), or the Deserter's final, whose
     * answer is taken here and paid when it lands. Absent on every non-bounty bout.
     */
    bounty?: {
      kind: 'rung' | 'final';
      line: string;
      gold: number;
      fame: number;
      chosen?: DeserterChoice;
      /** The final's two postings, so the modal prints the numbers it will pay. */
      capturedGold: number;
      capturedFame: number;
      takenGold: number;
      takenFame: number;
    } | null;
    progression?: DuelProgressionSummary | null;
  } | null>(null);
  /**
   * STORY-2 — the rule chosen for the Doctore's Test. Held for the length of the
   * duel only (set on entry, cleared when the result is dismissed), in memory.
   */
  const [doctoreRestriction, setDoctoreRestriction] = useState<DoctoreTestRestriction | null>(null);
  /**
   * RG-3 — the herald's cries and the one-time Device Choosing panel. Both are view
   * state only: the road's own writes go through `profile.road`, saved the normal way.
   */
  const [heraldCries, setHeraldCries] = useState<string[]>([]);
  const [deviceChoiceOpen, setDeviceChoiceOpen] = useState(false);
  // PHASE2-FATE — the level-up draft's open flag. View state only: the draft
  // itself lives on the saved profile (`records.fate.pendingDrafts`), and the
  // flag is set when a duel-result modal is dismissed with a draft queued.
  // It stays set until the last queued draft is chosen; the modal unmounts
  // on its own as soon as no draft is pending.
  const [fateDraftOpen, setFateDraftOpen] = useState(false);
  const [showDriveSync, setShowDriveSync] = useState(false);
  /**
   * C-8.70B §SET-1 — one settings panel, opened from every screen.  `category` is
   * the section it should open on (the duel's Help button asks for Controls) and
   * `context` is where it was opened from, which is what hides the save row in a
   * fight.  Neither is game state: they are view state for the panel.
   */
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsCategory, setSettingsCategory] = useState<SettingsCategory | undefined>(undefined);
  const [settingsContext, setSettingsContext] = useState<SettingsContext>('menu');
  /**
   * The one settings record.  Lefty and mute used to be App state — session-only in
   * the mute's case, and written into the profile in lefty's — and both now come
   * from here, so they survive a reload without the save being touched.
   */
  const settings = useSettings();
  const isMuted = settings.muted;
  const isLeftyMode = settings.lefty;
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [isFacebookLoading, setIsFacebookLoading] = useState(false);
  const [isAppleLoading, setIsAppleLoading] = useState(false);
  const [isMicrosoftLoading, setIsMicrosoftLoading] = useState(false);

  /**
   * Play asks every app that creates accounts for an in-app deletion path, so the
   * settings panel's Game section opens this flow — and it is view state only: the
   * deletion itself is `services/accountDeletion.ts`, driven by the dialog.
   */
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);

  /**
   * Save-safety — the New Character overwrite confirmation.  Set when the New
   * Character flow begins while a gladiator is already stored on this device: the
   * player sees what would be lost and has to arm the erase (two taps) before
   * creation starts.  `null` means nothing is pending.  View state only — no save is
   * touched by showing, arming or cancelling this dialog.
   */
  const [overwriteConfirm, setOverwriteConfirm] = useState<StoredProfileSummary | null>(null);

  /**
   * Save-safety — the stored save could not be read this boot and its original bytes
   * were quarantined rather than dropped.  The title screen says so in plain
   * language; nothing is repaired, rewritten or deleted, and the game starts on the
   * same path it takes with no save at all.
   */
  const [saveQuarantineNotice, setSaveQuarantineNotice] = useState(initialSaveQuarantineNotice);

  /**
   * Who is signed in.  The panel needs one thing from auth: whether there IS an
   * account, because a signed-in player deletes an account and a guest erases the
   * device's data instead.  Nothing here is saved; it follows Firebase's own session.
   */
  const [authUser, setAuthUser] = useState<User | null>(null);

  // START-1 — the post-Oath nudge: offered once, session-flagged, dismissible.
  const postOathNudge = usePostOathNudge();

  /**
   * THE GLADIATOR'S OATH — `null` is free roam; a mode means the Doctore's presented
   * scene owns the screen (see `utils/gladiatorOath`). It is VIEW state: the beat's own
   * write is the profile's `road.oathSworn`, and that leaves through the usual save pair
   * below, never from the beat itself.
   */
  const [oathBeatMode, setOathBeatMode] = useState<OathBeatMode | null>(null);

  /**
   * The herald's pointer, read once from the session's own scratch record and aimed
   * again on each arrival (see `utils/cityHerald`). Session-scoped by construction: it
   * names a landmark the city already has and reaches no save.
   */
  const [herald, setHerald] = useState<HeraldState>(() => readHeraldState());

  // Follow the Firebase session — the account rows' own source of truth.  It writes
  // nothing and reads no save, and it re-subscribes never (the unsubscribe is the
  // effect's cleanup).
  useEffect(() => {
    if (!settingsOpen) return;
    let active = true;
    let unsubscribe: (() => void) | undefined;
    void import('./services/googleAuth').then(({ subscribeAuthUser }) => {
      if (active) unsubscribe = subscribeAuthUser(setAuthUser);
    });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [settingsOpen]);

  // Runtime boot: title save discovery is owned by TitleBootstrap. A handed-off
  // profile must never be replaced by a second storage read or forced back to title.
  useEffect(() => {
    try { music.init(sounds.getAudioContext()); } catch { /* audio is best effort */ }
    if (initialProfile !== null || initialScreen !== 'title') return;
    const saved = loadSavedProfile();
    if (saved) setProfile(saved);
    if (wasStoredSaveQuarantined()) setSaveQuarantineNotice(true);
  }, [initialProfile, initialScreen]);


  // C-8.70B §SET-1 — the sound settings, applied to the engines on boot and on
  // every change: "All sound" reaches the effect engine AND the music, and the
  // music slider reaches the music engine's own gain.  Nothing here is stored
  // twice — the settings record is the only place the choice lives.
  useEffect(() => {
    sounds.setMuted(settings.muted);
    music.setMuted(settings.muted);
    music.setVolume(settings.musicVolume);
  }, [settings.muted, settings.musicVolume]);

  /**
   * MO-1 — the screen-motion root: two attributes on the document root, written
   * from here so no component has to render them.
   *
   * `data-motion` mirrors the player's own screen-motion choice, and
   * `index.css`'s `[data-motion="reduced"]` block is what gives that value its
   * meaning. When the record is silent (`resolveMotionAttribute` answers null) the
   * attribute is removed rather than defaulted, so the OS's `prefers-reduced-motion`
   * query governs — absence is the whole reason `screenMotion` is optional.
   *
   * `motion-paused` is the pause-on-hidden scaffolding: while the document is
   * hidden the root carries it and every motion utility freezes, the title screen's
   * own `visibilitychange` precedent taken app-wide.
   */
  // biome-ignore lint/correctness/useExhaustiveDependencies: resolveMotionAttribute reads only settings.screenMotion, which is the dependency.
  useEffect(() => {
    const root = document.documentElement;
    const motion = resolveMotionAttribute(settings);
    if (motion) root.setAttribute('data-motion', motion);
    else root.removeAttribute('data-motion');
  }, [settings.screenMotion]);

  useEffect(() => {
    const root = document.documentElement;
    const syncHiddenState = () => root.classList.toggle('motion-paused', document.hidden);
    syncHiddenState();
    document.addEventListener('visibilitychange', syncHiddenState);
    return () => document.removeEventListener('visibilitychange', syncHiddenState);
  }, []);

  // Android/WebView can suspend audio when the app is backgrounded. Pause the
  // active track immediately, then wait for a real player gesture before resuming;
  // autoplay restrictions make an automatic resume unreliable and potentially noisy.
  useEffect(() => {
    let waitingForGesture = false;

    function resumeAfterGesture() {
      if (!waitingForGesture || document.hidden) return;
      waitingForGesture = false;
      removeGestureListeners();

      // Android may suspend the shared Web Audio context separately from the
      // HTMLAudioElement. Re-arm it synchronously inside this trusted gesture
      // before retrying the current track.
      try {
        const audioContext = sounds.getAudioContext();
        if (audioContext.state !== 'running') {
          void audioContext.resume().catch(() => {});
        }
      } catch {
        // Audio remains best-effort if this WebView cannot provide Web Audio.
      }
      music.resume();
    }

    function removeGestureListeners() {
      document.removeEventListener('pointerdown', resumeAfterGesture, true);
      document.removeEventListener('keydown', resumeAfterGesture, true);
    }

    const handleVisibilityChange = () => {
      if (document.hidden) {
        music.pause();
        waitingForGesture = true;
        removeGestureListeners();
      } else if (waitingForGesture) {
        document.addEventListener('pointerdown', resumeAfterGesture, true);
        document.addEventListener('keydown', resumeAfterGesture, true);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      removeGestureListeners();
    };
  }, []);

  // Music Routing
  useEffect(() => {
    if (duelResult) {
      music.play(duelResult.didWin ? 'victory_cue' : 'defeat_cue');
    } else if (currentScreen === 'duel') {
      music.play(activeOpponent.isBoss ? 'boss_final' : 'arena_combat');
    } else if (currentScreen === 'city_3d') {
      music.play('city_explore');
    } else if (currentScreen === 'hub_2d' && activeHubTab === 'training') {
      music.play('ludus_train');
    } else if (currentScreen === 'title') {
      music.play('title_main');
    } else {
      music.stop();
    }
  }, [currentScreen, duelResult, activeOpponent, activeHubTab]);

  /**
   * C-8.70B §SET-1 — Lefty Mode is a preference now, so the toggle routes through
   * the settings module and **writes no save**: the profile the player earned is
   * never rewritten by a settings change.
   */
  const handleToggleLeftyMode = () => {
    sounds.playClick();
    updateSettings({ lefty: !settings.lefty });
  };

  /** "All sound", persisted: the effect engine and the music follow the record. */
  const handleToggleMute = () => {
    updateSettings({ muted: !settings.muted });
  };

  /** Open the settings panel: on a section, from a screen. */
  const handleOpenSettings = (category?: SettingsCategory, context: SettingsContext = 'menu') => {
    sounds.playClick();
    setSettingsCategory(category);
    setSettingsContext(context);
    setSettingsOpen(true);
  };

  /**
   * THE CITY ARRIVAL — the one way into `city_3d`, and the whole of the oath's trigger.
   * A gladiator whose road state resolves UNSWORN arrives at the Ludus Martial Yard with
   * the Doctore's oath as his first beat instead of free roam, and the herald holds its
   * pointer down for that arrival only. Everything else — every later arrival, and every
   * gladiator the save itself shows to have played before this slice — hands the pointer
   * back and walks in freely. The question is asked once, here, and every entry point
   * into the city comes through this one function.
   */
  /**
   * RG-3 — THE ROAD'S RITUALS, at the two call sites only: the duel result and city
   * entry. `evaluateRoadMilestones` compares the road before and after the event and
   * hands back the profile to save — it is the only writer of `road.milestonesSeen` —
   * together with the cries the herald should raise and whether the device panel is owed.
   */
  /**
   * STORY-3 — the herald's circus pointer, raised by the hub when the Colosseum
   * tab opens. Text only: it appends one cry to the toast's own list (and never
   * the same one twice in a row), and writes nothing to a profile.
   */
  const handleHeraldCry = (cry: string) => {
    setHeraldCries((previous) => (previous.includes(cry) ? previous : [...previous, cry]));
  };

  const evaluateRituals = (
    before: PlayerProfile,
    after: PlayerProfile,
    justFought?: OpponentConfig | null
  ): PlayerProfile => {
    const evaluation = evaluateRoadMilestones(before, after, justFought);
    if (evaluation.cries.length > 0) {
      setHeraldCries((previous) => [...previous, ...evaluation.cries]);
    }
    if (evaluation.offerDeviceChoice) setDeviceChoiceOpen(true);
    return evaluation.profile;
  };

  /**
   * FIRST SIXTY SECONDS — the ONE pointer line, raised through the EXISTING herald surface
   * (`heraldCries` → `HeraldToast`). One line, never two: a duplicate is a no-op, and
   * nothing is raised while the session is silenced. `App` is the only caller.
   */
  const raiseFirstSixtyPointer = (pointer: HeraldPointer | null) => {
    if (!pointer) return;
    setHeraldCries((previous) =>
      previous.includes(pointer.line) ? previous : [...previous, pointer.line]
    );
  };

  /**
   * FIRST SIXTY SECONDS — §6's session silence. One call shuts EVERY §5 surface for the
   * rest of the page session: the greeting, the Acta card, the pointer line and its
   * district marker. The session fact is `firstSixtySeconds.ts`'s module memory (the
   * Acta-dismissal pattern — never a profile field), and the pointer line leaves a toast
   * that may also be carrying the herald's other cries.
   */
  const silenceFirstSixty = () => {
    silenceFirstSixtyForSession();
    const line = firstSixtyPointerRef.current?.line;
    if (line) setHeraldCries((cries) => cries.filter((cry) => cry !== line));
    firstSixtyPointerRef.current = null;
    setFirstSixtyPointer(null);
    setFirstSixtyGreeting(null);
    setFirstSixtySilenced(true);
  };

  /**
   * FIRST SIXTY SECONDS — the WALK-OFF trigger, in one place so the suite can pin it:
   * leaving the city flow for a bout, one of the hub's panels or a race silences §5 for
   * the session (see `walkedOffCity` in `utils/firstSixtySeconds.ts`).
   */
  const noticeCityFlowExit = (next: 'duel' | 'hub_2d' | 'race') => {
    if (walkedOffCity(next)) silenceFirstSixty();
  };

  /**
   * FIRST SIXTY SECONDS — the city's arrival beat, in the design's ORDER and nothing more
   * (R-TIMING: beat order, not seconds):
   *   1. the greeting banner, once per session, on the first city entry — unless a
   *      PRESENTED scene owns the screen (the oath), in which case it is owed at the first
   *      free entry, exactly as the Acta card waits for `movementLocked`;
   *   2. the Acta card, which is already Phase A's own rule and mounts behind the banner;
   *   3. the pointer line + marker, raised when the banner's own fade hands over.
   * The pointer is resolved HERE, from the profile the entry was handed, so both surfaces
   * of the session speak about the same save state.
   */
  const openFirstSixty = (arrival: PlayerProfile, presented = false) => {
    if (firstSixtySilencedThisSession()) {
      firstSixtyPointerRef.current = null;
      setFirstSixtyPointer(null);
      setFirstSixtyGreeting(null);
      setFirstSixtySilenced(true);
      return;
    }
    setFirstSixtySilenced(false);
    const pointer = resolveHeraldPointer(arrival);
    firstSixtyPointerRef.current = pointer;
    setFirstSixtyPointer(pointer);
    // A presented scene owns the screen: the greeting is owed at the first free entry.
    if (presented) return;
    if (greetingShownThisSession()) {
      // Already greeted this session — the pointer is the only thing left to say, and the
      // Acta card speaks for itself.
      raiseFirstSixtyPointer(pointer);
      return;
    }
    markGreetingShown();
    setFirstSixtyGreeting(greetingFor(arrival));
  };

  const enterCity = (forProfile: PlayerProfile) => {
    // City entry is the second milestone call site. Nothing new has happened here, so
    // this records at most a stage the save already earned — never a watcher's guess.
    const arrivalProfile = evaluateRituals(forProfile, forProfile);
    if (arrivalProfile !== forProfile) {
      setProfile(arrivalProfile);
      saveProfile(arrivalProfile);
    }

    const presented = shouldPlayOathBeat(arrivalProfile);
    if (presented) {
      setHerald(suppressHeraldForEntry());
      setOathBeatMode(resolveOathBeatMode(arrivalProfile));
    } else {
      setHerald(releaseHeraldForEntry());
      setOathBeatMode(null);
    }
    // FIRST SIXTY SECONDS — the session's opening beat waits for free roam: while the oath
    // owns the screen there is nothing to sequence, so the greeting is owed at the first
    // entry the player actually walks into (see `handleOathComplete`).
    openFirstSixty(arrivalProfile, presented);
    setTimeout(() => setCurrentScreen('city_3d'), 0);
  };

  const handleContinueAdventure = () => {
    if (!profile) return;
    sounds.playClick();
    enterCity(profile);
  };

  /**
   * Save-safety — enter the New Character flow.
   *
   * A new gladiator REPLACES the one stored on this device when creation completes
   * (the write happens on completion, exactly as it always has), so when a save is
   * stored the player first confirms it: `NewCharacterOverwriteModal` names what
   * would be lost and requires a deliberate two-step arm.  With NO save stored this
   * is byte-for-byte the old behaviour — straight into creation, no added friction.
   * Every route into creation (the title's tap, and after signing in) comes through
   * here.
   */
  const beginCharacterCreation = () => {
    const stored = readStoredProfileSummary();
    if (stored) {
      setOverwriteConfirm(stored);
      return;
    }
    setCharacterCreationTransitioning(true);
    setCurrentScreen('create_character');
  };

  const handleNewCharacter = () => {
    sounds.playClick();
    beginCharacterCreation();
  };

  // "Continue with Google" — sign in, then restore a cloud save if one exists.
  // Used on both the title (sign-in) and character-creation (register) screens.
  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setIsGoogleLoading(true);
    try {
      const { googleSignIn } = await import('./services/googleAuth');
      const res = await googleSignIn();
      if (!res) return;

      const { listDriveSaves, loadProfileFromDrive } = await import('./services/googleDrive');
      const saves = await listDriveSaves();
      if (saves.length > 0) {
        if (profile || saves.length > 1) {
          // Existing local progress or multiple cloud saves: let the player
          // explicitly choose instead of silently replacing or guessing.
          setShowDriveSync(true);
        } else {
          // A single cloud save and no local progress is unambiguous.
          const cloudProfile = await loadProfileFromDrive(saves[0].id);
          setProfile(cloudProfile);
          saveProfile(cloudProfile);
          enterCity(cloudProfile);
        }
      } else {
        // No cloud save yet. If a local profile already exists, continue
        // that gladiator — don't send a returning player to character creation.
        if (profile) {
          enterCity(profile);
        } else {
          beginCharacterCreation();
        }
      }
    } catch (e) {
      console.error('[GoogleSignIn] failed:', e);
      setAuthError('Sign-in failed. Check your connection or account settings, then try again.');
    } finally {
      setIsGoogleLoading(false);
    }
  };

  // "Continue with Facebook" — sign in via Firebase Facebook auth.
  // Facebook doesn't provide Google Drive access, so after sign-in we proceed
  // like the normal tap-to-start: continue a local save or start a new gladiator.
  const handleFacebookSignIn = async () => {
    setAuthError(null);
    setIsFacebookLoading(true);
    try {
      await (await import('./services/facebookAuth')).facebookSignIn();
      if (profile) {
        enterCity(profile);
      } else {
        beginCharacterCreation();
      }
    } catch (e) {
      console.error('[FacebookSignIn] failed:', e);
      setAuthError('Sign-in failed. Check your connection or account settings, then try again.');
    } finally {
      setIsFacebookLoading(false);
    }
  };

  // "Continue with Apple" — sign in via Firebase Sign in with Apple.
  // Like Facebook, no Google Drive access; proceed with local save or new gladiator.
  const handleAppleSignIn = async () => {
    setAuthError(null);
    setIsAppleLoading(true);
    try {
      await (await import('./services/appleAuth')).appleSignIn();
      if (profile) {
        enterCity(profile);
      } else {
        beginCharacterCreation();
      }
    } catch (e) {
      console.error('[AppleSignIn] failed:', e);
      setAuthError('Sign-in failed. Check your connection or account settings, then try again.');
    } finally {
      setIsAppleLoading(false);
    }
  };

  // "Continue with Microsoft" — sign in via Firebase Microsoft auth.
  // Like Apple/Facebook, no Google Drive access; proceed with local save or new gladiator.
  const handleMicrosoftSignIn = async () => {
    setAuthError(null);
    setIsMicrosoftLoading(true);
    try {
      await (await import('./services/microsoftAuth')).microsoftSignIn();
      if (profile) {
        enterCity(profile);
      } else {
        beginCharacterCreation();
      }
    } catch (e) {
      console.error('[MicrosoftSignIn] failed:', e);
      setAuthError('Sign-in failed. Check your connection or account settings, then try again.');
    } finally {
      setIsMicrosoftLoading(false);
    }
  };

  // "Sign In with Email" — called after inline email/password auth succeeds on the title screen.
  const handleEmailSignIn = () => {
    if (profile) {
      enterCity(profile);
    } else {
      beginCharacterCreation();
    }
  };

  // Bootstrap account/settings entry points hand off here after loading the runtime.
  // biome-ignore lint/correctness/useExhaustiveDependencies: one-shot handoff; the handlers are plain functions whose identity changes every render, so depending on them would re-fire sign-in/settings.
  useEffect(() => {
    if (!initialTitleAction) return;
    if (initialTitleAction === 'settings') handleOpenSettings();
    else if (initialTitleAction === 'drive') setShowDriveSync(true);
    else if (initialTitleAction === 'google') void handleGoogleSignIn();
    else if (initialTitleAction === 'facebook') void handleFacebookSignIn();
    else if (initialTitleAction === 'apple') void handleAppleSignIn();
    else if (initialTitleAction === 'microsoft') void handleMicrosoftSignIn();
    else if (initialTitleAction === 'new-character') handleNewCharacter();
    else handleEmailSignIn();
    // This prop is a one-shot handoff from the title bootstrap.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCharacterCreated = (newProfile: PlayerProfile) => {
    setTimeout(() => {
      setCharacterCreationTransitioning(false);
      sounds.playClick();
      setProfile(newProfile);
      saveProfile(newProfile);
      // A new gladiator is unsworn, so this arrival is the oath's: the city puts him in
      // the Ludus Martial Yard and the Doctore is waiting there. Free roam begins when the
      // words are sworn, and the post-Oath nudge is offered then, not here.
      enterCity(newProfile);
    }, 0);
  };

  /**
   * The oath is over. A completed FULL oath is the beat's ONE write, and it leaves
   * through the same `setProfile` + `saveProfile` pair every other profile change uses
   * — `withOathSworn` refuses a profile that already resolves sworn, so `road.oathSworn`
   * is set exactly once, and a beat abandoned mid-line writes nothing at all. The words
   * are sworn, so the herald turns to the sand.
   */
  const handleOathComplete = (finalState: OathBeatState) => {
    setOathBeatMode(null);
    if (!oathWriteOnCompletion(finalState)) return;
    const sworn = withOathSworn(profile);
    if (sworn) {
      setProfile(sworn);
      saveProfile(sworn);
    }
    setHerald(aimHerald(HERALD_COLOSSEUM));
    // The Oath has just been sworn: offer the once-a-session save-progress nudge.
    postOathNudge.offer();
    // FIRST SIXTY SECONDS — free roam begins here, so this is the session's first real
    // entry: the greeting, the Acta card and the pointer are sequenced from this profile.
    const entryProfile = sworn ?? profile;
    if (entryProfile) openFirstSixty(entryProfile, false);
  };

  const handleEnterDuel = (
    opp: OpponentConfig,
    mode: BoutMode = DEFAULT_BOUT_MODE,
    rivalBout = false,
    trialBout = false
  ) => {
    rivalBoutRef.current = rivalBout;
    trialBoutRef.current = trialBout;
    setActiveOpponent(opp);
    // C-8.70C — the mode the card was committed on, for this bout only.
    setBoutMode(mode);
    // A ladder bout carries no restriction: the Test's rule is set by its own
    // entry, and a stale one must never judge a different fight.
    setDoctoreRestriction(null);
    // DAY/NIGHT T2 — arm this bout's ONE clock settlement. It advances nothing by itself;
    // the resolution write below consumes it.
    duelTimeSteppedRef.current = false;
    sounds.playClick();
    // FIRST SIXTY SECONDS — a bout is walking off: §5 shuts up for the session.
    noticeCityFlowExit('duel');
    setTimeout(() => setCurrentScreen('duel'), 0);
  };

  /**
   * STORY-5a — enter a DICE TRAIL bout.  It is an ordinary ladder row and an
   * ordinary duel (no boss mechanics, no special mode): the only difference is
   * the session flag, which the victory write reads to record the card won and
   * the mercy fence reads to withhold STORY-4a's offer.
   */
  const handleEnterDiceTrailBout = (opponent: OpponentConfig) => {
    diceTrailBoutRef.current = true;
    handleEnterDuel(opponent);
  };

  /**
   * STORY-5b — enter a LEGEND BOUT.  The row handed up is already the staged
   * roster row dressed in its era kit; the only addition is the session flag,
   * which the result write reads to fence the ladder's bookkeeping (R4).
   */
  const handleEnterLegendBout = (opponent: OpponentConfig) => {
    exhibitionBoutRef.current = true;
    handleEnterDuel(opponent);
  };

  /** Rival Schools — enter the dedicated challenge, not a ladder or grudge row. */
  const handleEnterRivalBout = (mode: BoutMode = DEFAULT_BOUT_MODE) => {
    handleEnterDuel(RIVAL_SCHOOL_OPPONENT, mode, true);
  };

  /** Trial of Endurance — enter the currently offered authored round. */
  const handleEnterTrialBout = (opponent: OpponentConfig, mode: BoutMode = DEFAULT_BOUT_MODE) => {
    handleEnterDuel(opponent, mode, false, true);
  };

  /**
   * STORY-2 — enter the Doctore's Test with the rule the player chose. The rule
   * rides beside the opponent (it is not a save field); the result write reads it
   * to judge the win, and the result screen clears it.
   */
  const handleEnterDoctoreTest = (
    restriction: DoctoreTestRestriction,
    mode: BoutMode = DEFAULT_BOUT_MODE,
  ) => {
    handleEnterDuel(DOCTORE_TEST_OPPONENT, mode);
    setDoctoreRestriction(restriction);
  };

  /**
   * STORY-5b — the Librarian chain's three triggers, each ONE identity-stable
   * write through the same `setProfile` + `saveProfile` pair every profile change
   * uses. A repeat read, a second visit or a click while nothing applies returns
   * the caller's own profile, so nothing is saved twice.
   */
  const handleViewCodex = () => {
    if (!profile) return;
    const read = withCodexRead(profile);
    if (read === profile) return;
    setProfile(read);
    saveProfile(read);
  };

  /** Chapter 3 — the Road page visibly records the player's own name. */
  const handleViewRoad = () => {
    if (!profile || profile.story?.librarySeen === true) return;
    const read = { ...profile, story: { ...(profile.story ?? {}), librarySeen: true } };
    setProfile(read);
    saveProfile(read);
  };

  /**
     * ACADEMY-INTERIOR — open the Codex from the trophy room's "Study" station:
        * the library rack on its Codex page. App owns the rack's page (see the
        
         * libraryPage state), so this is a set + a tab open, not a second Codex.
              */
    const handleOpenCodex = () => {
          setLibraryPage('codex');
          handleOpenHubTab('library');
    };
   const handleReturnToLibrarian = () => {
    if (!profile) return;
    const closed = withLibrarianChainClosed(profile);
    if (closed === profile) return;
    setProfile(closed);
    saveProfile(closed);
  };

  const handleReadLegendFragment = (fragmentId: string) => {
    if (!profile) return;
    const read = withFragmentFound(profile, fragmentId);
    if (read === profile) return;
    setProfile(read);
    saveProfile(read);
  };

  /**
   * Phase C-8.70B Stage 1, Slice 1 — enter the race from the East Circus
   * District's pre-race panel.  `pose` is the city position and facing the
   * player has to be returned to when the race is over; it is held in memory for
   * the length of the race and nothing here reads or writes a save.
   *
   * LADDER-1B: the handoff also carries the selected rung (from the panel's
   * picker), held in memory alongside the return pose for the race scene's
   * mount. Session-only — never written to a save.
   */
  const handleStartRace = (pose: CityExitPose, rung: RaceRungId) => {
    setCityReturnPose(pose);
    setRaceRung(rung);
    // FIRST SIXTY SECONDS — the Circus is walking off too: §5 shuts up for the session.
    noticeCityFlowExit('race');
    setTimeout(() => setCurrentScreen('race'), 0);
  };

  /**
   * A validated finish settles best time, career record and (when eligible)
   * the day's completion purse in one save transaction. Abort never calls it.
   * LADDER-1E — `elapsedMs` arrives NORMALIZED (the scene subtracts the
   * measured formation gap before calling); `rungId` and `finishPlace` are
   * threaded through to the per-rung results write.
   */
  const handleRecordRaceCompletion = (
    teamSize: ChariotTeamSize,
    elapsedMs: number,
    outcome: RaceCompletionOutcome,
    rungId: RaceRungId,
    finishPlace: number | null,
  ): RaceCompletionResult | null => {
    const current = profileRef.current ?? profile;
    if (!current) return null;
    const result = settleRaceCompletion(current, teamSize, elapsedMs, outcome, resolveTimeState(current).day, rungId, finishPlace);
    if (!result.ok) return null;
    // KEEPER-ERRANDS — Stablemaster/Faber race steps ride this settlement.
    const loadout = resolveChariotLoadout(result.profile);
    const fittedNonStock = Object.values(loadout.equipped).some(
      (id) => !id.endsWith('_stock') && id !== 'wheels_standard'
    );
    const keeperProfile = applyKeeperEvent(result.profile, {
      kind: 'race',
      won: outcome === 'victory',
      teamSize,
      fittedNonStock,
    });
    if (!saveProfile(keeperProfile)) return null;
    profileRef.current = keeperProfile;
    setProfile(keeperProfile);
    return result;
  };

  /**
   * Leave the race — aborting or returning after the finish screen. Aborting does not
   * record a time; a completed lap's best time was settled at the finish transition.
   */
  const handleExitRace = () => {
    setTimeout(() => {
        if (profile) enterCity(profile);
        else setCurrentScreen('city_3d');
    }, 0);
  };

  const handleOpenHubTab = (
    tab: 'tournament' | 'training' | 'shop' | 'gear' | 'stats' | 'library' | 'trainees',
    gearSubview?: GearView,
    shopStorefront?: StorefrontId
  ) => {
    /**
     * STORY-5b — the WebGL fallback is the ONE way out of a duel without a
     * result, and it lands here. A bout that never reached its result still owns a
     * session flag, so the flag is dropped with the bout: returning to the hub can
     * never leave an exhibition's fence armed on the NEXT duel.
     */
    exhibitionBoutRef.current = false;
    rivalBoutRef.current = false;
    trialBoutRef.current = false;
    trialResultPendingRef.current = false;
    setActiveHubTab(tab);
    if (tab === 'gear') setGearView(gearSubview ?? 'armory');
    if (tab === 'shop') setShopId(shopStorefront ?? 'market');
    // FIRST SIXTY SECONDS — a hub panel is walking off: §5 shuts up for the session.
    noticeCityFlowExit('hub_2d');
    setTimeout(() => setCurrentScreen('hub_2d'), 0);
  };

  const handleUpdateProfile = (updated: PlayerProfile) => {
    setProfile(updated);
    saveProfile(updated);
  };

  /**
   * CL-2 — the one place the coach-mark `seen` field is written.  `markSeen` is pure
   * and returns the SAME profile when the card is already recorded, so a repeated or
   * stale call neither re-renders nor reaches `saveProfile`.
   */
  const handleMarkCardSeen = (id: string) => {
    const marked = markSeen(profile, id);
    if (!marked || marked === profile) return;
    setProfile(marked);
    saveProfile(marked);
  };

  /**
   * K1 — the one place `seenKeepers` is written.  `recordKeeperVisit` is pure and
   * returns the SAME profile for a keeper already met (and for an id the registry
   * does not know), so a repeat visit or a stale call neither re-renders nor
   * reaches `saveProfile`: only a real first visit is persisted, and only this
   * field changes.
   */
  const handleRecordKeeperVisit = (keeperId: string) => {
    const seen = recordKeeperVisit(profile, keeperId);
    if (!seen) return;
    // KEEPER-ERRANDS — the same counter-open is a familiarity visit (throttled
    // to once per exertion day inside applyKeeperEvent), in the SAME save.
    const visited = applyKeeperEvent(seen, { kind: 'visit', keeperId });
    if (visited === profile) return;
    setProfile(visited);
    saveProfile(visited);
  };

  /** Living City L11 — record only a first meeting; repeat selections save nothing. */
  const handleVisitorEncounter = (visitorId: string) => {
    const result = recordVisitorEncounter(profile, visitorId);
    if (!result.ok || !result.recorded) return;
    setProfile(result.profile);
    saveProfile(result.profile);
  };

  /** Living City L12 — the purchase helper rechecks today's offer and owns all trade rules. */
  const handleVisitorPurchase = (visitorId: string): VisitorPurchaseResult => {
    const result = purchaseVisitorOffer(profile, visitorId);
    if (!result.ok) return result;
    setProfile(result.profile);
    saveProfile(result.profile);
    return result;
  };

  /**
   * A5 — the CODEX's City page: a hub location's FIRST interaction records its id
   * in `records.codexLocations`.  `withCodexLocation` is identity-stable for an
   * unknown id, a malformed save or an already-recorded visit, so a repeat visit
   * (or a stale click) never reaches `saveProfile` — no save spam, pinned by suite.
   */
  const handleVisitLocation = (locationId: string) => {
    if (!profile) return;
    // LUDI PHASE A — the city's visit seam is one of the calendar's three: the location id
    // is the visit deed's whole evidence. The settlement records the place in the day's list
    // and pays the deed only when it is the ONE district today's Acta asks for. Both helpers
    // are identity-stable, so a repeat visit to the same place still saves nothing.
    const visited = withCodexLocation(profile, locationId);
    // Chapter 6's original evidence is the player's actual visit to the
    // Northern Fortress summit approach — not a generic city visit or race.
    const milestone = locationId === 'northern_fortress' && visited.story?.summitSeen !== true
      ? { ...visited, story: { ...(visited.story ?? {}), summitSeen: true } }
      : visited;
    const ludi = settleLudiDeeds(milestone, { locationId });
    if (ludi.profile === profile) return;
    setProfile(ludi.profile);
    saveProfile(ludi.profile);
  };

  /**
   * Phase SHOP-2 — the hub's own navigation row.  Choosing the Bazaar & Forge
   * tab from the hub always means the open market; a city building's own
   * storefront only ever arrives through `handleOpenHubTab`.
   */
  const handleHubTabChange = (
    tab: 'tournament' | 'training' | 'shop' | 'gear' | 'stats' | 'library' | 'trainees'
  ) => {
    setActiveHubTab(tab);
    if (tab === 'shop') setShopId('market');
  };

  /**
   * Phase C-8.66B — buy a chariot part, in the currency its catalogue row
   * declares (gold for every shipped part; fame for the P-BANNER Triumph banner
   * set).  `purchaseChariotPart` is pure and re-checks every rule (ownership,
   * price, currency balance, unknown id), so a rejected buy leaves the profile —
   * both balances included — exactly as it was and never reaches `saveProfile`.
   */
  const handleBuyChariotPart = (partId: string) => {
    const result = purchaseChariotPart(profile, partId);
    if (!result.ok) return;
    const keeperProfile = applyKeeperEvent(result.profile, { kind: 'chariotPartBuy', partId });
    setProfile(keeperProfile);
    saveProfile(keeperProfile);
  };

  /** Equip an owned chariot part — never deducts gold. */
  const handleEquipChariotPart = (partId: string) => {
    const result = equipChariotPart(profile, partId);
    if (!result.ok) return;
    const slot = getChariotPart(partId)?.slot ?? '';
    const keeperProfile = applyKeeperEvent(result.profile, {
      kind: 'chariotPartEquip',
      partId,
      slot,
    });
    setProfile(keeperProfile);
    saveProfile(keeperProfile);
  };

  /**
   * DAY/NIGHT T2 — THE DAY-BOUNDARY SEAM, and the one place a rollover is detected.
   *
   * Every advance in this file hands its composed profile through here before it is saved.
   * When the step crossed a boundary (night → dawn, so the resolved `day` changed) the
   * rollover fires ONCE with the new day and applies this slice's effects: the sleep veil +
   * day banner in the city, and the training-session refresh (Dies Quietus granting the
   * rotation's extra session). Nothing expires, nothing is owed, and no injury is touched —
   * injuries count down in fights only.
   *
   * The Acta / deed systems are NOT built in this slice: they hang off this seam when they
   * arrive, through `dayRolledTo` and the day it answers.
   */
  const onDayRollover = (before: PlayerProfile, advanced: PlayerProfile): PlayerProfile => {
    const rolledTo = dayRolledTo(before, advanced);
    if (rolledTo === null) {
      const traineesRes = processTraineesDayAdvance(advanced);
      if (traineesRes.reports.length > 0) {
        setHeraldCries((prev) => [...prev, ...traineesRes.reports]);
      }
      return traineesRes.profile;
    }
    setDayBanner({ day: rolledTo, text: dayBannerText(rolledTo) });
    // LUDI PHASE A — the new day's Acta in the SAME save: the day's deeds and visit count
    // are cleared and the fame baseline is re-based on the fame the gladiator wakes with,
    // while Favour and the shared Laurel total persist. This save is also the one that
    // makes the next settlement write against the new day.
    const rolledAdvanced = applyLudiRollover(applyDayRollover(advanced, rolledTo), rolledTo);
    const traineesRes = processTraineesDayAdvance(rolledAdvanced);
    if (traineesRes.reports.length > 0) {
      setHeraldCries((prev) => [...prev, ...traineesRes.reports]);
    }
    return traineesRes.profile;
  };

  const handleMatchComplete = (stats: DuelStatistics, didWin: boolean) => {
    if (!profile) return;

    /**
     * STORY-2 — the chapter-one beats read the duel ONCE, here, before the write:
     * a fresh profile's FIRST attempt at the novice bout gets the Doctore's
     * reading of it (win or lose — a loss costs nothing and ends nothing), and a
     * Test bout that was won is judged against the rule the player chose. The
     * pass itself is written below, in the same update that records the duel.
     */
    const storyLines: string[] = [];
    if (isNoviceBoutOpponent(activeOpponent) && isNoviceBoutDue(profile)) {
      storyLines.push(doctoreAttemptLine(didWin));
    }
    const testWon =
      didWin &&
      isDoctoreTestOpponent(activeOpponent) &&
      doctoreRestriction !== null &&
      meetsDoctoreRestriction(doctoreRestriction, stats);
    if (isDoctoreTestOpponent(activeOpponent) && didWin && doctoreRestriction) {
      storyLines.push(doctoreTestResultLine(doctoreRestriction, stats));
    }

    /**
     * S4 — INJURIES: one rule, resolved ONCE in this transaction, for a win and a
     * loss alike.  The helper returns the profile this write is composed from plus
     * what the result screen should say.  Nothing else in the game inflicts,
     * decrements or clears an injury — duels are the only thing that touches it,
     * and a race never does.
     */
    /**
     * STORY-5b — Director ruling R4: is this bout an EXHIBITION (or the echo)?
     * The flag is set at the Legend Bouts entrance and consumed at the end of this
     * result, so it can never leak onto a later bout. Read once, here, because
     * every fenced branch below consults the same decision.
     */
    const exhibition = exhibitionBoutRef.current;
    const rivalBout = rivalBoutRef.current && isRivalSchoolOpponent(activeOpponent);
    const trialBout = trialBoutRef.current && isTrialOfEnduranceOpponent(activeOpponent);

    const { profile: afterInjury, event: injuryEvent } = resolveInjuryAfterDuel(profile, didWin);

    // BET-1 — Fortuna's Omen is cut, so no shrine effect settles here: the
    // duel's own numbers are the result's numbers, and the result screen and
    // the save cannot disagree.
    const resultStats: DuelStatistics = stats;

    /**
     * STORY-4b — the bounty board's answer to this bout, decided ONCE here from the
     * record the bout was fought with: a rung's clear (paid in the same victory
     * write below), a rung's miss (the standard purse only — R4), or the Deserter's
     * final (paid at the capture-or-kill answer, so nothing is paid here).
     */
    // STORY-5b — R4: an exhibition is not a posting, so no bounty is read for it.
    const bounty: BountyVictory = exhibition
      ? { kind: 'none', clearedRungId: null, gold: 0, fame: 0, line: '' }
      : resolveBountyVictory(profile, activeOpponent, stats, didWin);

    /** CH-5 — what this victory unlocked, decided at the write and told to the result. */
    let palmaEarned: string[] | undefined;

    // Decide whether the gold leg can be represented before any victory reward
    // progression is applied. A refusal is not a combat defeat.
    const goldSettlement = didWin
      ? settleDuelGold(profile.gold, resultStats.goldEarned, bounty.gold)
      : null;
    const fameSettlement = didWin
      ? settleDuelFame(profile.fame, resultStats.fameEarned, bounty.fame)
      : null;
    const rewardSettlementAccepted =
      !didWin || (goldSettlement?.ok === true && fameSettlement?.ok === true);

    const rankBefore = deriveRank(profile);
    let levelsGained = 0;
    let statPointsGained = 0;
    let tierUnlocked = false;
    let newTier = profile.currentTier;

    let settledProfile: PlayerProfile;

    if (didWin && rewardSettlementAccepted) {
      // STORY-4b — a CLEARED posting pays its full bounty in this same write; a
      // victory that missed the printed rule adds nothing (the duel's own purse
      // above is already the standard one).
      const nextGold = goldSettlement?.ok ? goldSettlement.balance : profile.gold;
      const nextFame = fameSettlement?.ok ? fameSettlement.balance : profile.fame;
      const xpProgression = resolveXpProgression({
        level: profile.level,
        xp: profile.xp,
        xpToNextLevel: profile.xpToNextLevel,
        unspentStatPoints: profile.unspentStatPoints,
        xpEarned: stats.xpEarned,
      });
      const nextXp = xpProgression.xp;
      const nextLevel = xpProgression.levelAfter;
      const nextXpToNext = xpProgression.xpToNextLevel;
      const nextUnspentPoints = xpProgression.unspentStatPoints;
      levelsGained = xpProgression.levelsGained;
      statPointsGained = xpProgression.statPointsGained;

      // PHASE2-FATE — one draft per newly crossed level, queued in this same
      // write. The resolver's own floor (`lastDraftedLevel`) means an old save
      // never receives retroactive drafts; a level whose draft cannot form
      // (fewer than three eligible cards) simply has no draft. Wins only —
      // XP is awarded only on victory, so a loss never reaches this branch.
      const fateState = queueFateLevelUps(
        profile.records?.fate,
        profile.level,
        nextLevel,
        profile.name || 'Spartacus',
      );

      // C-8.70C — a GRUDGE BOUT is a GENERATED rematch row, not a roster id: its
      // victory settles the grudge and records no new felled id. A standard
      // victory keeps the shipped rule exactly.
      const isGrudge = isGrudgeBout(activeOpponent);
      /**
       * STORY-5b — R4: an exhibition win records NO felled id. The staged row is an
       * ordinary ladder row, so appending it would corrupt first-defeat semantics
       * (the Librarian chain's step 2 and STORY-4a's mercy both read that record)
       * and the Codex's faced-states. The purse and the time advance are kept.
       */
      const defeated = exhibition || rivalBout || trialBout
        ? profile.defeatedOpponentIds
        : isGrudge
        ? profile.defeatedOpponentIds
        : profile.defeatedOpponentIds.includes(activeOpponent.id)
        ? profile.defeatedOpponentIds
        : [...profile.defeatedOpponentIds, activeOpponent.id];

      // C-8.70C — the grudge record rides this same write: the FIRST victory over
      // a regular opponent records the mix's dominant class, any standard victory
      // at a grudge's tier re-opens that tier's closed grudges, and a grudge
      // victory settles it. All three helpers are pure and return the profile
      // unchanged when nothing applies.
      // STORY-5b — R4: an exhibition generates no grudge and records no studied
      // mix, so the row is left unrecorded in the grudge ledger.
      const grudgeProfile = exhibition || rivalBout || trialBout
        ? afterInjury
        : isGrudge
        ? settleGrudge(afterInjury, activeOpponent)
        : recordStandardVictory(
            afterInjury,
            activeOpponent,
            stats.dominantOffensiveClass ?? 'even'
          );

      // The tier moves only on a boss's FIRST defeat — the boss's id newly entering
      // `defeatedOpponentIds` in this write. A rematch pays its rewards exactly as it
      // always did, but it proves nothing new, so it never opens the next tier (see
      // `utils/tierAdvancement.ts`: one boss could otherwise carry a gladiator through
      // tiers whose champions were never faced).
      // STORY-5b — R4: an exhibition opens no tier (and no boss id entered the
      // record to open one anyway).
      const tierAfterVictory = exhibition || rivalBout || trialBout
        ? { currentTier: profile.currentTier, firstDefeat: false, advanced: false }
        : resolveVictoryTier({
            currentTier: profile.currentTier,
            opponent: activeOpponent,
            defeatedOpponentIds: profile.defeatedOpponentIds,
          });
      tierUnlocked = tierAfterVictory.advanced;
      newTier = tierAfterVictory.currentTier;

      const updatedProfile: PlayerProfile = {
        ...grudgeProfile,
        gold: nextGold,
        fame: nextFame,
        xp: nextXp,
        level: nextLevel,
        xpToNextLevel: nextXpToNext,
        unspentStatPoints: nextUnspentPoints,
        currentTier: tierAfterVictory.currentTier,
        defeatedOpponentIds: defeated,
        // FIX-A — the kill count rides this same write: `nextBossKills` reads the record
        // being saved, so it can only rise for a boss whose id is newly entering it.
        bossKills: exhibition || rivalBout || trialBout
          ? profile.bossKills
          : nextBossKills(profile, { defeatedOpponentIds: defeated }, activeOpponent),
        // STORY-2 — the Doctore's Test's pass rides THIS write: the id enters
        // `defeatedOpponentIds` through the ordinary victory above and the flag
        // records that the win met the chosen restriction. Both pieces of the
        // campaign gate's evidence therefore land together or not at all, and the
        // flag lives inside the existing lazy `story` object (no new top-level
        // field).
        ...(testWon
          ? { story: { ...(profile.story ?? {}), doctoreTestPassed: true } }
          : {}),
        // PHASE2-FATE — the queued drafts ride this same write, and only when
        // the win gained a level: a level-less win leaves `records` exactly as
        // it was, and the state lives lazily under `records.fate` (§J stays 29).
        ...(levelsGained > 0
          ? { records: { ...(grudgeProfile.records ?? {}), fate: fateState } }
          : {}),
        // STORY-5b — R4: an exhibition is not a fight in the city's book, so it
        // advances neither counter and earns no triumph evaluation. KEPT: the
        // purse (gold / fame / xp / level), the crowd's own peak record, and the
        // duel's one time advance below.
        fightsWon: exhibition ? profile.fightsWon : profile.fightsWon + 1,
        peakCrowdHypeOverall: Math.max(profile.peakCrowdHypeOverall, stats.crowdHypePeak),
      };

      /**
       * CH-5 — THE EARN CHECKS, inside the victory write.  They read the profile
       * this same write is about to save (gold, fame, xp, the tier, the felled
       * ids, `fightsWon` and the hype peak are all already on it), and the helper
       * appends only ids the save does not already carry — so re-winning a fight
       * can never duplicate an unlock.  Unlocking is never equipping.
       */
      const earned = applyPalmaEarns(updatedProfile);
      palmaEarned = earned.earned.map((palma) => palma.id);

      // The just-fought opponent is what names the boss cry — first defeat or rematch.
      settledProfile = evaluateRituals(profile, earned.profile, activeOpponent);
      // STORY-4b — the rung's CLEAR rides the same write, inside the existing
      // `story` object (no new top-level field; §J stays at twenty-one).
      if (bounty.clearedRungId) {
        settledProfile = withRungCleared(settledProfile, bounty.clearedRungId);
      }
    } else if (!didWin) {
      // A genuine defeat follows the ordinary loss path.
      const grudgeProfile = isGrudgeBout(activeOpponent)
        ? closeGrudge(afterInjury, activeOpponent)
        : afterInjury;
      const updatedProfile: PlayerProfile = {
        ...grudgeProfile,
        fightsLost: exhibition ? profile.fightsLost : profile.fightsLost + 1,
        peakCrowdHypeOverall: Math.max(profile.peakCrowdHypeOverall, stats.crowdHypePeak),
      };
      settledProfile = evaluateRituals(profile, updatedProfile);
    } else {
      // The fight was won, but its reward transaction was refused. Preserve
      // combat history, injury, and crowd record without granting progression.
      settledProfile = {
        ...afterInjury,
        fightsWon: exhibition ? profile.fightsWon : profile.fightsWon + 1,
        peakCrowdHypeOverall: Math.max(profile.peakCrowdHypeOverall, stats.crowdHypePeak),
      };
      storyLines.push('Victory recorded; rewards withheld because the purse could not be settled safely.');
    }

    /**
     * Trial of Endurance — each accepted round is written into the same result
     * transaction as its ordinary purse. Only the expected authored round can
     * advance; losses restart the series and only the third accepted win sets trialDone.
     */
    if (trialBout) {
      const trialSettled = settleTrialOfEnduranceRound(
        settledProfile,
        activeOpponent,
        didWin,
        rewardSettlementAccepted,
        stats,
        { exhibition, grudge: isGrudgeBout(activeOpponent) }
      );
      if (trialSettled !== settledProfile) {
        settledProfile = trialSettled;
        const trialProgress = trialSettled.story?.trialOfEndurance;
        storyLines.push(
          trialProgress?.completed
            ? 'The Trial of Endurance is complete. The Northern Trial is recorded among your victories.'
            : didWin
              ? 'Round secured. Return to the Tournament board when you are ready for the next test.'
              : 'The Trial is lost. Your next attempt will begin again at the first round.'
        );
      }
    }

    /**
     * Rival Schools — the challenge ledger is written inside this same result
     * transaction. A confirmed withdrawal is a loss; rejected victory rewards,
     * technical exits, exhibitions and grudges do not create rival evidence.
     */
    if (rivalBout) {
      const rivalSettled = settleRivalSchoolBout(
        settledProfile,
        activeOpponent,
        didWin,
        rewardSettlementAccepted,
        stats,
        { exhibition, grudge: isGrudgeBout(activeOpponent) }
      );
      if (rivalSettled !== settledProfile) {
        settledProfile = rivalSettled;
        storyLines.push(
          didWin
            ? 'The rival champion has fallen. Your school’s name is carried into the Colosseum record.'
            : stats.outcome === 'withdrawn'
              ? 'You yielded the bout. The rival leads the record, but the challenge remains open for a rematch.'
              : 'The rival champion has taken this bout. The challenge remains open; you may return to answer it.'
        );
      }
    }

    /**
     * BRACKET-1 — the tournament bracket's own W/L record, written in the same
     * result transaction as the duel's ordinary purse. Ladder bouts only: the
     * same `exhibition || rivalBout || trialBout` fence as the tier rule, so a
     * feature bout, a grudge bout, a trial bout, a rival bout or an exhibition
     * never tallies against a ladder wave. A refused victory tallies nothing
     * (the helper returns the profile unchanged); a loss tallies losses +
     * attempts on the wave — and nothing else, never a tier, a rank or a gate.
     */
    if (!exhibition && !rivalBout && !trialBout) {
      const bracketWave = waveForOpponent(activeOpponent);
      if (bracketWave !== null) {
        const bracketSettled = resolveBracketAfterDuel(settledProfile, {
          wave: bracketWave,
          won: didWin,
          rewardSettlementAccepted,
        });
        if (bracketSettled !== settledProfile) settledProfile = bracketSettled;
      }
    }

    /**
     * STORY-5b — THE ECHO'S FIRST VICTORY. The echo bout is the ONLY bout that
     * writes `story.echoWon`: the reveal line is owed once, and it is spoken in
     * the SAME save as the victory that earned it. `echoRevealOwed` already
     * requires all three fragments, so this can never fire early, and
     * `withEchoWon` is identity-stable — a re-fight writes nothing and says
     * nothing.
     */
    const echoBout = activeOpponent.id === LEGEND_ECHO_BOUT.opponentId;
    const echoOwed = didWin && rewardSettlementAccepted && echoBout && echoRevealOwed(profile);
    if (echoOwed) {
      settledProfile = withEchoWon(settledProfile);
      storyLines.push(ECHO_FIRST_VICTORY_LINE);
    }

    /**
     * DAY/NIGHT T2 — THE DUEL'S ONE ADVANCE. A duel that reached a result advances the
     * clock one phase, win or lose, and it does so HERE, inside the single resolution
     * transaction, so no render, no panel and no entry path can advance anything. The
     * bout's session flag is consumed by `settleDuelClock`, which is what makes a second
     * call into this path unable to walk the clock twice; the rollover seam then fires at
     * most once. This is still the ONE write of the result: one `saveProfile`.
     */
    const clock = settleDuelClock(settledProfile, duelTimeSteppedRef.current);
    duelTimeSteppedRef.current = clock.stepped;
    const timedProfile = onDayRollover(profile, clock.profile);

    /**
     * A8 — THE ONE SHIPPED TRIUMPH CALL SITE (A8 — Director ruling R5/R6).
     *
     * Evaluation happens at a RESULT SCREEN and nowhere else: never on Library
     * open, never from a watcher. The race result's site is DEFERRED (R6 — no
     * profile-writing race seam exists, and every Circus triumph is dormant).
     *
     * The transient reading is this duel's own, unchanged from `DuelStatistics`:
     * `lowestHealthFraction` (STORY-4b) and the crowd's peak hype. `won` rides
     * with them because "Missio Denied" is a VICTORY at 10% health or less — a
     * defeat also ends at 0% and must not earn it.
     *
     * The awards — the peak-gold record, the earned ids, the one-time fame grants
     * and the earned titles — are composed into the SAME profile, so this stays
     * the duel's one `saveProfile`. Counter-based triumphs therefore catch up HERE
     * (the counters persist); transient moments earned before this slice are not
     * retro-credited, which is the design's rule, not a bug.
     */
    const duelTriumphStats: DuelTriumphStats = {
      won: didWin,
      lowestHealthFraction: resultStats.lowestHealthFraction,
      crowdHypePeak: resultStats.crowdHypePeak,
    };
    /**
     * STORY-5a — the trail's own record, in the SAME save as the victory: a card's
     * bout being WON is what unlocks the next card, and the ordinary victory write
     * cannot know the bout was the trail's (the row is an ordinary ladder row).
     * The helper is identity-stable, so the chain's bout, a re-fight and a win on
     * a row the board has moved past all write nothing.
     */
    const trailProfile =
      diceTrailBoutRef.current && didWin && rewardSettlementAccepted
        ? withDiceTrailVictory(timedProfile, activeOpponent.id)
        : timedProfile;
    /**
     * LUDI PHASE A — THE DUEL RESULT'S OWN SETTLEMENT. The two combat deeds ("take a
     * victory", "win above 40 hype") and the day's 100-fame deed are decided HERE, from the
     * profile this transaction has just composed (the purse and any bounty are on it), and
     * the deeds' fame/gold and the day's Laurel ride the SAME save. The settlement is ONE
     * non-recursive pass: the fame it pays can never satisfy another deed in this
     * transaction, and the ids it records make a repeat call pay nothing. An exhibition is
     * still a bout the Acta counts — it is a victory on the sand like any other.
     */
    const ludi: LudiSettlement = rewardSettlementAccepted ? settleLudiDeeds(trailProfile, {
      won: didWin,
      crowdHypePeak: resultStats.crowdHypePeak,
      atDuelResult: true,
    }) : { profile: trailProfile, completed: [], laurelEarned: false, favourEarned: 0 };
    // STORY-5b — R4: an exhibition is judged by no herald, so no triumph is
    // evaluated for it and no praise is raised. The profile written is the same
    // one this transaction composed; nothing is skipped but the evaluation.
    const awards: TriumphAwardOutcome = exhibition || !rewardSettlementAccepted
      ? { profile: ludi.profile, earned: [], titles: [] }
      : applyTriumphAwards(ludi.profile, duelTriumphStats);
    // KEEPER-ERRANDS — Medica/Smith/Doctore/Host/Priest duel steps ride the
    // duel's one save. Injury is read from the PRE-duel profile (the bout was
    // fought hurt or it was not); exhibition bouts still count as duels fought.
    const keeperProfile = applyKeeperEvent(awards.profile, {
      kind: 'duel',
      won: didWin,
      injuredBefore: !!profile.injury && profile.injury.fightsRemaining > 0,
      weaponTemper: resolveTemperLevel(profile, profile.equipped.weapon.id),
      doctoreTestPassed: awards.profile.story?.doctoreTestPassed === true,
      lostToBoss: !didWin && activeOpponent.isBoss === true,
    });
    setProfile(keeperProfile);
    saveProfile(keeperProfile);

    // The herald reads what the scribes just recorded, in the city after the
    // result — the same toast STORY-4a's lines and STORY-3's pointer use.
    if (awards.earned.length > 0) {
      const lines = awards.earned.map(
        (triumph) => `The scribes record a new triumph: ${triumph.name}`
      );
      setHeraldCries((previous) => [...previous, ...lines]);
    }

    /**
     * STORY-4a — MERCY OR GLORY (Pitch A9, duel form only).  The offer is asked
     * ONCE, here, from the record the bout was FOUGHT with: the rival fence, the
     * first-defeat rule, the spared map and Chapter 3 (R4-R7 in `mercyBouts.ts`).
     * R6's stated consequence — Chapter 3 is unreachable until Stage 2 lands its
     * race-results write, so this is DORMANT and tested, not broken.
     */
    /**
     * STORY-5a — the fence: a trail bout is fought at Aelia's asking, not in the
     * arena's book, so STORY-4a's Spare/Finish is never offered on one (four of
     * the five staged rows ARE mercy-eligible regulars when fought normally, so
     * this is load-bearing, not decoration).
     */
    // STORY-5b — R4: an exhibition is not in the arena's book either, so
    // STORY-4a's Spare/Finish is never offered on one — the same fence the
    // trail's bouts use (`mercyOfferForDuel` answers null for a staged bout).
    const mercy = rewardSettlementAccepted
      ? mercyOfferForDuel(profile, activeOpponent, didWin, diceTrailBoutRef.current || exhibition || rivalBout || trialBout)
      : null;
    mercyWrittenRef.current = null;
    deserterWrittenRef.current = false;
    // The entrance flag is consumed by this result: it can never leak onto a
    // later bout entered from the tournament, the board or a door.
    diceTrailBoutRef.current = false;
    exhibitionBoutRef.current = false;
    rivalBoutRef.current = false;
    trialResultPendingRef.current = trialBout;
    trialBoutRef.current = false;

    const rankAfter = deriveRank(awards.profile);
    const progression: DuelProgressionSummary = {
      levelBefore: profile.level,
      levelAfter: awards.profile.level,
      levelsGained,
      statPointsGained,
      unspentStatPointsAfter: awards.profile.unspentStatPoints,
      tierUnlocked,
      newTier,
      rankBefore,
      rankAfter,
      rankPromoted: RANK_INDEX[rankAfter] > RANK_INDEX[rankBefore],
    };

    const displayedStats: DuelStatistics = didWin && !rewardSettlementAccepted
      ? { ...stats, goldEarned: 0, fameEarned: 0, xpEarned: 0 }
      : resultStats;
    setDuelResult({
      didWin,
      // The settled numbers, so the result screen and the save cannot disagree.
      stats: displayedStats,
      storyLines,
      injuryEvent,
      injury: afterInjury.injury ?? null,
      progression,
      ...(palmaEarned && palmaEarned.length > 0 ? { palmaEarned } : {}),
      // STORY-4a — the offer carries the duel's FINAL fame (post mode / crowd,
      // in C-C's order), which is the basis Finish's R1 rule reads.
      ...(mercy ? { mercy: { ...mercy, finalFame: resultStats.fameEarned } } : {}),
      // STORY-4b — the board's own line for this bout (the clear, the miss, or the
      // final's question), so the result screen and the save cannot disagree.
      ...(rewardSettlementAccepted && bounty.kind !== 'none'
        ? {
            bounty: {
              kind: bounty.kind,
              line: bounty.line,
              gold: bounty.gold,
              fame: bounty.fame,
              capturedGold: BOUNTY_FINAL.capturedGold,
              capturedFame: BOUNTY_FINAL.capturedFame,
              takenGold: BOUNTY_FINAL.takenGold,
              takenFame: BOUNTY_FINAL.takenFame,
            },
          }
        : {}),
    });
  };

  const handleDuelResultDismiss = () => {
    setDuelResult(null);
    openFateDraftIfPending();
    setTimeout(() => {
        // The Test's rule judged one duel; it does not outlive it.
        setDoctoreRestriction(null);
        if (trialResultPendingRef.current) {
          trialResultPendingRef.current = false;
          setActiveHubTab('tournament');
          setCurrentScreen('hub_2d');
          return;
        }
        if (profile) enterCity(profile);
        else setCurrentScreen('city_3d');
    }, 0);
  };

  const handleDuelResultContinueToHub = (
    tab: 'tournament' | 'training' | 'shop' | 'gear' | 'stats'
  ) => {
    setDuelResult(null);
    setDoctoreRestriction(null);
    openFateDraftIfPending();
    handleOpenHubTab(tab);
  };

  /**
   * PHASE2-FATE — THE LEVEL-UP DRAFT, opened at the result's dismiss.
   *
   * A queued draft opens on the return to the hub, whichever way the result
   * modal is dismissed: the plain Continue AND the secondary "Spend Stat
   * Points / Next Bout" CTA both dismiss it, and the draft is blocking, so
   * wiring only one exit would let a level-up be silently skipped. The check
   * reads the saved profile, so a draft still owed from an earlier win (or a
   * reload) opens at the next dismiss too — the draft is owed until chosen.
   *
   * These two handlers live AFTER the result's dismiss handlers on purpose:
   * the one-write suites slice the result transaction as the span from
   * `handleMatchComplete` to `handleDuelResultDismiss`, and the chariot
   * suite slices `handleBuyChariotPart` to `handleMatchComplete` and forbids
   * the word "gold" there — so the choice handler, which pays gold and
   * saves, can live in neither span.
   */
  const openFateDraftIfPending = () => {
    if (profile && resolveFateState(profile.records?.fate).pendingDrafts.length > 0) {
      setFateDraftOpen(true);
    }
  };

  /**
   * PHASE2-FATE — THE CHOICE, written exactly once.
   *
   * The resolver accepts only a card in the first pending draft: an invalid
   * or replayed tap returns null and this handler does nothing — no save, no
   * gold, no state change. A real choice records the card, pays the
   * immediate gold (50 for Fortune's Favour, 0 for every other card in this
   * slice), and saves once. A second queued draft (a victory that crossed
   * two levels) appears on its own, because the modal derives the shown
   * draft from the first pending draft on the saved profile.
   */
  const handleFateCardChoice = (cardId: string) => {
    if (!profile) return;
    const choice = chooseFateCard(profile.records?.fate, cardId);
    if (!choice) return;
    const next: PlayerProfile = {
      ...profile,
      gold: profile.gold + choice.immediateGold,
      records: { ...(profile.records ?? {}), fate: choice.state },
    };
    setProfile(next);
    saveProfile(next);
  };

  /**
   * STORY-4a — THE MERCY ANSWER, written exactly once.
   *
   * SPARE writes `spared[rivalId] = true` and touches nothing else: the rival
   * KEEPS his C-A grudge, because the grudge bout is the return path (R2).
   * FINISH pays the duel's final fame x 1.25, rounded, once (R1 — Director
   * ruling) and REMOVES that defeat's grudge (R2 — Director ruling), so the rival
   * never comes back; it writes no flag.  Gold is untouched by either answer.
   */
  const handleMercyChoice = (choice: MercyChoice) => {
    if (!profile || !duelResult?.mercy || duelResult.mercy.chosen) return;
    const offer = duelResult.mercy;
    if (mercyWrittenRef.current === offer.rivalId) return;
    mercyWrittenRef.current = offer.rivalId;

    // The herald's one-line cry is for the FIRST of each answer, read from the
    // record before this answer's own write.
    const first = isFirstMercyOfKind(profile, choice);

    let next = profile;
    let extraFame = 0;
    if (choice === 'spare') {
      next = spareRival(profile, offer.rivalId);
    } else {
      const outcome = finishRival(profile, offer.rivalId, offer.finalFame);
      if (outcome.rejected) {
        // Do not consume the choice latch or mark the result chosen when the
        // fame part of Finish could not be settled atomically.
        mercyWrittenRef.current = null;
        setHeraldCries((previous) => [
          ...previous,
          'Finish was not saved because the fame reward could not be recorded safely. Your profile was left unchanged.',
        ]);
        return;
      }
      next = outcome.profile;
      extraFame = outcome.extraFame;
    }
    if (next !== profile) {
      setProfile(next);
      saveProfile(next);
    }

    const cries = mercyHeraldCries(choice, first);
    if (cries.length > 0) {
      setHeraldCries((previous) => [...previous, ...cries]);
    }

    // The result surface is told what the save now carries, so the two cannot
    // disagree: Finish's fame figure becomes the boosted total it paid.
    const rankAfterFinish = deriveRank(next);
    setDuelResult((previous) =>
      previous && previous.mercy
        ? {
            ...previous,
            stats:
              choice === 'finish' && extraFame > 0
                ? { ...previous.stats, fameEarned: previous.stats.fameEarned + extraFame }
                : previous.stats,
            mercy: { ...previous.mercy, chosen: choice, extraFame },
            progression: previous.progression
              ? {
                  ...previous.progression,
                  rankAfter: rankAfterFinish,
                  rankPromoted:
                    RANK_INDEX[rankAfterFinish] > RANK_INDEX[previous.progression.rankBefore],
                }
              : previous.progression,
          }
        : previous
    );
  };


  /**
   * STORY-4b — THE DESERTER'S ANSWER, written exactly once.
   *
   * STORY-4b — Director ruling R7: the choice lives in `story.deserterChoice` and
   * nowhere else (he is a bounty row, not a mercy-eligible ladder regular). The
   * bounty is paid HERE, not at the victory write, because the two answers pay
   * different purses (R1): captured 550 g / 90 f, killed 350 g / 180 f. The module
   * refuses a second answer on its own, and the ref keeps a double tap from even
   * reaching a second save.
   */
  const handleDeserterChoice = (choice: DeserterChoice) => {
    if (!profile || !duelResult?.bounty || duelResult.bounty.kind !== 'final') return;
    if (duelResult.bounty.chosen || deserterWrittenRef.current) return;
    deserterWrittenRef.current = true;

    // A8 — the bounty pays gold, so the peak-gold updater rides this write.
    const outcome = applyDeserterChoice(profile, choice);
    if (outcome.rejected) {
      deserterWrittenRef.current = false;
      return;
    }
    const settled = withPeakGold(outcome.profile);
    if (settled !== profile) {
      setProfile(settled);
      saveProfile(settled);
    }
    if (outcome.alreadyAnswered) return;

    setDuelResult((previous) =>
      previous && previous.bounty
        ? {
            ...previous,
            bounty: {
              ...previous.bounty,
              chosen: choice,
              gold: outcome.gold,
              fame: outcome.fame,
              line: outcome.line,
            },
          }
        : previous
    );
  };

  /**
   * RG-3 — the Device Choosing panel's one write. `chooseBannerDevice` refuses a second
   * choice outright, so this can only ever set `road.bannerDevice` once.
   */
  const handleChooseBannerDevice = (device: BannerDevice) => {
    if (!profile) return;
    const chosen = chooseBannerDevice(profile, device);
    setDeviceChoiceOpen(false);
    if (!chosen) return;
    setProfile(chosen);
    saveProfile(chosen);
  };

  /**
   * L9 — the Arena Medical House's once-per-day rest (25 × level), plus the
   * Caravanserai Inn's existing night service. The Medical House transaction clears
   * the wound and advances one full timeState day; this handler composes the existing
   * day-boundary effects and performs the one profile save.
   */
  const handleTreatInjury = (): boolean => {
    if (!profile) return false;
    const result = restAtMedicalHouse(profile);
    if (!result.ok) return false;
    const recovered = recordPhysicalRecovery(result.profile, resolveTimeState(profile).day);
    const settled = applyKeeperEvent(onDayRollover(profile, recovered), { kind: 'treatment' });
    setProfile(settled);
    saveProfile(settled);
    return true;
  };

  /**
   * T2 — the Caravanserai's night service. An unwounded guest pays 25g for the
   * dawn jump; a wounded guest also receives the Inn's existing two-fight recovery.
   */
  const payForNight = (subject: PlayerProfile): PlayerProfile | null =>
    canDebitGold(subject.gold, REST_PRICE)
      ? { ...subject, gold: subject.gold - REST_PRICE }
      : null;

  const handleRestAtInn = (): boolean => {
    if (!profile) return false;
    // T2 owns the night. ONE transaction, ONE saveProfile: the Inn's injury recovery
    // and the dawn jump ride the same write.
    const treated = restAtInn(profile);
    const night = treated !== profile ? treated : payForNight(profile);
    if (!night) return false;
    // From Prima Luce the night sleeps a FULL cycle: `advanceToNextDawn` keeps a dawn where
    // it stands (T0's pinned rule), so this seam steps a whole day instead — tomorrow's
    // dawn, which is exactly the price the panel's label states.
    const atDawn = resolveTimeState(night).phaseIndex === 0;
    const toDawn = atDawn ? advanceTimeBy(night, PHASES_PER_DAY) : advanceToNextDawn(night);
    const recovered = recordPhysicalRecovery(toDawn, resolveTimeState(profile).day);
    const settled = applyKeeperEvent(onDayRollover(profile, recovered), { kind: 'rest', injured: !!profile.injury?.fightsRemaining, dayName: ludiDayName(resolveTimeState(profile).day) });
    setProfile(settled);
    saveProfile(settled);
    return true;
  };

  /**
   * Phase C-8.67C — buy a racing team (Triga 750, Quadra 1,500) with the
   * player's existing purse.  `purchaseRacingConfig` is pure and re-checks every
   * rule against the profile it is handed — prerequisite, ownership, price — so a
   * rejected buy leaves the profile, its balance included, exactly as it was and
   * never reaches `saveProfile`.  An already-unlocked team is refused too, so a
   * repeated or stale click cannot be charged twice.
   */
  const handleBuyRacingConfig = (horses: ChariotTeamSize) => {
    const result = purchaseRacingConfig(profile, horses);
    if (!result.ok) return;
    const keeperProfile = applyKeeperEvent(result.profile, {
      kind: 'deal',
      keeperId: 'hanno_of_carthage',
    });
    setProfile(keeperProfile);
    saveProfile(keeperProfile);
  };

  /**
   * P2 — buy a Triumph (a title, or the ludus statue) with fame.  `purchaseLaurel`
   * is pure and re-checks every rule against the profile it is handed — price,
   * ownership, and that fame is the only currency — so a refusal returns no profile,
   * leaves the caller's own object untouched and never reaches `saveProfile`.  The
   * refusal is handed back to the Library's Triumphs page so it can print the reason.
   */
  /**
   * A8 — Director ruling R7: opening the Triumphs page marks every earned deed as
   * read, in ONE save. `markTriumphsViewed` is identity-stable once nothing is
   * unread, so the Library's effect cannot write twice.
   */
  const handleViewTriumphs = () => {
    if (!profile) return;
    const viewed = markTriumphsViewed(profile);
    if (viewed === profile) return;
    setProfile(viewed);
    saveProfile(viewed);
  };

  /**
   * A8 — one tap on an OWNED title (bought via P2 or earned via A8) puts it on the
   * record. `selectDisplayedTitle` refuses a title the profile does not own and is
   * identity-stable for the one already shown, so a repeat tap never saves.
   */
  const handleSelectTitle = (titleId: string) => {
    if (!profile) return;
    const titled = selectDisplayedTitle(profile, titleId);
    if (titled === profile) return;
    setProfile(titled);
    saveProfile(titled);
  };

  const handlePurchaseTriumph = (laurelId: string): LaurelResult => {
    const result = purchaseLaurel(profile, laurelId);
    if (!result.ok) return result;
    setProfile(result.profile);
    saveProfile(result.profile);
    return result;
  };

  /** Select an unlocked team: free, and it only records the player's preference. */
  const handleSelectRacingConfig = (horses: ChariotTeamSize) => {
    const result = selectRacingConfig(profile, horses);
    if (!result.ok) return;
    setProfile(result.profile);
    saveProfile(result.profile);
  };

  // Profile mutations
  /**
   * ACADEMY-INTERIOR — one Intensive Course: the module's pure transaction
   * (+2, 3x the yard price, level 3+, the day's timetable), then the same
   * time step, Ludi settlement and one save a yard session gets. A refusal
   * returns Rufus's line and never reaches the save.
   */
  const handleTrainIntensive = (stat: PhysicalTrainingStat): string => {
    if (!profile) return 'Rufus waits for your record to catch up.';
    const result = applyIntensiveTraining(profile, stat);
    if (!result.ok) return intensiveRefusalLine(result.reason, intensiveCourseCost(profile));
    const timed = settleLudiDeeds(onDayRollover(profile, advanceTimeBy(result.profile, 1)), {
      trained: true,
    });
    const keeperProfile = applyKeeperEvent(timed.profile, { kind: 'training' });
    setProfile(keeperProfile);
    saveProfile(keeperProfile);
    return intensiveSuccessLine(stat);
  };

  const handleTrainStat = (stat: 'strength' | 'agility' | 'stamina' | 'defense') => {
    if (!profile || !isTrainingActionScheduled(profile, stat)) return;
    // PHASE2-TRAINING — the day's sessions are a hard cap (2, or 3 on Dies
    // Quietus): a session the day does not have returns before the clock
    // step, the same refusal pattern as the gold check below.
    if (profile.trainingSessionsLeft <= 0) return;
    // P5 — the Ludus Training Yard sets stat training's price, and nothing else.
    const cost = trainingCost(profile);
    if (!canDebitGold(profile.gold, cost)) return;

    const trained: PlayerProfile = recordPhysicalTraining({
      ...profile,
      gold: profile.gold - cost,
      trainingSessionsLeft: profile.trainingSessionsLeft - 1,
      baseStats: {
        ...profile.baseStats,
        [stat]: profile.baseStats[stat] + 1,
      },
    }, stat);
    // DAY/NIGHT T2 — a training session CONSUMED advances the clock one phase, in this
    // session's own transaction. The refusal above returns before this line, so a session
    // that could not be paid for advances nothing. One save.
    // LUDI PHASE A — the session is a deed of its own, settled AFTER the clock step so the
    // Acta it counts against is the day the session actually landed on. One save.
    const timed = settleLudiDeeds(onDayRollover(profile, advanceTimeBy(trained, 1)), {
      trained: true,
    });
    const keeperProfile = applyKeeperEvent(timed.profile, { kind: 'training' });
    setProfile(keeperProfile);
    saveProfile(keeperProfile);
  };
  

  /**

   * P5 — `purchaseItem` re-checks the item's gate and the purse, so a Master
   * Forge piece bought below workshop L2 is refused here even if a stock list
   * were bypassed.  A refusal returns no profile and never reaches `saveProfile`.
   */
  const handleBuyItem = (item: WeaponItem | ArmorItem) => {
    const base = profileRef.current ?? profile;
    if (!base) return;
    const result = purchaseStorefrontItem(base, shopId, item.id);
    if (!result.ok) return;
    const keeperProfile = applyKeeperEvent(result.profile, { kind: 'storefrontBuy', shopId });
    // Update the ref synchronously: a second callback before React renders sees the spend.
    profileRef.current = keeperProfile;
    setProfile(keeperProfile);
    saveProfile(keeperProfile);
  };

  /**
   * S6 — buy a Bazaar consumable. `purchaseConsumable` is pure and re-checks the
   * price against the purse, so a refused buy leaves gold, counts and the GEAR
   * inventory exactly as they were and never reaches `saveProfile`. A consumable is
   * counted in `profile.consumables`; it is never pushed into `profile.inventory`.
   */
  const handleBuyConsumable = (item: ConsumableItem) => {
    // Same same-tick guard as handleBuyItem: a rapid second tap must buy a
    // second consumable (or be refused for gold), not silently replay the
    // first purchase from a stale profile and swallow the tap.
    const base = profileRef.current ?? profile;
    if (!base) return;
    const result = purchaseConsumable(base, item.id);
    if (!result.ok) return;
    const keeperProfile = applyKeeperEvent(result.profile, {
      kind: 'consumableBuy',
      itemId: item.id,
    });
    profileRef.current = keeperProfile;
    setProfile(keeperProfile);
    saveProfile(keeperProfile);
  };

  /**
   * S6 — one-tap use on the live injury, from the treatment surfaces or the stats
   * tab. Same contract as the two cures above: a refusal (no wound, none owned)
   * returns no profile and never saves; the answer closes the city panel.
   */
  const handleUseConsumable = (itemId: string): boolean => {
    if (!profile) return false;
    const result = consumeItem(profile, itemId);
    if (!result.ok) return false;
    const keeperProfile = applyKeeperEvent(result.profile, { kind: 'consumableUse' });
    setProfile(keeperProfile);
    saveProfile(keeperProfile);
    return true;
  };

  /**
   * S7 — buy one tavern rumour (15 gold). `purchaseIntel` is pure and re-checks
   * every rule against the profile it is handed — a real opponent, not already
   * owned, a purse that covers the price — so a refusal returns no profile and
   * never reaches `saveProfile`. INTEL IS INFORMATION ONLY: the write touches
   * `gold` and `intel`, and no stat, formula or reward.
   */
  const handleBuyIntel = (opponentId: string): boolean => {
    if (!profile) return false;
    /**
     * STORY-5a — a 'cut' answer closes her rumour service PERMANENTLY: the panel
     * replaces its list with the closure, and this is the choke point that makes
     * it true — no gold moves and no intel is written (the refusal is pure, so
     * nothing reaches `saveProfile`).  S7's own flow is otherwise untouched.
     */
    if (isRumourServiceClosed(profile)) return false;
    const result = purchaseIntel(profile, opponentId);
    if (!result.ok) return false;
    const keeperProfile = applyKeeperEvent(result.profile, { kind: 'intelBuy' });
    setProfile(keeperProfile);
    saveProfile(keeperProfile);
    return true;
  };

  /**
   * STORY-5a — STEP 3 of the Quiet Dice chain: the player has come back to her
   * counter after his champion fell, so her closing line is spoken, the rumor
   * board opens and the chain PAYS (backstory + 5 Laudes + the house cup).  One
   * write, `App`'s as always; `withDiceChainClosed` is identity-stable for every
   * other open of the panel, so a repeat visit writes nothing and cannot pay
   * twice.
   */
  const handleOpenDiceBoard = () => {
    if (!profile) return;
    const opened = withDiceChainClosed(profile);
    if (opened === profile) return;
    setProfile(opened);
    saveProfile(opened);
  };

  /**
   * STORY-5a — Piso's offer, answered.  ONE binary flag (`story.diceEnding`),
   * both answers reachable and mutually exclusive: the module refuses a second
   * answer off the field itself, so the offer cannot be taken twice and 'cut'
   * can never be followed by 'refused'.  'cut' pays 300 g in the same write (a
   * raise, so the peak-gold records updater rides it); 'refused' pays nothing
   * here — his champion is a standard duel and its own row's purse is the honest
   * purse, paid by that duel's victory write.
   */
  const handleChooseDiceEnding = (choice: DiceChoice) => {
    if (!profile) return;
    const outcome = applyDiceChoice(profile, choice);
    if (!outcome.ok) return;
    const settled = withPeakGold(outcome.profile);
    if (settled === profile) return;
    setProfile(settled);
    saveProfile(settled);
  };

  /**
   * BET-1 — the Shrine of Fortuna's one action, LEAVE ALMS.  The transaction is
   * pure and re-checks its own rules (`leaveShrineAlms` refuses a purse under
   * 25 gold, and a second alms on the same day, before any arithmetic), so a
   * refusal returns no profile and never reaches `saveProfile`.  The city
   * screen only reports the choice; this is the one place the write happens.
   * Deterministic: 25 gold buys one Favour, once per exertion day — no draw,
   * no kind or ill, no bout effect.
   */
  const handleLeaveAlms = (): ShrineAlmsOutcome | null => {
    if (!profile) return null;
    const result = leaveShrineAlms(profile);
    if (!result.ok) return result;
    const keeperProfile = applyKeeperEvent(result.profile, {
      kind: 'alms',
      dayName: ludiDayName(resolveTimeState(profile).day),
    });
    setProfile(keeperProfile);
    saveProfile(keeperProfile);
    return result;
  };

  // P1 sell — the market buys a carried, unequipped item back for its
  // `sellPrice` plus 25 % of any temper gold spent on it.  The transaction is
  // pure: a refusal hands back the same profile object, so nothing is saved.
  const handleSellItem = (item: WeaponItem | ArmorItem) => {
    if (!profile) return;
    // A8 — selling RAISES gold, so the peak-gold records updater rides this save
    // too. It is identity-stable when nothing moved, so a refused sale still
    // returns before any write.
    const sold = sellItem(profile, item.id);
    const updated = applyKeeperEvent(withPeakGold(sold), {
      kind: 'sell',
      tempered: sold !== profile && resolveTemperLevel(profile, item.id) > 0,
    });
    if (updated === profile) return;
    setProfile(updated);
    saveProfile(updated);
  };

  /**
   * P6 — temper an owned item.  `purchaseTemper` is pure and re-checks every
   * rule (ownership, the level cap, the Smithing Workshop's gate, the purse), so
   * a refusal hands back the caller's own profile object and never reaches
   * `saveProfile`.
   */
  const handleTemperItem = (itemId: string) => {
    if (!profile) return;
    const tempered = purchaseTemper(profile, itemId);
    if (tempered === profile) return;
    const updated = applyKeeperEvent(tempered, {
      kind: 'temper',
      itemId,
      level: resolveTemperLevel(tempered, itemId),
    });
    setProfile(updated);
    saveProfile(updated);
  };

  /**
   * FORGECRAFT-1 — forge two copies of one weapon into the next weapon up
   * its ladder.  `craftForgeItems` is pure and re-checks every rule
   * (two distinct entries, same id, a recipe, neither equipped, the fee),
   * so a refusal hands back the caller's own profile object and never
   * reaches `saveProfile`.
   */
  const handleCraftItems = (aIndex: number, bIndex: number) => {
    if (!profile) return;
    const updated = craftForgeItems(profile, aIndex, bIndex);
    if (updated === profile) return;
    setProfile(updated);
    saveProfile(updated);
  };

  /** P6 — the Imperial Stable's quality ladder, through the P4 transaction. */
  const handleBuyStableQuality = (grade: number) => {
    if (!profile) return;
    const result = purchaseStableQuality(profile, grade);
    if (!result.ok) return;
    const keeperProfile = applyKeeperEvent(result.profile, {
      kind: 'deal',
      keeperId: 'hanno_of_carthage',
    });
    setProfile(keeperProfile);
    saveProfile(keeperProfile);
  };

  /** P6 — the Imperial Stable's conditioning ladder, through the P4 transaction. */
  const handleBuyStableConditioning = (level: number) => {
    if (!profile) return;
    const result = purchaseStableConditioning(profile, level);
    if (!result.ok) return;
    const keeperProfile = applyKeeperEvent(result.profile, {
      kind: 'deal',
      keeperId: 'hanno_of_carthage',
    });
    setProfile(keeperProfile);
    saveProfile(keeperProfile);
  };

  /**
   * P6 — build the next level of a ludus facility.  `purchaseFacility` is pure
   * and re-checks the order and the purse, and a refusal carries no profile at
   * all, so nothing is charged and nothing is saved.
   */
  const handleBuyFacility = (id: FacilityId) => {
    if (!profile) return;
    const result = purchaseFacility(profile, id);
    if (!result.ok) return;
    setProfile(result.profile);
    saveProfile(result.profile);
  };

  const handleEquipWeapon = (wpn: WeaponItem) => {
    if (!profile) return;
    const updated: PlayerProfile = {
      ...profile,
      equipped: {
        ...profile.equipped,
        weapon: wpn,
        ...(!weaponSupportsOffhandShield(wpn.type) ? { shield: undefined } : {}),
      },
    };
    setProfile(updated);
    saveProfile(updated);
  };

  const handleEquipArmor = (armor: ArmorItem) => {
    if (!profile || (armor.slot === 'shield' && !weaponSupportsOffhandShield(profile.equipped.weapon.type))) return;
    const updated: PlayerProfile = {
      ...profile,
      equipped: {
        ...profile.equipped,
        [armor.slot]: armor,
      },
    };
    setProfile(updated);
    saveProfile(updated);
  };

  const handleAllocateStatPoint = (stat: 'strength' | 'agility' | 'stamina' | 'defense') => {
    if (!profile || profile.unspentStatPoints <= 0) return;
    sounds.playClick();
    const updated: PlayerProfile = {
      ...profile,
      unspentStatPoints: profile.unspentStatPoints - 1,
      baseStats: {
        ...profile.baseStats,
        [stat]: profile.baseStats[stat] + 1,
      },
    };
    setProfile(updated);
    saveProfile(updated);
  };

  /**
   * CH-2 — the legacy re-pledge.  A save written before the classes existed has no
   * `armatura` field, so its class is only inferred; this writes the chosen id and
   * NOTHING else (no stat, item, gold or palma), through the same
   * `setProfile` + `saveProfile` pair every other profile change uses.  The helper
   * refuses an already-pledged profile, so the tap can only ever happen once.
   */
  const handleRepledgeArmatura = (armatura: ArmaturaId) => {
    if (!profile) return;
    const result = withArmaturaPledge(profile, armatura);
    if (!result.ok) return;
    sounds.playClick();
    setProfile(result.profile);
    saveProfile(result.profile);
  };

  /**
   * CH-5 — the palmae's three writes, and the only ones besides the victory
   * write's earn checks.  Each runs the pure transaction in `utils/palmaeState.ts`,
   * which re-checks every rule against the profile it is handed — unlocked, not
   * boss-only, the tier's slot ladder, the purse — and hands back NO profile on a
   * refusal, so a stale tap can neither charge twice nor wear an unearned palm.
   */
  const handleEquipPalma = (palmaId: string) => {
    if (!profile) return;
    const result = equipPalma(profile, palmaId);
    if (!result.ok) return;
    setProfile(result.profile);
    saveProfile(result.profile);
  };

  const handleUnequipPalma = (palmaId: string) => {
    if (!profile) return;
    const result = unequipPalma(profile, palmaId);
    if (!result.ok) return;
    setProfile(result.profile);
    saveProfile(result.profile);
  };

  /** A purchase UNLOCKS the palm; it is worn later, in the Gladiator Stats panel. */
  const handleBuyPalma = (palmaId: string) => {
    if (!profile) return;
    const result = purchaseDoctorePalma(profile, palmaId);
    if (!result.ok) return;
    const keeperProfile = applyKeeperEvent(result.profile, { kind: 'palmaBuy' });
    setProfile(keeperProfile);
    saveProfile(keeperProfile);
  };

  const handleResetGame = () => {
    if (!clearSavedProfile()) {
      setSaveError('Could not erase the saved gladiator from this device. Your current game has been kept open; check device storage and try again.');
      return;
    }
    setSaveError(null);
    setProfile(null);
    setTimeout(() => setCurrentScreen('title'), 0);
  };

  // PHASE2-FATE — the shown draft, derived from the saved profile: the first
  // pending draft while the flag is set, nothing otherwise. After the last
  // queued choice the list is empty, so the modal unmounts on its own.
  const pendingFateDraft = fateDraftOpen
    ? resolveFateState(profile?.records?.fate).pendingDrafts[0] ?? null
    : null;

  return (
    <div className="w-full h-full min-h-[100dvh] bg-neutral-950 text-amber-100 overflow-hidden select-none">
        {/* 3D ASSET LOADING OVERLAY WITH DUAL GOLD SPINNER & PERCENTAGE */}
        {currentScreen !== 'title' && <AssetLoadingOverlay />}

        {/* START-1 — the offline surface. Non-blocking on purpose: the service-worker
            shell may still hold a playable game, so this informs and offers a Retry
            without taking the game away. */}
        <OfflineNotice />

        {/* START-1 — the post-Oath save-progress nudge: once per session, dismissible,
            and pointer-transparent everywhere but its own card. */}
        {postOathNudge.visible && (
          <PostOathNudge
            onSaveProgress={() => {
              postOathNudge.dismiss();
              setShowDriveSync(true);
            }}
            onDismiss={postOathNudge.dismiss}
          />
        )}

        {saveError && (
          <div role="alert" className="fixed inset-x-3 top-3 z-[100] mx-auto max-w-xl rounded-xl border border-red-700 bg-red-950/95 p-3 text-sm font-semibold text-red-100 shadow-xl">
            {saveError}
            <button type="button" onClick={() => setSaveError(null)} aria-label="Dismiss save warning" className="ml-3 min-h-10 rounded-lg px-3 underline">Dismiss</button>
          </div>
        )}

        {/* GAME SCREENS */}
        {currentScreen === 'title' && (
            <TitleScreen
                savedProfile={profile}
                authError={authError}
                saveQuarantineNotice={saveQuarantineNotice}
                onContinueAdventure={handleContinueAdventure}
                onNewCharacter={handleNewCharacter}
                onOpenDriveSync={() => setShowDriveSync(true)}
                onToggleMute={handleToggleMute}
                isMuted={isMuted}
                onOpenSettings={() => handleOpenSettings()}
                onGoogleSignIn={handleGoogleSignIn}
                isGoogleLoading={isGoogleLoading}
                onFacebookSignIn={handleFacebookSignIn}
                isFacebookLoading={isFacebookLoading}
                onAppleSignIn={handleAppleSignIn}
                isAppleLoading={isAppleLoading}
                onMicrosoftSignIn={handleMicrosoftSignIn}
                isMicrosoftLoading={isMicrosoftLoading}
                onEmailSignIn={handleEmailSignIn}
            />
        )}

        {currentScreen === 'create_character' && (
          <React.Suspense fallback={<WaitSurface destination="character_creation" rotate={false} />}>
            <CharacterCreation
            onComplete={handleCharacterCreated}
            onCancel={() => { setCharacterCreationTransitioning(false); setTimeout(() => setCurrentScreen('title'), 0); }}
            onReady={() => setCharacterCreationTransitioning(false)}
            onPreviewError={() => setCharacterCreationTransitioning(false)}
            onGoogleSignIn={handleGoogleSignIn}
            isGoogleLoading={isGoogleLoading}
            authError={authError}
            onOpenSettings={() => handleOpenSettings()}
            />
          </React.Suspense>
        )}

        {characterCreationTransitioning && (
          <WaitSurface destination="character_creation" rotate={false} />
        )}

        {currentScreen === 'city_3d' && profile && (
          <>
          <LazySceneBoundary tier="city">
          <React.Suspense fallback={<WaitSurface destination="city_hub" />}>
            <CityHubScene
            playerProfile={profile}
            onOpenTab={handleOpenHubTab}
            onEnterTavern={(openServices) => { setTavernServices(() => openServices); setTavernOpen(true); }}
            onEnterDuel={handleEnterDuel}
            onOpenDriveSync={() => setShowDriveSync(true)}
            onToggleMute={handleToggleMute}
            isMuted={isMuted}              
                      onEnterColosseum={() => setColosseumOpen(true)}
            onEnterForge={() => setForgeOpen(true)}
              onEnterBountyHall={(openServices) => { setBountyHallServices(() => openServices); setBountyHallOpen(true); }}                  
              onEnterBathhouse={(startWithRumors) => { setBathhouseRumors(startWithRumors); setBathhouseOpen(true); }}
                onEnterAcademy={(startWithTalk) => { setAcademyTalk(startWithTalk); setAcademyOpen(true); }}
            onReturnToMainMenu={() => setTimeout(() => setCurrentScreen('title'), 0)}
            isLeftyMode={isLeftyMode}
            onOpenSettings={() => handleOpenSettings()}
            initialPosition={oathBeatMode ? OATH_YARD_SPAWN.position : cityReturnPose?.position}
            initialRotationY={oathBeatMode ? OATH_YARD_SPAWN.rotationY : cityReturnPose?.rotationY}
            onStartRace={handleStartRace}
            onTreatInjury={handleTreatInjury}
            onRestAtInn={handleRestAtInn}
            onUseConsumable={handleUseConsumable}
            onBuyIntel={handleBuyIntel}
            onRecordKeeperVisit={handleRecordKeeperVisit}
            onEncounterVisitor={handleVisitorEncounter}
            onPurchaseVisitor={handleVisitorPurchase}
            onVisitLocation={handleVisitLocation}
            onOpenDiceBoard={handleOpenDiceBoard}
            onEnterDiceTrailBout={handleEnterDiceTrailBout}
            onChooseDiceEnding={handleChooseDiceEnding}
            onLeaveAlms={handleLeaveAlms}
            /* STORY-5b — the three Legend stops: the Librarian chain's return at the
               Library, and each stop's fragment at its own door. Both writers are
               identity-stable, so an ordinary visit saves nothing. */
            onReturnToLibrarian={handleReturnToLibrarian}
            onReadLegendFragment={handleReadLegendFragment}
            lightProfile={oathBeatMode ? 'oathDawn' : undefined}
            movementLocked={!!oathBeatMode || tavernOpen || colosseumOpen || forgeOpen || bountyHallOpen || bathhouseOpen || academyOpen}
            heraldAim={heraldPointerVisible(herald) ? herald.aim : null}
            /* FIRST SIXTY SECONDS — the ONE pointer's target (the marker's id IS
               this id) and §6's session silence. */
            firstSixtyPointerTarget={firstSixtyPointer?.targetLocationId ?? null}
            firstSixtySilenced={firstSixtySilenced}
            onFirstSixtySilence={silenceFirstSixty}
            />
          </React.Suspense>
          </LazySceneBoundary>

          {/* THE GLADIATOR'S OATH — the presented scene the yard is mounted for: the
              Doctore's framing line, the four lines each in Latin with its gloss, and the
              closing vow. It owns the screen while it is up (the city reads no controls),
              so a new gladiator's arrival is the beat and never free roam. */}
          {oathBeatMode && (
            <React.Suspense fallback={<div className="fixed inset-0 z-[80] bg-neutral-950/95" aria-busy="true" />}>
              <OathBeat mode={oathBeatMode} onComplete={handleOathComplete} />
            </React.Suspense>
        )}

          {/* DAY/NIGHT T2 — the day-boundary beat: a 600 ms sleep veil and the new day's
              name. It is only ever drawn over the city, so a rollover earned in the arena
              plays when the player walks back in. */}
          {dayBanner && (
            <React.Suspense fallback={null}>
              <DayBanner
              key={dayBanner.day}
              day={dayBanner.day}
              text={dayBanner.text}
              onDone={() => setDayBanner(null)}
              />
            </React.Suspense>
          )}

          {/* FIRST SIXTY SECONDS — THE SESSION'S OPENING BEAT (§5, item 1). The same
              pattern as the day banner (fade, hold, lift, `onDone` → null), once per
              session on the first free city entry. It is the ONLY choreography in this
              slice: when it lifts, the Acta card is already behind it and the pointer line
              is raised — banner first, then the card, then one line (R-TIMING). */}
          {firstSixtyGreeting && (
            <SessionGreetingBanner
              key={`first-sixty-${firstSixtyGreeting.day}`}
              day={firstSixtyGreeting.day}
              text={firstSixtyGreeting.text}
              onDone={() => {
                setFirstSixtyGreeting(null);
                if (!firstSixtySilencedThisSession()) {
                  raiseFirstSixtyPointer(firstSixtyPointerRef.current);
                }
              }}
            />
          )}
          </>
        )}

        {currentScreen === 'city_3d' && tavernOpen && (
          <React.Suspense fallback={<WaitSurface destination="city_hub" />}>
            <TavernInterior
              onExit={() => setTavernOpen(false)}
              onRecordKeeperVisit={handleRecordKeeperVisit}
              onOpenServices={() => {
                setTavernOpen(false);
                if (tavernServices) {
                  tavernServices();
                  setTavernServices(null);
                }
              }}
            />
          </React.Suspense>
        )}

      {/* COLOSSEUM-INTERIOR — the empty arena: full-screen overlay while the city stays
      mounted underneath (so exiting returns the player to the exact spot they left,
      at the Colosseum door). */}
      {currentScreen === 'city_3d' && colosseumOpen && (
        <React.Suspense fallback={<WaitSurface destination="city_hub" />}>
                        <ColosseumInterior onExit={() => setColosseumOpen(false)} onRecordKeeperVisit={handleRecordKeeperVisit} />
        </React.Suspense>
      )}
      {/* FORGE-INTERIOR — the smithing forge: full-screen overlay while the city stays
          mounted underneath (so exiting returns the player to the exact spot they left,
          at the forge door). */}
      {currentScreen === 'city_3d' && forgeOpen && (
        <React.Suspense fallback={<WaitSurface destination="city_hub" />}>
          <ForgeInterior
            onExit={() => setForgeOpen(false)}
            onOpenShop={() => { setForgeOpen(false); handleOpenHubTab('shop', undefined, 'forge'); }}
            onOpenTemper={() => { setForgeOpen(false); handleOpenHubTab('gear', undefined); }}
            onRecordKeeperVisit={handleRecordKeeperVisit}
          />
        </React.Suspense>
      )}
      {currentScreen === 'city_3d' && bountyHallOpen && (
        <React.Suspense fallback={<WaitSurface destination="city_hub" />}>
            <BountyHallInterior onExit={() => setBountyHallOpen(false)} onOpenServices={() => { setBountyHallOpen(false); bountyHallServices?.(); setBountyHallServices(null); }} onRecordKeeperVisit={handleRecordKeeperVisit} />
    </React.Suspense>
)}

        {currentScreen === 'city_3d' && bathhouseOpen && (
        <React.Suspense fallback={<WaitSurface destination="city_hub" />}>
                    <BathhouseInterior onExit={() => setBathhouseOpen(false)} onRecordKeeperVisit={handleRecordKeeperVisit} startWithRumors={bathhouseRumors} />
        </React.Suspense>
      )}

      {currentScreen === 'city_3d' && academyOpen && (
      <React.Suspense fallback={<WaitSurface destination="city_hub" />}>
          <GladiatorAcademyInterior onExit={() => setAcademyOpen(false)} profile={profile} onTrainIntensive={handleTrainIntensive} onOpenCodex={handleOpenCodex} onRecordKeeperVisit={handleRecordKeeperVisit} startWithTalk={academyTalk} />
      </React.Suspense>
            )}
      
      {currentScreen === 'hub_2d' && profile && (
          <React.Suspense fallback={<WaitSurface destination="school_hub" />}>
            <GladiatorSchoolHub
            playerProfile={profile}
            onOpenDeviceChoice={() => setDeviceChoiceOpen(true)}
            heraldCircusCry={circusPointerCry(profile)}
            onHeraldCry={handleHeraldCry}
            activeTab={activeHubTab}
            onTabChange={handleHubTabChange}
          libraryPage={libraryPage}
              onLibraryPageChange={setLibraryPage}
            onUpdateProfile={handleUpdateProfile}
            onEnterCity3D={() => { if (profile) enterCity(profile); }}
            onSelectOpponent={handleEnterDuel}
            onTrainStat={handleTrainStat}
            onBuyItem={handleBuyItem}
            onBuyConsumable={handleBuyConsumable}
            onUseConsumable={handleUseConsumable}
            onSellItem={handleSellItem}
            onEquipWeapon={handleEquipWeapon}
            onEquipArmor={handleEquipArmor}
            gearView={gearView}
            onGearViewChange={setGearView}
            shopId={shopId}
            onRecordKeeperVisit={handleRecordKeeperVisit}
            onBuyChariotPart={handleBuyChariotPart}
            onEquipChariotPart={handleEquipChariotPart}
            onBuyRacingConfig={handleBuyRacingConfig}
            onSelectRacingConfig={handleSelectRacingConfig}
            onAllocateStatPoint={handleAllocateStatPoint}
            onRepledgeArmatura={handleRepledgeArmatura}
            onOpenDriveSync={() => setShowDriveSync(true)}
            onToggleMute={handleToggleMute}
            isMuted={isMuted}
            onResetGame={handleResetGame}
            onOpenSettings={() => handleOpenSettings()}
            onMarkCardSeen={handleMarkCardSeen}
            onEnterDoctoreTest={handleEnterDoctoreTest}
            onEnterRivalBout={handleEnterRivalBout}
            onEnterTrialBout={handleEnterTrialBout}
            onPurchaseTriumph={handlePurchaseTriumph}
            onTemperItem={handleTemperItem}
            onCraftItems={handleCraftItems}
            onBuyStableQuality={handleBuyStableQuality}
            onBuyStableConditioning={handleBuyStableConditioning}
            onBuyFacility={handleBuyFacility}
            onEquipPalma={handleEquipPalma}
            onUnequipPalma={handleUnequipPalma}
            onBuyPalma={handleBuyPalma}
            onViewTriumphs={handleViewTriumphs}
            onSelectTitle={handleSelectTitle}
            /* STORY-5b — the Library rack's Codex page (step 1) and the Legend Bouts
               on the tournament tab (the staged rows, entered as exhibitions). */
            onViewCodex={handleViewCodex}
            onViewRoad={handleViewRoad}
            onEnterLegendBout={handleEnterLegendBout}
            />
          </React.Suspense>
        )}

        {currentScreen === 'duel' && profile && (
          <LazySceneBoundary tier="arena">
          <React.Suspense fallback={<WaitSurface destination="arena" />}>
            <DuelScene
            playerProfile={profile}
            opponent={activeOpponent}
            boutMode={boutMode}
            onMatchComplete={handleMatchComplete}
            onOpenArmory={() => handleOpenHubTab('tournament')}
            onOpenHelp={() => handleOpenSettings('controls', 'duel')}
            onToggleMute={handleToggleMute}
            isMuted={isMuted}
            isLeftyMode={isLeftyMode}
            onOpenSettings={() => handleOpenSettings(undefined, 'duel')}
            onMarkCardSeen={handleMarkCardSeen}
            />
          </React.Suspense>
          </LazySceneBoundary>
        )}

        {currentScreen === 'race' && (
          <LazySceneBoundary tier="circus">
          <React.Suspense fallback={<WaitSurface destination="circus" />}>
            <RaceScene
              onAbort={handleExitRace}
              isLeftyMode={isLeftyMode}
              chaseDistancePreset={settings.raceCamDistance}
              onOpenSettings={() => handleOpenSettings(undefined, 'race')}
              frozen={settingsOpen}
              phase={resolveTimeState(profile).phase}
              teamSize={profile ? resolveRacingState(profile).horses : 2}
              chariotLoadout={resolveChariotLoadout(profile).equipped}
              rung={raceRung}
              bestFinishAtRung={
                raceRung === 'league'
                  ? profile?.racing?.leagueBestFinish
                  : profile?.racing?.districtBestFinish
              }
              onRecordRaceCompletion={handleRecordRaceCompletion}
            />
          </React.Suspense>
          </LazySceneBoundary>
        )}

        {/* DUEL RESULT MODAL */}
        {duelResult && (
          <React.Suspense fallback={<div className="fixed inset-0 z-[80] bg-neutral-950/95" aria-busy="true" />}>
            <DuelResultModal
            didWin={duelResult.didWin}
            opponent={activeOpponent}
            stats={duelResult.stats}
            /* PITCH A6 — the name and class the result card prints. Read only. */
            profile={profile}
            storyLines={duelResult.storyLines}
            injuryEvent={duelResult.injuryEvent}
            injury={duelResult.injury}
            palmaEarned={duelResult.palmaEarned}
            mercy={duelResult.mercy ?? null}
            onMercyChoice={handleMercyChoice}
            bounty={duelResult.bounty ?? null}
            onDeserterChoice={handleDeserterChoice}
            goldTotal={profile?.gold}
            coachCardId={
              profile
                ? evaluateBeats(
                    {
                      phase: 'result',
                      result: duelResult.didWin ? 'win' : 'loss',
                      losses: profile.fightsLost,
                    },
                    resolveSeenState(profile)
                  )
                : null
            }
            onCoachCardDismiss={handleMarkCardSeen}
            progression={duelResult.progression ?? null}
            onContinueToHub={handleDuelResultContinueToHub}
            onContinue={handleDuelResultDismiss}
            />
          </React.Suspense>
        )}

        {/* PHASE2-FATE — the level-up draft, above every screen like the result
            modal: a duel ends into the city, so a draft raised by the result
            has to outlive it. Blocking — it closes only by choosing, and the
            next queued draft takes its place. */}
        {pendingFateDraft && (
          <React.Suspense fallback={null}>
            <FateDraftModal
              draft={pendingFateDraft}
              onChoose={handleFateCardChoice}
            />
          </React.Suspense>
        )}

        {/* SAVE-SAFETY — the New Character overwrite confirmation.  It sits above every
            screen and holds the flow until the player decides; nothing is erased, and
            the stored profile is only replaced when a new creation completes. */}
        {overwriteConfirm && (
          <React.Suspense fallback={null}>
            <NewCharacterOverwriteModal
            existing={overwriteConfirm}
            onCancel={() => setOverwriteConfirm(null)}
            onConfirm={() => {
              setOverwriteConfirm(null);
              setTimeout(() => {
                setCharacterCreationTransitioning(true);
                setCurrentScreen('create_character');
              }, 0);
            }}
            />
          </React.Suspense>
        )}

        {/* RG-3 — THE HERALD, and the one-time device choice. Both sit above every screen:
            a duel ends into the city, so a cry raised by the result has to outlive it. */}
        <HeraldToast
          cries={heraldCries}
          onDismiss={() => setHeraldCries([])}
          /* FIRST SIXTY SECONDS — the player's own ✕ on the stack (never its timer)
             is the pointer's dismissal: if the §5 pointer line is among the cries, the
             whole slice goes quiet for the session. */
          onExplicitDismiss={() => {
            const pointer = firstSixtyPointerRef.current;
            if (pointer && heraldCries.includes(pointer.line)) silenceFirstSixty();
          }}
        />
        {deviceChoiceOpen && profile && (
          <React.Suspense fallback={null}>
            <DeviceChoosingPanel
            onChoose={handleChooseBannerDevice}
            onDismiss={() => setDeviceChoiceOpen(false)}
            />
          </React.Suspense>
        )}

        {/* GAME SETTINGS MODAL — one panel, five sections, every wired row live */}
        {settingsOpen && (
          <React.Suspense fallback={null}>
            <SettingsModal
            isOpen={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            initialCategory={settingsCategory}
            context={settingsContext}
            phase={resolveTimeState(profile).phase}
            onOpenCloudSave={() => {
              setSettingsOpen(false);
              setShowDriveSync(true);
            }}
            onResetSave={handleResetGame}
            onDeleteAccount={authUser ? () => setDeleteAccountOpen(true) : undefined}
            onEraseDeviceData={authUser ? undefined : handleResetGame}
            />
          </React.Suspense>
        )}

        {/* ACCOUNT DELETION — the confirmation flow the settings panel opens.  It sits
            above the panel, so cancelling returns to Settings. */}
        {deleteAccountOpen && authUser && (
          <React.Suspense fallback={null}>
            <DeleteAccountModal
            isOpen={deleteAccountOpen}
            user={{
              email: authUser.email,
              providerIds: authUser.providerData.map((provider) => provider.providerId),
            }}
            onClose={() => setDeleteAccountOpen(false)}
            onDeleted={(outcome) => {
              setDeleteAccountOpen(false);
              setSettingsOpen(false);
              // The account is gone regardless of whether localStorage confirmed its
              // own deletion. Drop the in-memory profile either way; never route this
              // through Reset, which correctly preserves a profile on wipe failure.
              setProfile(null);
              setTimeout(() => setCurrentScreen('title'), 0);
              setSaveError(outcome?.localDataErased === false
                ? 'Your account was deleted, but this device could not confirm that its saved gladiator was erased. Clear this app’s site data in browser or device settings before sharing or disposing of this device.'
                : null);
            }}
            />
          </React.Suspense>
        )}

        {/* GOOGLE DRIVE CLOUD SYNC MODAL */}
        {showDriveSync && (
          <React.Suspense fallback={null}>
            <GoogleDriveSyncModal
            currentProfile={profile}
            onProfileLoaded={(loadedProfile) => {
                setProfile(loadedProfile);
                saveProfile(loadedProfile);
                setShowDriveSync(false);
                enterCity(loadedProfile);
            }}
            onClose={() => setShowDriveSync(false)}
            />
          </React.Suspense>
        )}
    </div>
  );
}

export default App;
