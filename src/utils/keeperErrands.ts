/**
 * ===========================================================================
 * SAND & STEEL — KEEPER FAMILIARITY + ERRANDS (keeper-lives.md §1–§2)
 * ===========================================================================
 * The people who run the city remember you — slowly, permanently, and only
 * ever in your favour. This module is the core system plus one errand chain
 * per wired keeper; `App.tsx` feeds it real events from the shipped
 * transaction handlers and `KeeperErrandCard` shows the result at the counter.
 *
 * THE MODEL (keeper-lives §1.1, house lazy idiom):
 *   `records.keepers[role]` = { v, d, e, steps, heard, c, mark, lv, cosmetic }
 *   nested inside `records` so no top-level optional field is added (§J) and
 *   `records` stays last. Absent on old saves; every read resolves missing or
 *   malformed to a stranger. Tier is DERIVED, never stored:
 *     score = v + d + 3e
 *     Stranger 0–4 · Known ≥5 · Trusted ≥15 AND e ≥1 (no buying trust).
 *   Visits count at most once per exertion day per keeper (doorway-loitering
 *   cannot farm score). Nothing ever decays, expires, or gates progress (§1.2):
 *   no stock, price, stat or story beat sits behind a tier.
 *
 * ERRANDS (§2): 3 steps on shipped systems, sequential, one chain per keeper.
 * Rewards are the backstory beat + Laudes (1 per step, +2 on completion = 5
 * per chain, one-time) + a cosmetic flag. NEVER gold — the only gold faucets
 * remain duel/race rewards and sell-backs. Laudes ride the ONE shared counter
 * (`withLaudes`, diceTrail.ts); no second counter is minted here.
 *
 * ALREADY-SHIPPED CHAINS: the Tavern Keeper's Quiet Dice (§2.4, diceTrail.ts)
 * and the Librarian's Name in the Stone (§2.2, librarianChain.ts) already pay
 * their 5 Laudes + cosmetic at close. They are NOT re-implemented or re-paid:
 * `syncShippedChains` only mirrors their completion into familiarity (steps +
 * e + cosmetic) so their keepers can reach Trusted like everyone else.
 *
 * ADAPTATIONS to what actually shipped (flagged, not silent):
 *   • Medica: the cure is the Medical House day-rest (25×level), not 75g.
 *   • Faber step 3: Spiked/Bladed wheels are not in the catalogue, so the
 *     step is fitting a non-stock part in a second slot.
 *   • Priest: BET-1 cut omens/gambling, so the chain binds to alms + a win
 *     on the alms day. No omen, no odds, no wager anywhere in this file.
 *   • Trusted perks (§1.4) are QA-flagged proposals: the card NAMES the perk
 *     and the greeting warms, but no price is touched (the Tavern free-rumour
 *     price touch is deliberately NOT implemented).
 *
 * Pure throughout: no storage, no clock reads beyond the profile's own
 * exertion day, no mutation of the caller's profile. Identity-stable when an
 * event changes nothing, so callers can skip the save.
 */
import type { KeeperFamiliarityRecord, PlayerProfile } from '../types/game';
import { getKeeper } from '../data/keepers';
import { withLaudes } from './diceTrail';
import { resolveTimeState } from './timeState';

/* ── roles ───────────────────────────────────────────────────────────────── */

/** Keeper id (data/keepers.ts) → role slug (the save key, keeper-lives §7a). */
export const KEEPER_ROLE_BY_ID: Readonly<Record<string, string>> = {
  sextus_ferratus: 'smith',
  salvia_coriaria: 'armorer',
  pasion_of_alexandria: 'bazaar',
  gaius_norbanus_sura: 'factor',
  antiochis_of_pergamon: 'medica',
  barates_of_palmyra: 'host',
  hanno_of_carthage: 'stablemaster',
  decimus_rotarius: 'faber',
  aulus_galerius_rufus: 'doctore',
  aelia_prisca: 'tavern',
  dionysios_of_athens: 'librarian',
  scribonia: 'bounty',
  cornelius_felix: 'agent',
  postumia: 'priest',
  quintus_caecilius_niger: 'editor',
  gnaeus_octavius_mappa: 'starter',
  straton_of_corinth: 'bathkeeper',
  gaius_pontius: 'veteran',
  belibni_of_babylon: 'warden',
  titus_aufidius: 'lanista',
};

