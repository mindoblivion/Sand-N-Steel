# QA stub sweep — Dec 8 2026 (gate-clear, origin/main 379590b3)

Scope: shipped paths `src/` (non-test), `public/`, `index.html`.
Patterns: TODO/FIXME/XXX, stub, placeholder, not-implemented, coming-soon,
no-op onClick, alert(). Result: **0 TODO/FIXME/XXX, 0 no-op handlers,
0 alert()** in shipped code. Remaining hits, each dispositioned:

| Hit | Disposition |
|---|---|
| `placeholder=` input attributes (auth/delete modals, dev harness) | Legitimate HTML placeholder text, not stubs. |
| `BlueprintPlaceholderProps` / `PropPlaceholderBox` (city blueprint) | Intentional grounded bounding-box props in the blueprint scene; named honestly in-world, not a fake door. |
| KeeperPlate "placeholder in this slice" (initials seal) | Designed v1.0 state: keeper plates are initials by SHIP §3 (3D keeper figures OUT); not a stub. |
| privacyPolicy.ts / LegalPages.tsx placeholder values | Walter-only bracketed values (developer name, contact email, date); cannot be filled by Pip. Gate stays false until he confirms. |
| rivalSchools.ts "configurable placeholder" identity | Deliberate configurable naming, shipped behaviour complete. |
| bracket.ts "replaced, not implemented" | Comment describing a retired demotion rule; replacement is live. |
| extraPalmae.ts "or a stub" | Type comment (test stub shape), not shipped stub code. |
| Deep Wounds fate card inert (`fateBonuses.ts`: unlock_technique has no technique registry) | **Real remaining inert system.** Known, documented since Phase 2 merge; re-effect is a pending design call, not a silent stub — card text promises bleeding +1 turn, so this is the one fake-door risk. Recommend: implement bleeding-duration consumer or pull the card from the draft pool before freeze. Not fixed here: design call + combat-balance change needs its own slice/battery. |
| Audio SFX pack staged outside `public/` (crowd/hoofbeats/Kenney) | Not shipped, not referenced by shipped code; no fake door. Ledger/credits must land with integration (noted in license-ledger). |
| `horseFitPrototype.ts` / `_workspace_dist_horse_*.glb` | Dev-only prototype; files pruned from shipping builds by vite.config.ts DEV_ONLY_PUBLIC_FILES. |
| START-1b title phase backdrop resolver comment | Title uses dawn variant resolver; cosmetic, shipped behaviour defined. Verify at freeze sweep. |

Verdict: sweep clean except Deep Wounds (design call) and Walter's privacy
values. Re-run on the freeze candidate per SHIP §5.
