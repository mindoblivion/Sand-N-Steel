# SHIP.md — Sand & Steel v1.0: the Launch Definition

*Director's Office · Oct 19 2026 · Closes GAP-2 in `game-craft-playbook.md` (GC14: a standing ship definition + cut list, maintained in calm weather).*

**What this file is:** the single answer to "what is Sand & Steel v1.0, and what is explicitly NOT in it?" Every other document in this folder is a queue, a ladder, or a design. This one is a *scope*. If a feature is not on the IN list, it is not in v1.0 — no matter how designed, pitched, or beloved it is.

**How it changes:** cutting or adding a line is a one-line edit plus a dated entry in the Amendment Log (§6). After the feature freeze (§4), the freeze rule governs. Lines marked **[DIRECTOR TO RATIFY]** are genuine judgment calls the drafting office has decided provisionally so the document is complete — they stand until the Director strikes or confirms them *in this file*. They are flagged, never hidden. **All six lines flagged at creation were confirmed by the Director on Oct 19 2026 and now read [RATIFIED — Director, Oct 19 2026]; the drafting rulings stand as written (Amendment Log, §6).**

**Status key:** BUILT = merged and in the game · BUILDING = in a Base Code run now · DESIGNED = full ladder/design written, not yet built · QUEUED = commissioned on an asset bench.

---

## 1. v1.0 in one paragraph

Sand & Steel v1.0 is the complete gladiator game the North Star describes: a first-time player creates a gladiator, swears the oath, fights a full duel ladder against named rivals and mechanically distinct bosses in a designed arena, earns and spends gold across shops that each have a purpose, heals real injuries, rises through fame ranks the game actually reads, and races chariots — against rival aurigae, for purses — on a measured Roman circuit in the team they bought and selected at the workshop. The city looks like a Roman city, the light moves as they play, every building has a keeper who knows their name by the end, and none of it contains a stub, a fake door, or a system the game doesn't explain. It ships on Google Play as a Capacitor package (superseding the original TWA plan — see Amendment Log, Dec 8 2026) of the same build that runs on PC.

---

## 2. THE IN LIST — what v1.0 contains

### 2.1 The shipped foundation (already the game — carried into v1.0)

| Item | Source | Status |
|---|---|---|
| Title screen, Firebase auth (email + 4 OAuth), Play as Guest | shipped product | BUILT |
| Character creation, profile saves (localStorage) + user-initiated Drive backup | shipped product | BUILT |
| 3D city hub — 21 interaction locations, fast travel, TouchControls, Lefty/Righty | shipped product | BUILT |
| Duel combat — centralized formulas, combo + crowd-hype, 8 rivals, 4 bosses (one mechanic each) | shipped product | BUILT |
| Tournament ladder, training, character sheet | shipped product | BUILT |
| Chariot workshop — Biga default; Triga 750g / Quadra 1,500g; unlock ≠ select; wheels + finishes | shipped product | BUILT |

### 2.2 Racing — the second signature mode, complete through Stage 2