const KEEPER_ID_BY_ROLE: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(KEEPER_ROLE_BY_ID).map(([id, role]) => [role, id])
);

/** Role slug for a keeper id or an already-role string; undefined if unknown. */
export function keeperRoleOf(idOrRole: unknown): string | undefined {
  if (typeof idOrRole !== 'string') return undefined;
  if (KEEPER_ROLE_BY_ID[idOrRole]) return KEEPER_ROLE_BY_ID[idOrRole];
  if (KEEPER_ID_BY_ROLE[idOrRole]) return idOrRole;
  return undefined;
}

export type KeeperTier = 'stranger' | 'known' | 'trusted';

export const KNOWN_SCORE = 5;
export const TRUSTED_SCORE = 15;
export const ERRAND_STEP_LAUDES = 1;
export const ERRAND_CHAIN_BONUS_LAUDES = 2;

/* ── chains (data) ───────────────────────────────────────────────────────── */

export interface KeeperErrandStep {
  id: string;
  title: string;
  objective: string;
  /** Said when the step completes (shown on the card once done). */
  doneLine: string;
}

export interface KeeperErrandChain {
  role: string;
  title: string;
  steps: KeeperErrandStep[];
  /** The chain-close backstory beat (keeper-lives §2). */
  backstory: string;
  cosmeticName: string;
  /** §1.4 Trusted perk, named only — QA-flagged proposal, no price touched. */
  trustedPerk: string;
  knownLine: string;
  trustedLine: string;
}

