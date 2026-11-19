# Test runner migration verification

Protoform uses Bun for pure units, Happy DOM for simulated rendering, and Rstest
for integrations and real Chromium journeys. This record distinguishes those
boundaries and preserves the existing application and installed-consumer coverage.
Firefox and WebKit were intentionally removed from the automated matrix.

## Rstest v1 beta

All four Rstest packages are pinned to `1.0.0-beta.2`. Happy DOM remains at
`21.0.4`; the simulated suites still use the same environment and assertions.
Both explicitly prebundle Happy DOM and use four VM threads, with a fresh
context for each test file. Node integration and Playwright keep their
process-based configuration for subprocess and native-library coverage.

Normal Rstest builds use the experimental persistent cache under
`node_modules/.cache`. Rsdoctor disables the cache when profiling. CI does not
restore this cache across jobs, so repeat-run timings and fresh CI timings are
separate measurements. Browser Mode still runs one real headless Chromium instance.

## Rebase integration

Current target: `af64c55` (strict UI tooling); the original migration inventory,
benchmark workload and reference provenance below remain frozen at `a5333a2`.
The launcher follows main's TypeScript rename (`scripts/run-tests.ts`). Bun units
use documented native globals with file-local Bun type declarations; they need no
new runtime-import exemptions. Sequential polling remains bounded and sequential
without await-in-loop exemptions. Existing lint rules and exception scopes are unchanged.
Historical benchmark samples predate this rebase and are not a performance claim for
the upgraded compiler, linter or Blume version.

