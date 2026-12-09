# License ledger

Every external asset or module the game relies on, with its source, license,
attribution requirement, and where it is used. Standing rule: commercial-safe
licenses only (CC0, CC BY, MIT, Apache-2.0, BSD, OFL, public domain). Never
CC BY-NC/ND, personal-use-only, or GPL code in the shipped game. Build-time-only
tools are recorded separately and must never appear in `dist/` or the AAB.

## CRASHLYTICS-1 (Dec 9 2026)

| Piece | Source | License | Attribution / NOTICE | Where used |
|---|---|---|---|---|
| @capacitor-firebase/crashlytics 8.7.0 (Capawesome) | npm | Apache-2.0 | Apache-2.0 license retained here | Runtime (native Android only, gated off by default): `src/services/crashReporting.ts` |
| com.google.firebase:firebase-crashlytics 20.0.3 + crashlytics-gradle 2.9.9 | Google Maven (plugin default) | Apache-2.0 (Google APIs ToS for the service) | — | Native Android crash reporting; free Firebase tier, no card |

## KAYKIT-1 (Dec 8 2026)

| Piece | Source | License | Attribution / NOTICE | Where used |
|---|---|---|---|---|
| KayKit Character Animations 1.1 (16 selected clips) | kaylousberg.itch.io/kaykit-character-animations (free tier, $0) | CC0 | Credit optional, not required ("Kay Lousberg, www.kaylousberg.com") | Runtime animation donor: `public/models/kaykit_donor.glb` (skeleton + clips, no mesh, meshopt, 101,584 bytes), retargeted via `src/utils/kaykitDonor.ts`, wired into combat via `src/utils/kaykitCombat.ts` (Phase 2 weapon/action table + Phase 3 per-opponent signatures; shipped clips remain fallback). |

## COMPRESSION-1 (Dec 6, 2026)