export const KEEPER_CHAINS: readonly KeeperErrandChain[] = [
  {
    role: 'medica',
    title: 'What the Sand Teaches',
    steps: [
      { id: 'medica_treated', title: 'Come to me bleeding', objective: 'Be treated at the Medical House once.', doneLine: 'You paid without haggling. Most men bargain with the probe already in the wound.' },
      { id: 'medica_hurt_duels', title: 'Learn the difference', objective: 'Complete 3 duels while an injury is active (win or lose).', doneLine: 'Hurt is not harmed. You are learning which one you are.' },
      { id: 'medica_win_hurt', title: 'Walk out the right gate', objective: 'Win a duel while injured.', doneLine: 'The Libitinaria is for the carried-out. You left by the other gate.' },
    ],
    backstory: 'She was trained in Alexandria and served two campaigning seasons with the legions before a patronage war stranded her here; the Medical House is hers because she bought it with a decade of other men\'s survival. She does not support a faction. She supports whoever is on the table.',
    cosmeticName: "the medica's linen band",
    trustedPerk: 'House call — her cure, reachable from more of the city (same price, always).',
    knownLine: 'Sit. I know your wounds by now — that is not a compliment, it is a filing system.',
    trustedLine: 'You walk out the right gate. Keep doing that and I may retire bored.',
  },
  {
    role: 'smith',
    title: 'His Own Work',
    steps: [
      { id: 'smith_temper1', title: 'Let me improve it', objective: 'Temper any item to +1 at the forge.', doneLine: 'There. It rings truer already.' },
      { id: 'smith_temper3', title: 'All the way, then', objective: 'Temper the same item to +3.', doneLine: 'Three times under my hammer. That is a promise now.' },
      { id: 'smith_prove', title: "Prove it isn't jewellery", objective: 'Win a duel with a +3 tempered weapon equipped.', doneLine: 'Steel I tempered three times, and it held. Good.' },
    ],
    backstory: 'He forged for the legion for twenty years — blades, hinges, a thousand horseshoes — until a press accident took the fine control from his right hand. He judges steel now because he can no longer swing it, and tempers a gladiator\'s blade the way other men write letters to their sons.',
    cosmeticName: 'the forge-mark finish',
    trustedPerk: 'The full reckoning — exact temper and sell-back numbers before you commit.',
    knownLine: 'Your grip is better. The edge still tells on you, but less.',
    trustedLine: 'Bring me the blade when it dulls. My mark is on it; my name answers for it.',
  },
  {
    role: 'bazaar',
    title: 'Small Mercies',
    steps: [
      { id: 'bazaar_poultice', title: 'A small mercy', objective: 'Buy a Field Poultice (20g).', doneLine: 'Twenty gold, and you walk out like a statue. Almost.' },
      { id: 'bazaar_use', title: 'Use it where it matters', objective: 'Use a consumable on a live injury.', doneLine: 'See? My little lamps light the way back to the sand.' },
      { id: 'bazaar_salve', title: 'The good bottle', objective: 'Buy the Medicus Salve (90g).', doneLine: 'Antiochis\'s own receipt. She charges me for it, I charge you — the city turns.' },
    ],
    backstory: 'A former army sutler who followed the legions with a cart and learned that bandages outsell glory two to one.',
    cosmeticName: "Pasion's wax-seal",
    trustedPerk: 'Market eve — he names tomorrow\'s featured ware before the stalls open.',
    knownLine: 'Ah, my regular! The poultice is twenty, the salve ninety, and for you — the same. Honesty!',
    trustedLine: 'You buy like a man who plans to live. I stock for you now, quietly.',
  },
  {
    role: 'doctore',
    title: 'The Rudis Standard',
    steps: [
      { id: 'doctore_train5', title: 'Again', objective: 'Complete 5 training sessions.', doneLine: 'Five sessions. The sand remembers your feet now.' },
      { id: 'doctore_palma', title: 'Earn the palm', objective: 'Buy a Doctore palma.', doneLine: 'Iron Lungs, Second Wind — choose what keeps you standing.' },
      { id: 'doctore_test', title: 'The Test', objective: "Pass the Doctore's Test.", doneLine: 'You met the rule and won anyway. That is the standard.' },
    ],
    backstory: 'He was the champion who was never given the rudis, and he has opinions about hands that offer wooden swords.',
    cosmeticName: 'the rudis standard mark',
    trustedPerk: "The herald's eye — your next opponent's card, named early.",
    knownLine: 'Again. You are becoming a name I might not have to bury.',
    trustedLine: 'I do not train names I expect to bury. Yours is safe with me now.',
  },
  {
    role: 'stablemaster',
    title: 'Answer the Rein',
    steps: [
      { id: 'stable_race_win', title: 'Win something', objective: 'Win a race.', doneLine: 'He does not train drivers who have only practised. You are past that.' },
      { id: 'stable_fit_part', title: 'Care for the instrument', objective: 'Buy and fit a workshop part (equip a non-stock part).', doneLine: 'A driver who looks at his own rig is no passenger.' },
      { id: 'stable_triga_win', title: 'The third horse', objective: 'Win a race with the Triga selected.', doneLine: 'Three horses, one hand, no panic. Grown, then.' },
    ],
    backstory: 'He drove for Prasina in his youth — nine wins, one wreck at the southern metae that took his friend\'s team and his own nerve in the same afternoon. He trains drivers now, and walks the spina before every race day, alone, at dawn.',
    cosmeticName: 'stable colours',
    trustedPerk: "Tomorrow's card — featured stable stock, seen a day early.",
    knownLine: 'Speak low. The horses know your step now — that is rarer than you think.',
    trustedLine: 'Water them before yourself, always. You do. That is why they answer you.',
  },
  {
    role: 'faber',
    title: 'True Circles',
    steps: [
      { id: 'faber_reinforced', title: 'True circles', objective: 'Fit the Reinforced wheels (450g).', doneLine: 'A circle is a moral position. Yours rolls true.' },
      { id: 'faber_race_fitted', title: 'Prove the fit', objective: 'Win a race on a fitted non-stock part.', doneLine: 'She held her line at the metae. Measured, not hoped.' },
      { id: 'faber_second_slot', title: 'The whole rig', objective: 'Fit a non-stock part in a second slot (finish, axle, harness or chassis).', doneLine: 'Wheels and the rest agree now. I don\'t sell maybes — you don\'t drive them.' },
    ],
    backstory: 'A wheelwright who believes a circle is a moral position, and measures every promise twice.',
    cosmeticName: "Rotarius's chalk-mark",
    trustedPerk: 'The fit report — exact clearance numbers for any wheel variant.',
    knownLine: 'Mind the shavings. She still rolls straight — I checked your line myself.',
    trustedLine: 'Bring her back when she doesn\'t. For you, the bench is always clear.',
  },
  {
    role: 'host',
    title: 'A Room Kept',
    steps: [
      { id: 'host_rest_hurt', title: 'Rest, friend', objective: 'Rest at the Caravanserai while injured.', doneLine: 'No problem, friend. The pallet knows the shape of a hurt man.' },
      { id: 'host_rest_quietus', title: 'The quiet day', objective: 'Rest at the Caravanserai on Dies Quietus.', doneLine: 'The city keeps its voice down, and so does my house. Sleep well.' },
      { id: 'host_rest_after_boss', title: 'After the big one', objective: 'Rest at the Caravanserai after losing to a boss.', doneLine: 'You climbed my stairs like a man with years left. I can price that.' },
    ],
    backstory: 'A host of the desert roads who has lodged fighters for thirty years and can price a man\'s remaining career from how he climbs the stairs.',
    cosmeticName: 'the painted palm on your door',
    trustedPerk: 'The honest reckoning — your exact post-rest state before you pay.',
    knownLine: 'Your usual pallet is free, friend, and the noisy Romans are at the far end.',
    trustedLine: 'Your room is kept. Lamp lit, door painted, no questions — friend.',
  },
  {
    role: 'priest',
    title: "Fortuna's Bookkeeping",
    steps: [
      { id: 'priest_alms', title: 'Leave an offering', objective: 'Leave alms at the Shrine of Fortuna.', doneLine: 'Fortuna hears everyone. She noted that.' },
      { id: 'priest_alms_fortunae', title: "Her day", objective: 'Leave alms on Dies Fortunae.', doneLine: 'Smoke in the street, and your coin among it. She keeps accounts.' },
      { id: 'priest_win_alms_day', title: 'The account settles', objective: 'Win a duel on a day you left alms.', doneLine: 'Kind or ill, it was yours — and you won anyway. Interesting.' },
    ],
    backstory: 'A priestess who insists Fortuna keeps accounts and that she is merely her clerk.',
    cosmeticName: 'a laurel sprig charm',
    trustedPerk: 'The read omen — she names the day\'s temper before you offer. Nothing about chance changes; only knowledge does.',
    knownLine: 'She turned her face from you once, and you won anyway. She remembers that.',
    trustedLine: 'Fortuna\'s clerk keeps your page open now. Spend it well.',
  },
  {
    role: 'factor',
    title: 'The Long Ledger',
    steps: [
      { id: 'factor_prestige1', title: 'The rare shelf', objective: 'Buy a piece from the Elite Merchant House.', doneLine: 'You are expected — eventually, everyone with gold is.' },
      { id: 'factor_sell_tempered', title: 'The reckoning', objective: 'Sell a tempered item back through the market.', doneLine: 'Temper gold, accounted to the copper. The ledger approves.' },
      { id: 'factor_prestige2', title: 'A second piece', objective: 'Buy a second piece from the Elite Merchant House.', doneLine: 'Twice at my counter. The Vipers wait better than you do — barely.' },
    ],
    backstory: 'A factor who has never once raised his voice or lowered a price, and keeps the city\'s real history in a private ledger he will never show you.',
    cosmeticName: 'the ledger-black ribbon',
    trustedPerk: 'The open ledger — your exact sell-back value for anything you carry.',
    knownLine: 'The rare shelf remembers your purse. So do I.',
    trustedLine: 'Your account is in the long ledger now. That is not a small thing.',
  },
  {
    // Shipped chain (diceTrail.ts) — mirrored for familiarity, never re-paid.
    role: 'tavern',
    title: 'Quiet Dice',
    steps: [
      { id: 'tavern_true_thing', title: 'Buy a true thing', objective: 'Buy a rumour from Aelia Prisca (15g).', doneLine: 'You pay for information, not just wine. Noted.' },
      { id: 'tavern_champion', title: 'His champion, then', objective: "Win a duel against the cheat's named champion.", doneLine: 'He talks when he loses. He talked.' },
      { id: 'tavern_tell_me', title: 'Tell me what he said', objective: 'Return to her counter after the win.', doneLine: 'Now. About the dice.' },
    ],
    backstory: 'The cheat\'s ring ruined her brother — a fighter who owed the table money he never borrowed, at dice that never rolled honest. She keeps the Golden Palm\'s floor clean and its cellar locked, and waited two years for a regular with a sword arm and no debts.',
    cosmeticName: 'the house cup',
    trustedPerk: 'The read board — tomorrow\'s talk, names only. (No price is touched.)',
    knownLine: 'Sit where I can see you. Your cup is the one that isn\'t watered — much.',
    trustedLine: 'The dice roll quieter for a friend of the house. Yours is the house cup now.',
  },
  {
    // Shipped chain (librarianChain.ts) — mirrored, never re-paid.
    role: 'librarian',
    title: 'The Name in the Stone',
    steps: [
      { id: 'librarian_read', title: 'Read what is written', objective: 'Open the Codex and read an entry.', doneLine: 'Every name here was earned. Yours is coming.' },
      { id: 'librarian_add_line', title: 'Add a line yourself', objective: 'Defeat a rival your Codex still shows as not yet faced.', doneLine: 'A fresh sheet, in my hand. First victories get clean parchment.' },
      { id: 'librarian_name', title: 'Come back with a name', objective: 'Return to Dionysios at Veteran rank.', doneLine: 'Your name, in the current laurel list. I wrote it while you watched.' },
    ],
    backstory: 'He catalogued the library for forty years — including, once, a champion whose page he copied out three times because he admired the hand it was written in. He will not say whose.',
    cosmeticName: "scribe's vellum",
    trustedPerk: 'The Codex-gap pointer — he names the nearest unwritten line in person.',
    knownLine: 'Your name is in the new lists. Third page — rising.',
    trustedLine: 'First page soon, if the sand agrees. I have the ink ready.',
  },
];