Main's post-merge CI failed its dependency audit on Hono `4.13.9`
([GHSA-5r4p-p66f-jhc7](https://github.com/advisories/GHSA-5r4p-p66f-jhc7)).
`bun update hono` moved only that transitive lock entry to `4.13.13`, within existing
consumer ranges. No dependency or audit exception was added; the audit passes.

The shared matcher declaration now distinguishes asynchronous Playwright Locator/Page
assertions from synchronous simulated-DOM matchers. This repairs the strict checker’s
incorrect await hints without removing awaits. Bun rejection assertions still await
their actual result through `Promise.resolve`, accounting for their void-typed declaration.
The real CLI failure/interruption and process-lifecycle replay passes all ten cases.

The hosted macOS replay exposed a remaining first-edit race in main's existing Blume patch.
The HTML disclosure `toggle` event is queued, so loading the module eagerly was insufficient:
an input could arrive before its listener attached. The same-task real-app regression failed
with an unchanged generated sample, while a later native fill updated it. The existing patch
now attaches handlers on connection. Native click/fill/send cases and all 18 sample languages
remain unchanged; this adds one E2E case, not a wait, retry or runner fork.

## Application and test inventory

Baseline: `a5333a28ec8b31e1eeb324539f7d95584ba21c04`.
There is one root package, not a workspace of independently managed apps.

| Surface                                                              | Baseline                                           | Migrated boundary                                                                        |
| -------------------------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Registry/library, domain service and pure tooling policies           | Rstest Node units mixed with process/network tests | Bun: 36 existing files, 125 cases; three additional PNG comparator/platform-policy cases |
| Repository tools, registry artifacts and Connect HTTP server         | Mixed into the same 56-file, 246-case unit command | Rstest Node: 20 existing process/network/artifact files renamed without removing cases   |
| Docs components, example forms, registry controls and hooks          | Rstest Happy DOM: 73 files, 260 cases              | Rstest Happy DOM; also recovers the previously excluded hook-rendering file              |
| Schema/CEL/Protobuf/form-adapter conformance                         | Rstest Happy DOM: 22 files, 175 cases              | Same separate conformance gate, including its existing integration overlap               |
| Native component interaction and large-form budgets                  | Rstest Chromium: 5 files, 10 cases                 | Same cases plus native media-query/scroll regression coverage                            |
| Built Blume docs/demo application and running Connect example server | Playwright Test: 229 cases per browser engine      | Rstest Playwright integration: all 229 Chromium cases                                    |
| Two installed-consumer applications                                  | Playwright Test: 8 desktop/mobile cases            | Same real Vite apps, viewports, locale, timezone, screenshots and cases through Rstest   |
| Additional source-copy consumer fixtures                             | Registry build/install/type checks                 | Same consumer smoke entrypoint and type checks                                           |

Classification follows exercised behavior. Pure `.ts` files use Bun; subprocess,
filesystem-artifact and network contracts use Node integration. The hook-rendering
`.test.ts` explicitly belongs to the DOM project. Conformance remains a distinct
cross-module contract suite, not a filename-based unit bucket.

## Configuration and compatibility

```text
bunfig.toml                 -> Bun pure-unit discovery and isolation
rstest.config.ts            -> Node + Happy DOM integration projects
rstest.node.config.ts       -> real process/network/artifact contracts
rstest.dom.config.ts        -> Happy DOM + React Compiler + Testing Library
rstest.conformance.config.ts -> schema and adapter conformance
rstest.browser.config.ts    -> Chromium component browser mode
rstest.e2e.config.ts        -> running docs and Connect application
rstest.host-registry.config.ts -> desktop/mobile installed consumers
rstest.canary.config.ts     -> native E2E compatibility regression cases
```

- The earlier migration used Rstest `0.12.6` and Happy DOM `21.0.4`; this baseline
  already used Happy DOM and had no direct JSDOM or Vitest dependency.
- Direct `@playwright/test` imports/dependency/configurations are removed.
  `playwright@1.65.0` remains as the browser automation engine, not the test runner.
- Shared Testing Library matchers and AutoForm test utilities remain. Simulated media,
  scrolling, storage and resize shims stay confined to Happy DOM, not native browsers.
  Happy DOM disables implicit CSS/iframe loading while retaining explicit real HTTP fetch.
- `scripts/run-tests.ts` runs the actual Rstest CLI, forwards failures/signals, and owns
  application readiness and bounded process-group cleanup. It rejects healthy existing
  listeners. Consumer ports can be overridden without reusing another workspace's app.
- Native keyboard chords, trusted drag events, runtime viewport changes, and live DOM
  access use public Playwright APIs. No maintained runner fork or patch is introduced.
  This repository has no Ivya consumers to remove.
- PNG comparison uses `pixelmatch` and `pngjs`: threshold `0.2`, antialias exclusion,
  zero differing pixels, identical dimensions, CSS scale, disabled animations, hidden
  carets and consecutive stable captures. Existing PNG paths and bytes are unchanged.
  Updates require an explicit command. Missing or mismatched references fail. Hosted
  macOS opts into additive `darwin-25-arm64` paths, validated against the actual OS,
  kernel major and architecture. Default paths stay unchanged; no missing-image fallback.
- Accessible descriptions use `dom-accessibility-api` inside the actual browser DOM.
  Accessible-name role queries retain native Playwright locator semantics.

## CI, caches and entrypoints

`ci:gate` retains the registry, security, conformance, types, lint and browser gates,
and adds compatibility canaries. The required PR verify job runs `quality:gate`,
so its protected check includes real application E2E as well. The PR docs job runs the complete Chromium E2E
suite rather than the previous subset. Scheduled quality and release gates retain
all other steps. No CI job is disabled.

No explicit legacy runner cache action existed. Rstest's persistent build cache remains
under `node_modules`; Rsdoctor still disables it when profiling. New runtime failure
images and traces use ignored `.rstest/` artifacts, uploaded on PR job failures.
No application source or shared registry dependency is removed.

The local gates share the completed strict docs build instead of compiling it again
after application E2E. `docs:blume:build` checks a content-sealed receipt at
`.tmp/docs-build.json` against Git history, tracked and untracked input bytes,
ignored root `.env` files, the build environment and toolchain. The fingerprint
includes dirty docs, application sources, registry artifacts, configuration and lockfiles.
It also checks every output path and byte in `dist`, not only its entrypoint.

```text
unchanged inputs + complete matching dist -> reuse strict build
missing, stale or corrupt receipt/output  -> clean dist -> strict build -> seal
failed build or inputs changed mid-build  -> failure, no reusable receipt
```

Standalone E2E still builds missing or stale docs. Registry builds and every other
gate remain in place. There is no environment switch that skips validation.
Remove `.tmp/docs-build.json` or run `bun run docs:blume:compile` for a fresh strict
compile. The helper does not change output ownership or permissions.

```bash
bun install --frozen-lockfile
bun run lint:fix
bun run typecheck
bun run test:ci
bun run ci:gate
bun run quality:gate
bun run test:rsdoctor dom examples/catalog/capability-demo.test.tsx
bun run rsdoctor:agent chunks list --data-file artifacts/rsdoctor/dom/rsdoctor-data.json
```

New compatibility contracts cover native interactions, live DOM/viewport changes,
accessible descriptions, PNG mismatch/missing/update behavior, real CLI behavior/hook/
collection failures, interruption, and server startup/shutdown failures. The shutdown
regression reproduced a descendant server surviving its parent's exit before the repair.

## Limits and remaining legacy usage

- No direct legacy runner usage remains. Negative policy assertions still mention removed
  runners. Rstest and Playwright distributions can contain Vitest-derived or Playwright
  Test implementation internals; this repository does not import them.
- The optional Protobuf-ES v1 bridge remains excluded from root tests and types, as before.
  Its consumer must supply v1; this root uses v2. This is an existing verification gap,
  not newly skipped migration coverage.
- Linux screenshot verification comes from hosted CI; local macOS results alone cannot
  certify platform-specific Linux baselines. All pre-existing PNG bytes remain unchanged.
- Release-gate verification does not publish a release, create a tag, or test production
  provenance/upload operations. This migration does not authorize those operations.

## Measured runner cost

Measured on 2026-10-20: Apple M5 Max, arm64, macOS 27.0.1, Bun 1.4.2,
Node 26.12.0, Playwright/Chromium 1.64.1. Each runner received three counted
warmups and five alternating measured pairs, with `CI=1 TZ=UTC`.
No selected case failed, skipped, or retried. Reporter-specific parameter display
and test-directory prefixes were normalized before comparing case identities.
[Measured samples and source hashes](test-runner-benchmarks.json) retain the evidence.

| Cohort                                              | Before median (range), seconds | After median (range), seconds | Observed change                     |
| --------------------------------------------------- | ------------------------------ | ----------------------------- | ----------------------------------- |
| Six provider files, 26 pure unit cases, two workers | 1.229 (0.901–1.597)            | 0.146 (0.113–0.216)           | 1.083 seconds less, 88.1% reduction |
| Two real-app search/keyboard journeys, one worker   | 1.951 (1.708–2.151)            | 2.289 (1.942–6.363)           | 0.337 seconds more, 17.3% increase  |

The unit result exceeds the predeclared 10% worthwhile reduction. The three-file,
46-case DOM cohort showed no meaningful change within its observed variability.
The E2E cohort is not a speedup: Rstest includes compilation startup, and candidate
samples showed substantial variance. This migration claims a faster pure-unit
loop, not faster E2E or CI. No full-suite performance inference follows from these cohorts.

The machine also hosted unrelated workloads; CPU load was not controlled. These
are local, warm-cache CLI wall times, including runner and reporter startup. They
are not cold installs, Linux timings, confidence intervals, or production measurements.
Both E2E runners used the same already-built application, Chromium device descriptor,
and port `55535`; common application startup was excluded. The E2E cohort uses search
and Escape/scroll restoration, not screenshot comparison or Connect submission.
The port and second-journey amendment preceded E2E measurement because unrelated
Docker listeners occupied the normal application ports.

Reproduce the unit cohort in independent frozen installs of the baseline and candidate:

```bash
files=(
  registry/base-nova/protoform/lib/protobuf-provider/field-mask.test.ts
  registry/base-nova/protoform/lib/protobuf-provider/source-preservation.test.ts
  registry/base-nova/protoform/lib/protobuf-provider/mutation-request.test.ts
  registry/base-nova/protoform/lib/protobuf-provider/conversion-validation.test.ts
  registry/base-nova/protoform/lib/protobuf-provider/aip-client-workflow.test.ts
  registry/base-nova/protoform/lib/protobuf-provider/method-workflow.test.ts
)
# Baseline checkout
CI=1 TZ=UTC node scripts/run-tests.mjs unit "${files[@]}" --pool.maxWorkers=2 --reporters=json
# Candidate checkout
CI=1 TZ=UTC bun test --parallel=2 "${files[@]}" --reporter=junit --reporter-outfile=unit-results.xml
```

DOM cohort: `examples/catalog/capability-demo.test.tsx`,
`examples/form-libraries/form-libraries.test.tsx`, and
`registry/base-nova/protoform/components/auto-form/__tests__/proto-forms.test.tsx`.
Use the baseline `integration` and candidate `dom` CLI projects, JSON reporters,
and `--pool.maxWorkers=2` for both.

E2E cohort: `e2e/docs-contract.spec.ts`, filtered to
`finds identifiers that appear inside code blocks` and
`search restores the page scroll state (default)`. Baseline uses the Playwright Test
CLI with only Chromium, one worker, no retries, no `webServer`, and JSON reporting.
Candidate uses the actual Rstest CLI with the E2E config, one worker, JSON reporting,
and the equivalent name filter. Override both context base URLs to the same static
preview on `55535`; preserve the existing Desktop Chrome descriptor.

## Hosted reference provenance

### Linux

The expanded Linux docs job exposed five missing reference images, not changed pixels.
The old Linux docs subset never exercised those screenshot assertions. Original
Playwright Test 1.64.1 on frozen baseline `a5333a2` generated only those missing
Chromium/Linux references in [the capture run](https://github.com/malinskibeniamin/protoform/actions/runs/39436847738).
Rstest then passed all 229 app cases normally against those exact original pixels.
The five PNGs were copied byte-for-byte from artifact `12271926671`; its ZIP digest
is `sha256:2a1f07eb60cc315180b734f93e98bdb9d773e710ce2ab39726f277e98cce6167`.
Existing Darwin and installed-consumer references remain unchanged. Temporary capture
steps are removed; normal CI cannot create or update references implicitly.

### macOS

The required Linux verify job exercises the complete quality-gate CLI. The separate
macOS exhaustive workflow remains enabled and now pins `macos-26` rather than a moving
`macos-latest` label. The [hosted image](https://github.com/actions/runner-images/blob/main/images/macos/macos-26-arm64-Readme.md)
uses macOS 26.6.2, Darwin 25.6.0, arm64, image `20261013.0424.1`.

[Original main's scheduled run](https://github.com/malinskibeniamin/protoform/actions/runs/39393461749)
already failed four native timestamp images by 285 desktop / 354 mobile pixels.
Matching native `en_GB` / 24-hour preferences left 15 desktop / 14 mobile font pixels;
the original Playwright comparator rejected the exact same captures identically.
Browser contexts remain `en-US`/UTC and inputs remain native.

With owner authorization, [the frozen-main capture run](https://github.com/malinskibeniamin/protoform/actions/runs/39451162087)
used original Playwright Test 1.64.1 at `a5333a28ec8b31e1eeb324539f7d95584ba21c04`
to capture 17 additional OS-specific PNGs: 12 desktop/mobile installed-consumer images
and five docs images. Original normal assertions passed after explicit capture. Every
new image was copied byte-for-byte from artifact `12278532997`, ZIP digest
`sha256:94c4d8812388645a378ef113a589c14f5bb7e3eea399a9c9eaeeaf90cf391e78`.
[Capture provenance and per-file hashes](macos-screenshot-provenance.json) record the source,
runtimes, image, locale and paths. At that capture, all pre-existing PNGs remained byte-identical.

The 2026-11-08 dependency refresh subsequently updates eight agent-reviewed consumer references with owner authorization:
six generic Darwin images and two Darwin 25 arm64 error-state images. Each changes only 1–7
text-rendering pixels; image dimensions and layout are unchanged. Four additional captures with
zero comparator differences were restored byte-for-byte instead of introducing encoding-only churn.
The provenance file records the local capture environment and previous/current hashes separately
from the historical hosted captures. No comparison tolerance or test assertion is weakened.

`PROTOFORM_SCREENSHOT_PLATFORM=darwin-25-arm64` selects only that native host's references.
Wrong-host, arbitrary and traversal keys fail; missing variants never fall back. All
comparisons still require zero differing pixels at threshold `0.2`. Capture, checkout,
copy and update steps were temporary and are removed from the final workflow. Normal
hosted verification uses committed references without any update flag.

Earlier macOS verification exposed a cleanup race: Darwin can return `EPERM` for an exited,
zombie-only process group rather than `ESRCH`. The launcher accepts that response
only after `ps` proves the exact owned group has no live members; live permission
failures still reject cleanup. A real HTTP lifecycle test injects that OS response,
fails before the repair and passes after it, including live-permission failure. This follows the
[kernel's process-group filtering](https://github.com/apple-oss-distributions/xnu/blob/main/bsd/kern/kern_sig.c).

The capture run's normal Rstest replay passed all eight consumer cases against the new
images, then exposed another transient Darwin shutdown state (`?<Es`) returning `EPERM`.
The launcher now retries that signal for at most one second, rechecking the exact owned
process group; a permanently live permission failure still rejects with diagnostics.
A real TCP-server regression fails before this repair and passes after it, alongside
the existing persistent-permission and descendant-shutdown regressions. No process
outside the owned group is signalled.

The permanent/vanished-group regression injects its signal-zero `EPERM` independently
of the host kernel's native exit error. The first hosted replay exposed the prior
fixture's Linux-only `ESRCH` assumption; all eight consumer screenshots and actual
shutdown had passed. Both the persistent-denial rejection and real closed-port assertion
remain required.

### Verified local host-reference refresh

The dependency-boundary changes replayed unchanged `a7eeda56` on Darwin 27.2.0 arm64,
Node 26.13.0 and Playwright 1.64.1 with identical resolved consumer dependencies.
That base reproduced one desktop and two mobile heading-pixel differences against the
default Darwin host-control references. Candidate host captures had identical decoded
pixels to the unchanged base. Only the four host/missing-control references were copied
from the inspected base captures; all 16 candidate consumer cases then passed normally.
No comparator, tolerance, screenshot path, skip or automatic-update policy changed.

The 2026-11-25 UI dependency removals replayed unchanged `fce5fcb2` on Darwin 27.2.0 arm64 with
Playwright 1.65.0. That base failed the same six generic Darwin consumer references (1–7
text-rendering pixels each) as the candidate, and all six candidate captures had decoded pixels
identical to the base captures. Only those six references were copied from the inspected base
captures. Five are byte-identical to the images the 2026-11-08 refresh replaced, so the generic
Darwin set alternates between hosts; hosted macOS keeps using the `darwin-25-arm64` references.
No comparator, tolerance, screenshot path, skip or automatic-update policy changed.

## Landmines cutover

The historical cohorts and paths above describe the original migration, not the current selection.
The [Landmines migration record](landmines-migration.md) documents current routing and test cuts.
The Darwin permission-policy branches now replay observed group-state inputs without replacing
`process.kill`; real child-process and installed-consumer tests still verify teardown on the host.
