# Biome lint (warn-only ratchet)

Adopted Dec 9 2026 (bundle-3 evaluation). Biome 2.6.10, MIT OR Apache-2.0,
free. Config: `biome.json` at the repo root.

## How to run

Biome is **not** a project dependency yet, so run it without installing
anything into the repo:

```sh
npx --yes @biomejs/biome@2.6.10 lint src
```

(Or use a local install: `biome lint src`, or `bun run lint:biome`.) The run
is **warn-only except the promoted rules** below: every other rule that would
default to `error` is demoted to `warn` in `biome.json`. Since Dec 11 2026
the Environment gate runs the three promoted rules as errors (see Ratchet
plan); the full warn-only run still exits 0.

Baseline at adoption (Dec 9 2026, after the hooks/deps fix queue):
**2,009 warnings + 131 infos, 0 errors**, 730 files, ~5 s.
Dec 11 2026 re-measure (CC0/voice tree): **2,017 warnings + 131 infos**,
733 files — +8 drift, of which 5 were new `useExhaustiveDependencies`
findings in the CC0/voice files (fixed with reasoned suppressions) and the
8 `useAriaPropsSupportedByRole` findings were fixed with roles, so the
promoted set below is at zero. The bundle-3
report-only run measured 3,487 diagnostics including 705 format and 497
organize-imports findings; those two are disabled here (see below), and the
fix queue removed 144 lint findings (30 conditional hooks, 111 exhaustive-
deps, 3 `aria-selected` outside a tablist).

## What is off, and why

- **Formatter: off.** Even with this repo's single-quote style, 603 of 730
  files would reformat (line-width/wrapping). Adopting it is a deliberate
  one-time mass-diff commit in a quiet window, not a side effect of linting.
  `javascript.formatter` in `biome.json` already records the house style
  (single quotes, semicolons, trailing commas) for that day.
- **Assist / organize-imports: off.** Same reason: 497 files would change.
- **`noConsole`: off.** Game logging is intentional.

## Ratchet plan

Promote rules from `warn` to `error` one at a time, only when the count is
already zero (or near enough to fix in the same commit), in this order:

1. `correctness/useHookAtTopLevel` — **PROMOTED to `error` Dec 11 2026**
   (0 findings; a conditional-hook probe exits 1).
2. `correctness/useExhaustiveDependencies` — **PROMOTED Dec 11 2026**
   (back to 0 after reasoned suppressions in `KeeperPlate.tsx` and
   `romanSurfaces.ts`; new suppressions must carry a reason).
3. `a11y/useAriaPropsSupportedByRole` — **PROMOTED Dec 11 2026** (the 8
   `aria-label`-on-`div` sites gained roles: joystick `application` ×6,
   loading bar `progressbar`, unchalked line `img`).
4. `correctness/noUnusedImports` (85) / `noUnusedVariables` (55) — mostly
   mechanical; fix in batches per directory, then promote.
5. `a11y/useButtonType` (123) — mechanical (`type="button"`), batch fix.
6. Everything else (`noNonNullAssertion` 833, `noTsIgnore` 318,
   `useImportType` 235, `noArrayIndexKey` 128, …) stays `warn` until a
   dedicated cleanup; these are style/typing debt, not correctness gates.

CI: the Environment gate now runs exactly the promoted set —
`npx --yes @biomejs/biome@2.6.10 lint src --only=correctness/useHookAtTopLevel
--only=correctness/useExhaustiveDependencies
--only=a11y/useAriaPropsSupportedByRole` — pinned by
`src/utils/devEnvironment.test.ts` §F. Never `--error-on-warnings` while
thousands of style warnings remain. Promote further rules the same way:
zero first, then `error` in `biome.json` plus a `--only=` flag here.

When Biome becomes a real dependency (Walter's call), pin
`@biomejs/biome@2.6.10` as a devDependency and add a `lint:biome` script;
until then the `npx` command above is the supported route.