const CHAIN_BY_ROLE = new Map(KEEPER_CHAINS.map((c) => [c.role, c]));
export function keeperChainFor(idOrRole: unknown): KeeperErrandChain | undefined {
  const role = keeperRoleOf(idOrRole);
  return role ? CHAIN_BY_ROLE.get(role) : undefined;
}

/* ── resolving ───────────────────────────────────────────────────────────── */

function cleanCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

function cleanIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const v of value) {
    if (typeof v === 'string' && v && !out.includes(v)) out.push(v);
  }
  return out;
}

function storedRecord(
  profile: PlayerProfile | null | undefined,
  role: string
): KeeperFamiliarityRecord {
  const keepers = profile?.records?.keepers;
  if (!keepers || typeof keepers !== 'object' || Array.isArray(keepers)) return {};
  const rec = (keepers as Record<string, unknown>)[role];
  if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return {};
  return rec as KeeperFamiliarityRecord;
}

export interface KeeperState {
  role: string;
  keeperId: string;
  visits: number;
  deals: number;
  errandSteps: number;
  score: number;
  tier: KeeperTier;
  stepsDone: string[];
  heard: string[];
  counters: Record<string, number>;
  cosmetic: boolean;
  chain?: KeeperErrandChain;
  /** Index of the current step, or steps.length when the chain is complete. */
  currentStepIndex: number;
  chainComplete: boolean;
}

