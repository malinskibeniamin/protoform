# Landmines, Ultracite and Lintmax verification

Baseline: `742e65e71` on main. Use Bun 1.4.4 and Node 26.13.0 with the frozen hoisted install
used by CI. See the [rule inventory and detection limits](../ui-toolchain.md#landmines-and-ultracite-83).

## What changed

- All ten Landmines rules run as errors in the existing Oxlint pass. The catalog check compares
  the installed plugins with Ultracite 8.3.2. We also adopted 78 checks from Lintmax 0.1.109
  without running a self-updating formatter. A disposable package triggered all ten Landmines
  rule IDs at error severity. The colocated, explicitly exported version passed.
- A file can pass lint and still never reach a runner. `bun run test:discovery` checks actual
  Bun results against every Rstest project's file list. Both host viewports are required and
  count as one suite. The five compiler fixtures are separate. The existing Protobuf-ES v1
  bridge exclusion is unchanged.
- `verify` regenerates demos and the registry and fails on drift. `docs` tests the committed
  registry. Both jobs previously ran the same 152 browser cases and audited the same 176
  docs pages. They now run once per workflow, in `docs`. The local quality gate still runs both
  sets of checks. Biome's coverage report and diagnostics now come from one check.
- The runner finishes the docs build before starting the preview readiness clock. Installed
  consumers run from production Vite builds, not on-demand transforms. Control tests wait
  for real CSS transitions and read the focus ring and its owner together.
  No test deadlines or screenshot tolerances were raised.

## Which tests stayed

| Suite               | Before | After |
| ------------------- | -----: | ----: |
| Bun unit            |    375 |   253 |
| Rstest integration  |    447 |   364 |
| Conformance         |    193 |   170 |
| Chromium components |     55 |   120 |
| Built docs          |    272 |   153 |

These are runner case counts, not a coverage percentage. Baseline counts include discovered
cases, not just passes. Moving, splitting and renaming files do not themselves remove behavior.
The browser canary, installed consumers and QuickJS worker suite run separately.

- Removed captures without comparisons, repeated navigation and full copies of the sidebar.
  Kept route contracts, keyboard navigation, accessible errors, code-tab source checks and
  image comparisons. The built site checks live DevTools updates, focus restoration and
  edit preservation instead of repeating that journey in an emulated DOM. One new case
  follows the Formisch link and checks the AutoForm install command is in view, not the
  native hook. Chromium also checks native WebMCP registration in the installed consumer.
- Kept real form submissions. A custom provider rejects before any HTTP request. Strict MSW
  verifies a single request per attempt on recovery. Protobuf validation and payload conversion
  still have separate budgets at 50, 200 and 500 fields. The full form runs in Chromium because
  its editor measures text ranges. Focused DOM cases check edits, unknown fields, selecting a
  oneof branch and the actual submitted values before and after removing a repeated item.
- Removed duplicate malformed-input combinations and upstream-only decoder checks. Kept
  each hostile provider response shape, retry behavior and conformance across form engines.
- The 44 QuickJS cases that exercise the engine and its bindings run in Chromium, with
  independent WASM memory, interruption and disposal. A failed
  context creation exercises runtime cleanup without manufacturing an out-of-memory event.
  The clock comparison also has a deterministic test for exactly 50 ms.
- Moved all 388 shadcn type assertions and the protobuf form-value contracts to compiler
  fixtures instead of running 75 empty wrappers.

## Reproduce

Run `bun run demos:generate`, `bun run registry:build`, `bun run lint:fix`, `bun run type:check`,
`bun run ci:gate` and `bun run quality:gate`. The migration assigns 224 authored runtime
files to suites. All 67 screenshot references match main byte for byte. The local comparison
uses the existing Darwin 25 arm64 references. All 473 embedded registry entries match the
source files and all 176 readiness references resolve to their named tests across 44 files.

The generator records the hashes of its 114 formatted demo wrappers. It checks the entire
set before deleting stale files or writing replacements. If a wrapper was edited by hand,
move that work out of the generated directory before regenerating.
