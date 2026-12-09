# Biome lint (warn-only ratchet)

Adopted Dec 9 2026 (bundle-3 evaluation). Biome 2.6.10, MIT OR Apache-2.0,
free. Config: `biome.json` at the repo root.

## How to run

Biome is **not** a project dependency yet, so run it without installing
anything into the repo:

```sh
npx --yes @biomejs/biome@2.6.10 lint src
```

(Or use a local install: `biome lint src`.) The run is **warn-only**: every
rule that would default to `error` is demoted to `warn` in `biome.json`, so
the command exits 0 and can never fail a build. There is deliberately **no
CI gate** yet.

Baseline at adoption (Dec 9 2026, after the hooks/deps fix queue):
**2,009 warnings + 131 infos, 0 errors**, 730 files, ~5 s. The bundle-3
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

1. `correctness/useHookAtTopLevel` — **already 0** after the fix queue.
   First promotion candidate.
2. `correctness/useExhaustiveDependencies` — **already 0** (47 diagnostics
   fixed in code, 64 covered by reasoned `biome-ignore` suppressions at
   deliberate trigger/mount-once sites). Promote with it; new suppressions
   must carry a reason, like the existing ones.
3. `a11y/useAriaPropsSupportedByRole` — 8 left, all `aria-label` on plain
   `div`s in interior scenes. Fix by giving those elements a role (or
   removing the label), then promote.
4. `correctness/noUnusedImports` (85) / `noUnusedVariables` (55) — mostly
   mechanical; fix in batches per directory, then promote.
5. `a11y/useButtonType` (123) — mechanical (`type="button"`), batch fix.
6. Everything else (`noNonNullAssertion` 833, `noTsIgnore` 318,
   `useImportType` 235, `noArrayIndexKey` 128, …) stays `warn` until a
   dedicated cleanup; these are style/typing debt, not correctness gates.

Only after steps 1–2 are promoted should a CI step be considered, and then
only as `biome lint src` with the promoted rules as errors — never
`--error-on-warnings` while thousands of style warnings remain.

When Biome becomes a real dependency (Walter's call), pin
`@biomejs/biome@2.6.10` as a devDependency and add a `lint:biome` script;
until then the `npx` command above is the supported route.