/** The one pure resolver (keeper-lives §1.1). Unknown keeper: undefined. */
export function resolveKeeperState(
  profile: PlayerProfile | null | undefined,
  idOrRole: unknown
): KeeperState | undefined {
  const role = keeperRoleOf(idOrRole);
  if (!role) return undefined;
  const rec = storedRecord(profile, role);
  const visits = cleanCount(rec.v);
  const deals = cleanCount(rec.d);
  const stepsDone = cleanIds(rec.steps);
  // e is stored, but steps are the evidence: never let a malformed e outrun them
  // for chain keepers, and never let it fall behind completed steps either.
  const errandSteps = Math.max(cleanCount(rec.e), stepsDone.length);
  const score = visits + deals + 3 * errandSteps;
  const tier: KeeperTier =
    score >= TRUSTED_SCORE && errandSteps >= 1
      ? 'trusted'
      : score >= KNOWN_SCORE
        ? 'known'
        : 'stranger';
  const chain = CHAIN_BY_ROLE.get(role);
  const counters: Record<string, number> = {};
  if (rec.c && typeof rec.c === 'object' && !Array.isArray(rec.c)) {
    for (const [k, v] of Object.entries(rec.c)) counters[k] = cleanCount(v);
  }
  const currentStepIndex = chain
    ? chain.steps.findIndex((s) => !stepsDone.includes(s.id))
    : -1;
  return {
    role,
    keeperId: KEEPER_ID_BY_ROLE[role],
    visits,
    deals,
    errandSteps,
    score,
    tier,
    stepsDone,
    heard: cleanIds(rec.heard),
    counters,
    cosmetic: rec.cosmetic === true,
    chain,
    currentStepIndex: chain
      ? currentStepIndex === -1
        ? chain.steps.length
        : currentStepIndex
      : -1,
    chainComplete: !!chain && chain.steps.every((s) => stepsDone.includes(s.id)),
  };
}

