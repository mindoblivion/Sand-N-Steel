# License ledger

Every external asset or module the game relies on, with its source, license,
attribution requirement, and where it is used. Standing rule: commercial-safe
licenses only (CC0, CC BY, MIT, Apache-2.0, BSD, OFL, public domain). Never
CC BY-NC/ND, personal-use-only, or GPL code in the shipped game. Build-time-only
tools are recorded separately and must never appear in `dist/` or the AAB.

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