| Piece | Source | License | Attribution / NOTICE | Where used |
|---|---|---|---|---|
| meshoptimizer encoder 1.3.0 | npm `meshoptimizer` (devDependency) | MIT | MIT notice retained here | Build-time only: `scripts/compress-assets.mjs` encode + test decode dependency |
| MeshoptDecoder (runtime) | `three-stdlib` via `@react-three/drei` 10.7.9 (runtime dependencies) | MIT (three-stdlib + drei); decoder is Arseny Kapoulkine's meshoptimizer under MIT | MIT notices retained here | Runtime: bundled JS/WASM, registered through the `src/utils/gameGLTF.ts` decoder contract (`useDraco=false, useMeshopt=true`) |
| glTF Transform core/extensions/functions 4.5.1 | npm (devDependencies) | MIT | MIT notice retained here | Build-time only: compression pipeline transforms, rig-integrity test parsing |
| sharp 0.35.5 | npm `sharp` (direct devDependency, COMPRESSION-1A) | Apache-2.0 | Apache-2.0 license retained here; **build-time only, never shipped** | Build-time only: WebP texture conversion in the compression pipeline |
| libvips (sharp's bundled native library) | `@img/sharp-libvips-*` optional dependencies | LGPL-3.0-or-later | **Build-time only; must not appear in `dist/` or the AAB** — verified by the COMPRESSION-1 absence check | Build-time only, inside sharp |
| Basis Universal transcoder | three 0.174 `examples/jsm/libs/basis` | Apache-2.0 | — | **Not adopted** (KTX2 out, COMPRESSION-1 brief §1.3); recorded so the decision is auditable |
| Draco encoder/decoder | `draco3dgltf` 1.5.7 (devDependency) | Apache-2.0 | — | **Retired from the pipeline** (COMPRESSION-1A); runtime Draco disabled by the gameGLTF contract. DevDependency removal is a follow-up |

## AUDIO-1 (retrieved 2026-10-19; ledgered Dec 8 2026)

Shipped music in `public/music/` (7 files, wired via `src/data/musicTracks.ts`).
Attribution ships in-game (Settings → Credits & licenses, `src/data/credits.ts`)
and in `public/CREDITS.md`. Edits: trimmed / loop-crossfaded for in-game use.

| Piece | Source | License | Attribution / NOTICE | Where used |
|---|---|---|---|---|
| "The Great Battle" (title_main.ogg; victory_cue.ogg excerpt) | Alexander Nakarada, creatorchords.com/music/the-great-battle/ | CC BY 4.0 | "The Great Battle" by Alexander Nakarada (https://creatorchords.com), CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ | Title theme + victory sting |
| "Battle Loop" (arena_combat.ogg) | Alexander Nakarada, creatorchords.com/music/battle-loop/ | CC BY 4.0 | "Battle Loop" by Alexander Nakarada (https://creatorchords.com), CC BY 4.0 | Duel combat bed |
| "The Final Stand" (boss_final.ogg; defeat_cue.ogg excerpt) | Alexander Nakarada, creatorchords.com/music/the-final-stand | CC BY 4.0 | "The Final Stand" by Alexander Nakarada (https://creatorchords.com), CC BY 4.0 | Boss bed + defeat sting |
| "Desert City" (city_explore.ogg, ISRC USUAN1100564) | Kevin MacLeod, incompetech.com | CC BY 4.0 | Desert City — Kevin MacLeod (incompetech.com), CC BY 4.0 | City exploration bed |
| "Tabuk" (ludus_train.ogg, ISRC USUAN1100818) | Kevin MacLeod, incompetech.com | CC BY 4.0 | Tabuk — Kevin MacLeod (incompetech.com), CC BY 4.0 | Training-yard bed |

Not shipped, therefore not credited in-game yet: the staged SFX pack
(Gregor Quendel crowd CC BY 4.0, Alan McKinney gallops CC BY 3.0, Kenney /
Fantozzi CC0) lives outside `public/`; whichever change ships those files
must add their ledger rows and credit lines in the same change.

## ROMAN-SURFACES (Dec 8 2026)

Diffuse + normal only, re-encoded WebP (hero stone 1K, secondary 512),
237,900 bytes total in `public/textures/roman/` (cap 2MB, pinned by
`src/utils/romanSurfaces.test.ts`). Source JPG md5s verified against the
Poly Haven API at download; license CC0 verified at polyhaven.com/license.

| Piece | Source | License | Attribution / NOTICE | Where used |
|---|---|---|---|---|
| Large Sandstone Blocks (stone-*.webp) | polyhaven.com/a/large_sandstone_blocks | CC0 | Optional; credited voluntarily in-game | Colosseum facade (`ColosseumInterior.tsx`) |
| Marble 01 (marble-*.webp) | polyhaven.com/a/marble_01 | CC0 | Optional; credited voluntarily | Imperial-box platform (`ColosseumInterior.tsx`) |
| Cobblestone Floor 01 (cobble-*.webp) | polyhaven.com/a/cobblestone_floor_01 | CC0 | Optional; credited voluntarily | City street slabs (`RomanStreetPavement.tsx`) |
| Coast Sand 01 (sand-*.webp) | polyhaven.com/a/coast_sand_01 | CC0 | Optional; credited voluntarily | Colosseum arena sand (`ColosseumInterior.tsx`) |

## OPT-SWEEP / GLTF-TRANSFORM (Dec 9 2026)

| Piece | Source | License | Attribution / NOTICE | Where used |
|---|---|---|---|---|
| @gltf-transform/cli 4.5.1 | npm (build tool, `~/workspace/tools/gltf-transform/`) | MIT | MIT notice retained here | Build-time only: static-tail GLB optimize pass (29 files, Dec 9 2026); never shipped in dist/AAB |
| lucide-react 0.475.0 (Lucide icons) | npm (runtime dependency) | ISC | ISC notice retained here; **Walter approved Lucide ISC Dec 9 2026** (Lucide only — not a general ISC/MPL/0BSD ruling) | Runtime UI icons (named imports, tree-shaken) |
| oxipng 9.1.5 | Rust CLI (build tool) | MIT | MIT notice retained here | Build-time only: lossless PNG optimization of backdrop art |

## CC0-SURFACES-2 (Dec 9 2026, wired)

Diffuse + normal-GL only, WebP 512px (brick 512x256), 411,776 bytes new
in `public/textures/roman/` (combined 649,676 bytes; cap 2MB pinned by
`src/utils/romanSurfaces.test.ts`). CC0 verified polyhaven.com/license +
docs.ambientCG.com/license. Attribution optional, credited voluntarily.

| Piece | Source | License | Where used |
|---|---|---|---|
| PavingStones148 (paving-*) | ambientcg.com/a/PavingStones148 | CC0 1.0 | ColosseumInterior arena-surround ground |
| Marble016 (dark-marble-*) | ambientcg.com/a/Marble016 | CC0 1.0 | BathhouseInterior pool rims |
| Bricks102 (brick-*) | ambientcg.com/a/Bricks102 | CC0 1.0 | TavernInterior back wall, ForgeInterior walls |
| Brown Planks 03 (planks-*) | polyhaven.com/a/brown_planks_03 (Rob Tuytel) | CC0 | TavernInterior floor |
| Stone Wall 02 (ashlar-*) | polyhaven.com/a/stone_wall_02 (Baglioni/Barresi) | CC0 | ColosseumInterior podium wall |

## KEEPER-VOICE (Dec 9 2026, Walter approved)

| Piece | Source | License | Attribution / NOTICE | Where used |
|---|---|---|---|---|
| Keeper voice lines (60 OGG, 2,505,565 B) | Generated offline, Piper v1.2.0 pinned (MIT, build tool only; never ship binary — piper ≥1.3 is GPL) | Generated audio; voices public domain | en_US-john-medium (LibriVox PD), en_US-ljspeech-medium (LJ Speech PD) | `public/audio/voice/`, played by `src/audio/keeperVoice.ts` on keeper plate open |