/** Tier greeting for Known/Trusted, else undefined (caller keeps its own line). */
export function keeperTierLine(
  profile: PlayerProfile | null | undefined,
  idOrRole: unknown
): string | undefined {
  const state = resolveKeeperState(profile, idOrRole);
  if (!state || state.tier === 'stranger') return undefined;
  if (state.chain) {
    return state.tier === 'trusted' ? state.chain.trustedLine : state.chain.knownLine;
  }
  const keeper = getKeeper(state.keeperId);
  if (!keeper) return undefined;
  return state.tier === 'trusted'
    ? `${keeper.name.split(',')[0]} knows you well now — a trusted face at this counter.`
    : `A known face at this counter now. ${keeper.repeatLines[0] ?? ''}`.trim();
}

/* ── events ──────────────────────────────────────────────────────────────── */

export type KeeperEvent =
  | { kind: 'visit'; keeperId: string }
  | { kind: 'deal'; keeperId: string }
  | { kind: 'treatment' }
  | { kind: 'rest'; injured: boolean; dayName?: string }
  | { kind: 'temper'; itemId: string; level: number }
  | {
      kind: 'duel';
      won: boolean;
      injuredBefore: boolean;
      weaponTemper: number;
      doctoreTestPassed?: boolean;
      lostToBoss?: boolean;
    }
  | { kind: 'training' }
  | { kind: 'palmaBuy' }
  | { kind: 'consumableBuy'; itemId: string }
  | { kind: 'consumableUse' }
  | { kind: 'alms'; dayName?: string }
  | { kind: 'race'; won: boolean; teamSize: number; fittedNonStock: boolean }
  | { kind: 'chariotPartBuy'; partId: string }
  | { kind: 'chariotPartEquip'; partId: string; slot: string }
  | { kind: 'storefrontBuy'; shopId: string }
  | { kind: 'sell'; tempered: boolean }
  | { kind: 'intelBuy' };

const STOREFRONT_ROLE: Readonly<Record<string, string>> = {
  forge: 'smith',
  armorer: 'armorer',
  bazaar: 'bazaar',
  merchant: 'factor',
};

interface Draft {
  keepers: Record<string, KeeperFamiliarityRecord>;
  changed: boolean;
  laudes: number;
}

function draftOf(profile: PlayerProfile): Draft {
  const stored = profile.records?.keepers;
  const keepers: Record<string, KeeperFamiliarityRecord> = {};
  if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
    for (const [role, rec] of Object.entries(stored)) {
      if (rec && typeof rec === 'object' && !Array.isArray(rec)) {
        keepers[role] = {
          ...(rec as KeeperFamiliarityRecord),
          steps: cleanIds((rec as KeeperFamiliarityRecord).steps),
          heard: cleanIds((rec as KeeperFamiliarityRecord).heard),
          c: { ...((rec as KeeperFamiliarityRecord).c ?? {}) },
        };
      }
    }
  }
  return { keepers, changed: false, laudes: 0 };
}

function recOf(draft: Draft, role: string): KeeperFamiliarityRecord {
  if (!draft.keepers[role]) draft.keepers[role] = { steps: [], heard: [], c: {} };
  return draft.keepers[role];
}

function bump(draft: Draft, role: string, field: 'v' | 'd'): void {
  const rec = recOf(draft, role);
  rec[field] = cleanCount(rec[field]) + 1;
  draft.changed = true;
}

function count(draft: Draft, role: string, key: string): number {
  const rec = recOf(draft, role);
  rec.c = rec.c ?? {};
  rec.c[key] = cleanCount(rec.c[key]) + 1;
  draft.changed = true;
  return rec.c[key];
}

function currentStepId(draft: Draft, role: string): string | undefined {
  const chain = CHAIN_BY_ROLE.get(role);
  if (!chain) return undefined;
  const done = cleanIds(recOf(draft, role).steps);
  return chain.steps.find((s) => !done.includes(s.id))?.id;
}

/** Complete the CURRENT step only (sequential). Pays Laudes unless mirrored. */
function completeStep(
  draft: Draft,
  role: string,
  stepId: string,
  pay = true
): boolean {
  if (currentStepId(draft, role) !== stepId) return false;
  const rec = recOf(draft, role);
  rec.steps = [...cleanIds(rec.steps), stepId];
  rec.e = Math.max(cleanCount(rec.e), rec.steps.length);
  draft.changed = true;
  const chain = CHAIN_BY_ROLE.get(role)!;
  const complete = chain.steps.every((s) => rec.steps!.includes(s.id));
  if (complete) rec.cosmetic = true;
  if (pay) {
    draft.laudes += ERRAND_STEP_LAUDES + (complete ? ERRAND_CHAIN_BONUS_LAUDES : 0);
  }
  return true;
}