| Item | Source ladder | Status |
|---|---|---|
| Race entry point + read-only PreRacePanel, wired to selected config | Stage 1 Slice 0 | BUILT |
| Race scene + pure state machine, countdown, HUD, abort-to-city | Stage 1 Slice 1 | BUILDING |
| Drivable chariot — movement, touch + keyboard parity, collision, chase cam | Stage 1 Slice 2 (mobile-racing MR findings folded in: corner clusters, no invisible zones, mirrored clusters, in-race teaching, manual throttle) | DESIGNED |
| Circuit data, checkpoints, laps, wrong-way (per `circuit-spec.md`) | Stage 1 Slice 3 | DESIGNED |
| Results, retry, safe exit (session-only) | Stage 1 Slice 4 | DESIGNED |
| Studio-horse Biga team rendered in-race (pin amended deliberately) | Stage 1 Slice 5 | DESIGNED |
| Faction rival data + start grid | Stage 2 Slice 2A | DESIGNED |
| Rival AI drivers (line, windows, one-move defense) | Stage 2 Slice 2B | DESIGNED |
| Incidents: wheel contact, trace tangles, fault | Stage 2 Slice 2C | DESIGNED |
| Horse stamina system | Stage 2 Slice 2D | DESIGNED |
| Circuit ladder (District 3 laps / League 5 laps), race card, Fortuna's Hand (disclosed, capped, off at the top), **results write — racing's first save write** | Stage 2 Slice 2E | DESIGNED |
| In-world lap counters + season grudge hooks | Stage 2 Slice 2F | DESIGNED |
| **Selected-formation racing: Triga and Quadra teams render and race in-race; `raceEffect` part/horse effects consumed by races** | Stage 3 (formation rendering + consumption) | DESIGNED **[RATIFIED — Director, Oct 19 2026]** — *Drafting office ruling: IN. The workshop already sells Triga (750g) and Quadra (1,500g) in the shipped catalogue; a v1.0 that takes the gold and races a Biga anyway is a fake door and fails the North Star. If this line slips, the launch gate (§5) requires the fallback — purchases gated with honest copy — never silence. The Director may strike this line only together with that fallback.* |

### 2.3 The Colosseum — duels finished as a system

| Item | Source ladder | Status |
|---|---|---|
| Armaturae (7 classes), Doctrinae signatures, Palmae (16 earned traits) — data, resolvers, creation wiring, combat plumbing, UI | Characters ladder P1, P2, P3a, P4, P5 | DESIGNED |
| Rival ladder identities + 4 new rivals (Brutus, Naija, Kallias, the Pale Twins); all 8 existing rivals untouched | Characters §2.5 / P4 | DESIGNED |
| New Colosseum boss types: Marcellin the Beastmaster, the Cotta brothers, Varro the Mirage, Gnaeus the Gilded | Boss rosters D-ladder (D-1…D-4) | DESIGNED |
| Colosseum challenge slices (grudges, published ramps, Embolden as designed) | Challenge C-A…C-D | DESIGNED |
| Combat feel: hit-stop/shake by outcome, staged results ceremony, crowd voice/motion, pooled impacts, boss moments (boss-gated) | Combat Feel CF-1…CF-6 | DESIGNED |
| Mobile-combat reference findings, as routed ADOPT/ADAPT in `mobile-combat-reference.md` | Research pass | DESIGNED |

### 2.4 Progression & economy — the lattice

| Item | Source ladder | Status |
|---|---|---|
| Armor ladder fill (bronze→iron→steel→gilded, 10 pieces) | Progression P0 | DESIGNED |
| Tempering (+1→+3) | Progression P1 | DESIGNED |
| Fame made real: `deriveRank` at read time (retroactive), Triumphs as the fame sink | Progression P2 + Wave A8 | DESIGNED |
| Chariot catalogue expansion — axle/harness/chassis slots, 9 parts (`raceEffect` data) | Progression P3 | DESIGNED |
| Horse grades + conditioning (whole-team) | Progression P4 | DESIGNED |
| Facilities (stable/yard/workshop tracks) | Progression P5 | DESIGNED |
| Lattice UI wiring (surfaces last, by design) | Progression P6 | DESIGNED |

### 2.5 Shops & completion — no hollow storefronts

| Item | Source ladder | Status |
|---|---|---|
| Storefront split: distinct catalogues per building; sell in the Armory | Shops S1, S2, S3 | DESIGNED |
| Injury loop finished: injuries inflicted, Medical House cures, Caravanserai Rest | Shops S4, S5 | DESIGNED |
| Bazaar consumables real; Tavern rumours sell the deep card; Spiked/Bladed wheels admitted at 600/800g | Shops S6, S7, S8 | DESIGNED |
| Polish Pack — 6 values/copy fixes, one prompt | Rework register §3 | DESIGNED (staged; fires after Slice 1) |
| UNOWNED safety trio as one prompt: New Character overwrite confirmation, save-load validation with honest failure, joystick dead zone | Rework register (UNOWNED rows) | DESIGNED |

### 2.6 World, light & air — the game must look amazing

| Item | Source ladder | Status |
|---|---|---|
| Orange cast removed from city lighting | Visual fix P0 | BUILT |
| Entrance signs placed (all 10); cypress rebuild; caster diet | Visual fixes P1, P2, P3 | DESIGNED |
| Atmosphere ladder: sky/sun/fog, palette module, district grounds, vegetation, civic dressing + heraldry, district dressing, air & motion | Atmosphere A1…A7 | DESIGNED |
| Licensed audio pack integrated (7 music slots + SFX core, CREDITS.md shipped) | Atmosphere A8 (pack staged + verified) | QUEUED |
| Day/night cycle: 7 phases on one shared day counter (drives light, Ludi calendar, Morning Acta, rest) | Day/night T0…T3 | DESIGNED |
| Arena interiors designed end-to-end (crowd, sand, gates split, velarium sector; circus dressing) | Arena interior AI-1…AI-5 | DESIGNED |
| City plan: streets + forum completion, pompa dressing, infill, edges/pomerium | City plan CP-1…CP-4 (CP-5's single conditional move only if the P2 measurement fires it) | DESIGNED |
| Forge Wave 3 set (signs batch, faction banners/standards, spina lap counters, velarium kit) + crowd figure kit | Roman Forge / asset backlog | QUEUED |

### 2.7 People & the Road — the city learns your name

| Item | Source | Status |
|---|---|---|
| 20 building keepers: registry, first-visit briefings (= clarity briefings), portrait plates | Keepers K1 | DESIGNED |
| Keeper familiarity (derived tiers, one honest perk each) + keeper gossip keyed to player deeds | Keeper-lives design | DESIGNED |
| Keeper errand chains — the five fully-designed chains (Medica, Librarian, Smith, Tavern Keeper, Stablemaster) | Keeper-lives §3 | DESIGNED **[RATIFIED — Director, Oct 19 2026]** — *Drafting office ruling: the five full chains are IN; the eight template chains are OUT (§3). Thirteen chains is a content expansion, not a launch requirement; the five carry the system's proof. Director may expand the IN list chain-by-chain in the Amendment Log.* |
| The Road of Glory: derived stages, the Oath, banner, milestones | Road RG-1…RG-3 | DESIGNED |
| Campaign spine "From Sand to Laurel" + Primus Palus | Pitch Wave A2 | DESIGNED |
| Fortuna's Omen; hub side stories (all three; the first questline is the floor); Corpus et Origo | Pitch Wave A1, A3, A4 | DESIGNED |
| The Codex (incl. Clarity's "How Things Work" shelf); Victory Cards | Pitch Wave A5, A6 | DESIGNED |
| The First Sixty Seconds | Pitch Wave A7 | DESIGNED |
| Aemulus, Core — Mercy or Glory + Grudge Bouts | Pitch Wave A9 | DESIGNED |
| Ludi Calendar Phase A + Morning Acta (no modifiers — Phase B is OUT) | Pitch Wave A11 | DESIGNED |

### 2.8 Clarity, motion, performance — the bars, enforced

| Item | Source ladder | Status |
|---|---|---|
| Clarity ladder end-to-end: CoachCard foundation, creation/hub honesty, Doctore beats, shop legibility, briefings for all 21 locations, Codex shelf, racing teaching, fame/rank legibility | Clarity CL-1…CL-8 | DESIGNED |
| Screen motion language (tokens, panel/tab/shop/results motion, reduced-motion honoured) | Screen motion MO-1…MO-6 | DESIGNED |
| Performance ladders to budget: duel 60 fps / ≤120 calls, city 30 fps floor / ≤250 calls, DPR ≤1.5, adaptive quality | PA-1…PA-4 + SF-1…SF-6 | DESIGNED (budgets are a launch gate, §5) |

### 2.9 Release — the Play version exists

| Item | Source | Status |
|---|---|---|
| PWA hardening: manifest + icons, service worker + offline shell, account deletion + privacy surfaces | Play readiness PR-1, PR-2, PR-3 (PR-4 conditional on device auth testing) | DESIGNED |
| Golden save-fixture corpus in the test suite (GC20) | Playbook GAP-4 fix | DESIGNED |
| Capacitor packaging (Capacitor 8.6.0, targetSdk/compileSdk 36, minSdk 24, AAB via `.github/workflows/android-release.yml`, Play App Signing), paperwork, listing assets | Play readiness §§5–6 | BUILT (workflow + android/ in repo; signing secrets Walter-only, §5) |

---

## 3. THE OUT LIST — explicitly NOT in v1.0 (post-launch updates)

| Item | Source | Why it's out |
|---|---|---|
| **All of Pitch Wave B** — Factio/Faction Laurel, Iuga, Ghosts of the Circus, Favores Deorum, Edicta, Aemulus Full, The Ludus Run, Amuleta, Regimen, the Crowd package, Colors & Rites, Speculum Fortunae, Audacia, Aerarium | Pitch board Wave B | **[RATIFIED — Director, Oct 19 2026]** — *Drafting office ruling: Wave B is Update 1's pool, entire. Several are Director's Picks (Favores, Iuga, Edicta) — picks for the roadmap, not for launch day. v1.0 = the core ladders + Wave A; a complete smaller game beats a sprawling one (North Star). Mechanics that already live inside a v1.0 ladder (e.g. Embolden in Challenge) stay with their ladder — this line excludes the Wave B packagings and systems, not ladder content.* |
| All of Pitch Wave C — The Rudis, Ludi Season, Ludi Phase B | Pitch board Wave C | Prestige/later by the board's own design; the Rudis needs a Legend-rank population that only exists after launch |
| The Faber's Bench (recipe crafting + Commission Work) | Pitch Wave A12 | **[RATIFIED — Director, Oct 19 2026]** — *Drafting office ruling: OUT. Wave A's heavyweight (C4) and a second forge-side system beside Tempering; v1.0's crafting story is Tempering, told well. First candidate for Update 1.* |
| Hermas "the Legend Returned" (post-Aurelius prestige boss) | Boss rosters A5/D-5 | **[RATIFIED — Director, Oct 19 2026]** — *Drafting office ruling: OUT. He is designed as the bout* beyond *the summit (fame ≥1,500 ∧ Aurelius defeated); almost no launch player can reach him, and he is the natural headline of the first content update. Aurelius remains v1.0's summit.* |
| Championship rung + the Champion's Circuit (Castor, Diodorus, the Wing, Seia Tertulla) | Boss rosters E-1…E-3 / Challenge Stage 2 top tier | **[RATIFIED — Director, Oct 19 2026]** — *Drafting office ruling: OUT to Update 1. v1.0 racing tops out at a complete League; the Championship is the prestige circuit and lands as the first racing update, with Fortuna's Hand off as designed. District + League are a full ladder, not a truncated one.* |
| Stateful doctrinae: Cast the Net + Twin Fangs | Characters P3b | Quarantined by its own design (stateful-hook risk); the passive fallback ships in P3a, so Retiarius and Dimachaerus are complete classes at launch |
| The Bookmaker (own-duel wagering) | Shops ladder v2 | Post-S7, higher-risk by design — and it flips the Play simulated-gambling declaration to YES (play-readiness D8 tripwire); not a launch-day complication |
| New Game Plus (any form) | Progression / reconciliation | The "+15% stats/cycle" shape is STRUCK (pitch-board ruling); NG+ itself stays undesigned-for-launch and unpromised |
| Keeper 3D figures (full cast; staged 6-keeper variant) | Keeper-lives §5 / Forge queue | 3D presence is future work by the design's own §4.5; v1.0 keepers are plates, briefings, familiarity, and gossip — the person is present in voice at launch, in body later |
| The eight template keeper errand chains | Keeper-lives §3 | See the ratify note in §2.7 |
| Atmosphere A9 half-res colour grade | Atmosphere ladder | Optional/stretch by its own label; default OFF |
| Aurelius plaza sighting (Road §5.4) | Road of Glory | Optional by its own design, honestly priced; not launch scope |
| Anything on the pitch board, in any research findings doc, or in any department's backlog that §2 does not name | — | The catch-all. If it isn't IN, it's OUT. New ideas arriving from today forward go to the pitch board only (GC14) and wait for a post-launch scope review |

---

## 4. THE FREEZE RULE

**When it starts.** The feature freeze begins the moment the Director declares a **freeze candidate**: a build on `colosseum-exterior-architecture` in which every §2 line is BUILT and the full validation battery is green. The declaration is a dated line in the Amendment Log (§6). There is exactly one freeze candidate line at a time; a failed launch gate (§5) returns the build to normal development and the freeze is re-declared when fixed.

**What "frozen" means.** After the freeze, the IN list is closed. Nothing enters the v1.0 build except:

1. **Bug fixes** — anything that makes shipped behaviour wrong, broken, or dishonest (including stub-sweep findings and rework-register BROKEN rows).
2. **Polish** — rework-register rows and feel/clarity fixes that change presentation or copy without adding a system.
3. **Play-checklist items** — packaging, paperwork, declaration, and listing work from `play-readiness.md`, plus fixes the closed test or Play review surfaces.
4. **Panel-blocking fixes** — playtest-panel findings the QA Lead rates launch-blocking under `playtest-panel.md`.

**What may never enter after the freeze:** a new system, a new ladder slice, a new boss/rival/keeper, a new currency, a save-shape change that isn't covered by the golden fixture corpus, or anything from §3 — however small it looks. "Small" is how freezes die.

**Who can break it.** The **Director only**, and only **in writing, in this file**: a dated Amendment Log entry naming the item, the reason, and what it displaces or delays. A verbal yes, a chat message, or another department's enthusiasm does not break the freeze. (Walter owns the project and may countermand anything, as always — his countermand is likewise recorded here so the scope stays honest.)

---

## 5. THE LAUNCH GATE — v1.0 ships when every line is true

**Play checklist (per `play-readiness.md`)**
- [ ] All 30 checklist rows PASS or formally closed: Console account live with app row `com.phatass.sandandsteel`; Capacitor Android build (targetSdk **36**, `android/variables.gradle`) produced by the manually triggered `.github/workflows/android-release.yml` (rehearsal or release), signature verified; PWA manifest + service worker merged (PR-1/PR-2, web build); account deletion + privacy surfaces merged (PR-3); Play App Signing enrolled, upload key in Walter's custody. Signing secrets (Walter-only, never generated by Pip, never in git/chat): production `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `ANDROID_UPLOAD_CERT_SHA256`; rehearsal `ANDROID_REHEARSAL_KEYSTORE_BASE64`, `ANDROID_REHEARSAL_KEYSTORE_PASSWORD`, `ANDROID_REHEARSAL_KEY_ALIAS`, `ANDROID_REHEARSAL_KEY_PASSWORD`, `ANDROID_REHEARSAL_CERT_SHA256`. No TWA/assetlinks requirement: Capacitor superseded TWA (Dec 8 2026 amendment); a custom domain is needed only if Walter chooses it for privacy/deletion hosting.
- [ ] Paperwork entered: privacy policy live, data-safety answers as drafted, IARC questionnaire run, declarations filed (no ads, no IAP, gambling per shipped content — Bookmaker is OUT, §3).
- [ ] Listing complete: title "Sand & Steel: Gladiator RPG" (27 chars), screenshots captured on Walter's real Android, listing text approved by Walter (publishes under his name).
- [ ] Closed test: **≥12 testers opted in continuously for 14 days** on the closed track, production application submitted only after a clean window (pool per `playtest-panel.md`).
- [ ] Device checks inside the package: five auth paths, airplane-mode launch (offline 200, no crash-equivalent), web-save continuity into the Capacitor package.

**Fun gates**
- [ ] Slice 2 FUN GATE passed and logged (`playtest-panel.md` §3) — heavy chariot, another lap, nothing core confused.
- [ ] Panel sessions held at Stage 1 close, Stage 2 close, and on the freeze candidate (full first session unaided: creation → oath → first duel → first race).
- [ ] Walter's expert Android acceptance walks done: spawn → forum → Colosseum → circus on foot; one duel and one full race on the freeze candidate; PC parity spot-check.

**Saves & correctness**
- [ ] Golden save corpus green: every shipped profile shape loads (GC20 fixtures), and "fixtures green" is in the validation block of any save-touching change.
- [ ] Full battery green on the freeze candidate: `bun test` · `collisionTests` · `lint` · `build` · `git diff --check`.
- [ ] QA stub sweep (Clarity §6.2) clean on the freeze candidate: no fake doors, no unowned stubs.

**Audio**
- [ ] Ear-check held on device (GAP-7): title / city / duel / boss / victory / defeat each carry a filed verdict (keep / re-cut / replace) before the A8 integration merges; CREDITS.md ships in-game and in the listing.

**Performance**
- [ ] Budgets met on the S24: duel 60 fps, city 30 fps floor, draw-call and DPR caps, per `performance-budget.md` — measured, not previewed.

---

## 6. AMENDMENT LOG

*One line per change. Cutting something in calm weather is the cheapest insurance in game development (GC14) — this log is where it happens. Freeze breaks (§4) are recorded here and marked FREEZE-BREAK.*

| Date | Change | Reason |
|---|---|---|
| Oct 19 2026 | SHIP.md created: v1.0 defined as §2; §3 excluded; 6 lines flagged [DIRECTOR TO RATIFY] | GAP-2 fix (game-craft-playbook) |
| Oct 19 2026 | All 6 flagged lines RATIFIED as written — selected-formation racing IN (§2); keeper errand chains 5 IN / 8 OUT; Pitch Wave B OUT entire; Faber's Bench OUT; Hermas OUT; Championship rung + Champion's Circuit OUT (Update 1 unless a line says otherwise) | Director review: each ruling consistent with the North Star — no fake doors (formations already sold must race), a complete smaller game over a sprawling one, Aurelius remains the v1.0 summit |
| Oct 19 2026 | Indie-success Class-B attachments recorded: IS6 — shareable artefacts (ghost-code URLs per WG16, Victory Cards) are protected from freeze cuts under §4; IS12 — Morning Acta as the in-world changelog + a written month-one weekly patch cadence, noted against the §5 launch gate | indie-success-findings.md, Top Implementation List; Director adoption under Walter's implementation order |
| Oct 20 2026 | Walter's finishing directive recorded: the campaign spine (§2.7, Wave A2) is confirmed as ONE unified story interleaving Colosseum and Circus progression — not two parallel arcs — and the unified story design of record (story-design.md) is commissioned to reconcile ideas-story.md against the final cast documents; Shops (§2.5, S1–S8) and Progression (§2.4, P0–P6) are confirmed at FULL designed depth — neither ladder may be trimmed to schedule without Walter's countermand | Walter, Oct 20 2026: "make sure there's a full story with both arenas gameplay styles mixed together, all shops fully built and upgrades fully built" |
| Oct 20 2026 | The Rudis endgame choice moves IN (from Wave C, §3): the campaign's closing beat per story-design.md §7.2 (both branches, choice on derived state only). Wave C's wider staging apparatus remains OUT. Director ruling on story-design Q1 under Walter's finishing directive (his countermand right, §4); the v1.0 ending (statue + Hall of Legends) is complete with or without the choice | story-design.md §13 Q1 + §14 Director's rulings |

| Dec 8 2026 | §1/§2.9/§5 packaging amended TWA/Bubblewrap/assetlinks → Capacitor reality: Capacitor 8.6.0, targetSdk 36, `android-release.yml` workflow, 5 production + 5 rehearsal signing-secret names (Walter-only). Gate lines unchanged in force; only stale mechanism wording replaced | Repo reality since packaging landed (verified origin/main 379590b3, PRs #601–#603); ship-gate sweep Dec 8 2026 flagged §5 wording stale |

---

*Conflicts between this file and any ladder or board: this file governs v1.0 scope; the ladder governs how its own work is built. Flag conflicts to the QA Lead in writing, per standing protocol — do not silently overwrite either way.*