/**
 * Mirror the two already-shipped chains into familiarity. Their own modules
 * already paid Laudes + cosmetic; this writes steps/e/cosmetic ONLY, and only
 * forward — a completed shipped chain can never be un-completed here.
 */
function syncShippedChains(profile: PlayerProfile, draft: Draft): void {
  const story = profile.story;
  if (story?.diceTrail?.boardOpen === true) {
    for (const step of CHAIN_BY_ROLE.get('tavern')!.steps) {
      completeStep(draft, 'tavern', step.id, false);
    }
  } else if (Array.isArray(profile.intel) && profile.intel.length > 0) {
    completeStep(draft, 'tavern', 'tavern_true_thing', false);
  }
  if (story?.librarianChain?.closed === true) {
    for (const step of CHAIN_BY_ROLE.get('librarian')!.steps) {
      completeStep(draft, 'librarian', step.id, false);
    }
  } else if (story?.librarianChain?.codexRead === true) {
    completeStep(draft, 'librarian', 'librarian_read', false);
  }
  // Smith retro-credit: a tempered item on the save is proof of steps 1–2
  // (a +3 item necessarily passed +1). Step 3 still needs its duel.
  const temperLevels = Object.values(profile.temper ?? {}).filter(
    (n): n is number => typeof n === 'number' && Number.isFinite(n)
  );
  if (temperLevels.some((n) => n >= 1)) completeStep(draft, 'smith', 'smith_temper1');
  if (temperLevels.some((n) => n >= 3)) completeStep(draft, 'smith', 'smith_temper3');
  if (story?.doctoreTestPassed === true) {
    completeStep(draft, 'doctore', 'doctore_test');
  }
  // Factor: two prestige buys already counted settle step 3 once step 2 lands.
  if (cleanCount(recOf(draft, 'factor').c?.prestigeBuys) >= 2) {
    completeStep(draft, 'factor', 'factor_prestige2');
  }
}

/**
 * The one writer. Feed it a real event from a shipped handler; it returns a
 * new profile (same save, one write by the caller) or the SAME profile when
 * the event changes nothing. Never touches gold, prices, stats or stock.
 */
export function applyKeeperEvent(
  profile: PlayerProfile | null | undefined,
  event: KeeperEvent
): PlayerProfile {
  if (!profile) return profile as unknown as PlayerProfile;
  const draft = draftOf(profile);
  syncShippedChains(profile, draft);
  const day = resolveTimeState(profile).day;

  switch (event.kind) {
    case 'visit': {
      const role = keeperRoleOf(event.keeperId);
      if (!role) break;
      const rec = recOf(draft, role);
      if (rec.lv !== day) {
        rec.lv = day;
        bump(draft, role, 'v');
      }
      break;
    }
    case 'deal': {
      const role = keeperRoleOf(event.keeperId);
      if (role) bump(draft, role, 'd');
      break;
    }
    case 'treatment':
      bump(draft, 'medica', 'd');
      completeStep(draft, 'medica', 'medica_treated');
      break;
    case 'rest': {
      bump(draft, 'host', 'd');
      if (event.injured) completeStep(draft, 'host', 'host_rest_hurt');
      if (event.dayName === 'Dies Quietus') {
        completeStep(draft, 'host', 'host_rest_quietus');
      }
      if (cleanCount(recOf(draft, 'host').c?.bossLoss) > 0) {
        completeStep(draft, 'host', 'host_rest_after_boss');
      }
      break;
    }
    case 'temper': {
      bump(draft, 'smith', 'd');
      if (event.level >= 1 && completeStep(draft, 'smith', 'smith_temper1')) {
        recOf(draft, 'smith').mark = event.itemId;
      }
      const mark = recOf(draft, 'smith').mark;
      if (event.level >= 3 && (!mark || mark === event.itemId)) {
        completeStep(draft, 'smith', 'smith_temper3');
      }
      break;
    }
    case 'duel': {
      if (event.injuredBefore) {
        if (currentStepId(draft, 'medica') === 'medica_hurt_duels') {
          if (count(draft, 'medica', 'hurtDuels') >= 3) {
            completeStep(draft, 'medica', 'medica_hurt_duels');
          }
        } else if (event.won) {
          completeStep(draft, 'medica', 'medica_win_hurt');
        }
        // A win while hurt during step 2 also proves step 3's deed; credit it
        // once step 2 closes rather than demanding a fourth hurt duel.
        if (event.won) count(draft, 'medica', 'hurtWins');
        if (cleanCount(recOf(draft, 'medica').c?.hurtWins) > 0) {
          completeStep(draft, 'medica', 'medica_win_hurt');
        }
      }
      if (event.won && event.weaponTemper >= 3) {
        completeStep(draft, 'smith', 'smith_prove');
      }
      if (event.doctoreTestPassed) completeStep(draft, 'doctore', 'doctore_test');
      if (!event.won && event.lostToBoss) count(draft, 'host', 'bossLoss');
      if (event.won && recOf(draft, 'priest').mark === String(day)) {
        completeStep(draft, 'priest', 'priest_win_alms_day');
      }
      break;
    }
    case 'training':
      bump(draft, 'doctore', 'd');
      if (currentStepId(draft, 'doctore') === 'doctore_train5') {
        if (count(draft, 'doctore', 'training') >= 5) {
          completeStep(draft, 'doctore', 'doctore_train5');
        }
      }
      break;
    case 'palmaBuy':
      bump(draft, 'doctore', 'd');
      completeStep(draft, 'doctore', 'doctore_palma');
      break;
    case 'consumableBuy':
      bump(draft, 'bazaar', 'd');
      if (event.itemId === 'field_poultice') completeStep(draft, 'bazaar', 'bazaar_poultice');
      if (event.itemId === 'medicus_salve') completeStep(draft, 'bazaar', 'bazaar_salve');
      break;
    case 'consumableUse':
      completeStep(draft, 'bazaar', 'bazaar_use');
      break;
    case 'alms':
      bump(draft, 'priest', 'd');
      recOf(draft, 'priest').mark = String(day);
      draft.changed = true;
      completeStep(draft, 'priest', 'priest_alms');
      if (event.dayName === 'Dies Fortunae') {
        completeStep(draft, 'priest', 'priest_alms_fortunae');
      }
      break;
    case 'race':
      if (event.won) {
        completeStep(draft, 'stablemaster', 'stable_race_win');
        if (event.teamSize === 3) completeStep(draft, 'stablemaster', 'stable_triga_win');
        if (event.fittedNonStock) completeStep(draft, 'faber', 'faber_race_fitted');
      }
      break;
    case 'chariotPartBuy':
      bump(draft, 'faber', 'd');
      count(draft, 'faber', 'partsBought');
      break;
    case 'chariotPartEquip': {
      const nonStock = !event.partId.endsWith('_stock') && event.partId !== 'wheels_standard';
      if (!nonStock) break;
      if (event.partId === 'wheels_reinforced') {
        completeStep(draft, 'faber', 'faber_reinforced');
      }
      completeStep(draft, 'stablemaster', 'stable_fit_part');
      const faber = recOf(draft, 'faber');
      const slots = new Set((faber.mark ?? '').split(',').filter(Boolean));
      if (!slots.has(event.slot)) {
        slots.add(event.slot);
        faber.mark = [...slots].join(',');
        draft.changed = true;
      }
      if (slots.size >= 2) completeStep(draft, 'faber', 'faber_second_slot');
      break;
    }
    case 'storefrontBuy': {
      const role = STOREFRONT_ROLE[event.shopId];
      if (!role) break;
      bump(draft, role, 'd');
      if (role === 'factor') {
        const buys = count(draft, 'factor', 'prestigeBuys');
        completeStep(draft, 'factor', 'factor_prestige1');
        if (buys >= 2) completeStep(draft, 'factor', 'factor_prestige2');
      }
      break;
    }
    case 'sell':
      if (event.tempered) {
        bump(draft, 'factor', 'd');
        completeStep(draft, 'factor', 'factor_sell_tempered');
        if (cleanCount(recOf(draft, 'factor').c?.prestigeBuys) >= 2) {
          completeStep(draft, 'factor', 'factor_prestige2');
        }
      }
      break;
    case 'intelBuy':
      bump(draft, 'tavern', 'd');
      completeStep(draft, 'tavern', 'tavern_true_thing', false);
      break;
  }

  if (!draft.changed) return profile;
  const next: PlayerProfile = {
    ...profile,
    records: { ...(profile.records ?? {}), keepers: draft.keepers },
  };
  return draft.laudes > 0 ? withLaudes(next, draft.laudes) : next;
}
