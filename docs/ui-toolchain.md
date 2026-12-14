# UI quality toolchain

Run `bun run lint:fix` and `bun run type:check` before submitting changes. CI also runs component,
conformance, browser, registry-consumer and documentation tests.

## Reviewed versions (updated 2026-12-13)

| Tool         | Version          | Responsibility                                       |
| ------------ | ---------------- | ---------------------------------------------------- |
| Bun          | 1.4.4            | Package manager; pinned across workflows             |
| Blume        | 2.2.7            | Astro/MDX checking, builds and audits                |
| Ultracite    | 8.3.2            | Shared conventions and safe edit hooks               |
| Landmines    | 0.1.1            | Tests, module boundaries, comments and inference     |
| Lintmax      | 0.1.109 profile  | Selected checks enforced in the existing Oxlint pass |
| Biome        | 2.6.11           | General linting and source formatting                |
| Oxlint       | 1.96.0           | Additional syntax, import, promise and test checks   |
| tsrs         | 7.1.0-beta.tsrs8 | Strict source/test checks; type-aware Oxlint runner  |
| Oxfmt        | 0.81.0           | Astro/Markdown/YAML formatting                       |
| React Doctor | 0.9.23           | Full warning-blocking component/design audit         |
| React Scan   | 0.5.7            | Interactive profiling: `bun run scan:react`          |

Source, test, and authored-file coverage checks use the exactly pinned Rust compiler, `tsrs`.
This release targets TypeScript 7.1 beta and uses upstream checker defaults. It supports macOS
arm64/x64, Linux x64/arm64 and Windows x64/arm64. The project uses the default checker mode, not `--fast`. TypeScript 6 remains for
synchronous AST APIs used by tooling, not for source/test typechecking. Blume retains its own
Astro/MDX checker.

The primary strict program includes authored tests, so the combined gate checks it once;
`typecheck:tests` remains available for a targeted test program. Coverage is checked against
the primary program, preventing tests from silently moving outside the combined gate.

Rstest's Node and Happy DOM projects enable React Compiler through SWC's
`jsc.transform.reactCompiler`; the React plugin's `reactCompiler` option applies only to
web targets. Real CLI regressions compile a valid component and reject an impure render
in all three Node-target projects. Browser mode retains the plugin's web-target transform.

`bun run scan:react` starts an opt-in development server with the installed React Scan module loaded
before React hydration. Profiling is never injected into builds or previews. The installed CLI's
`init` command replaces the older URL-based command; no unpinned CDN script is used.

Blume 2.2.7 has a Bun-managed patch in `patches/blume@2.2.7.patch`: load the OpenAPI request
module before defining its custom element. Its new lazy import lost early edits and Send clicks
while the already-visible controls were unwired. The existing fast-edit/send browser regressions
failed before this patch. Handlers attach when the element connects, not on the queued disclosure
`toggle` event: otherwise a first edit can arrive before the listener exists. A real-app regression
opens and edits in one event-loop task and checks the generated sample without a second input.
This trades deferred initialization for working controls; remove the patch
when upstream makes initialization synchronous or exposes a real loading/readiness state.
The pinned package integrity in `bun.lock` owns provenance; upstream license files are unchanged.

The same patch isolates the language-choice listener from server-side locale routing. Importing
the routing module retained every UI translation dictionary in the eager language-switcher chunk.
The docs browser contract bounds the complete static client import graph and preserves language
selection with the current fragment. Remove this portion when upstream separates that browser
boundary without losing locale persistence, dismissal or routing behavior.

The 2.2.7 upgrade retains that patch: its unpatched source still defers initialization
until the disclosure toggle. Blume's declaration exports and localized reference labels,
Astro's build/router fixes, Connect's cancellation cleanup and Rstest's Happy DOM 21
prebundling apply without local opt-ins. Resolver 7's breaking TypeBox migration does not
affect Protoform, which only uses `toNestErrors` and `validateFieldsNatively`.

Pixelmatch 8 uses OKLab/HyAB color differences and improved transparency detection. The
screenshot comparator keeps `threshold: 0.2`, anti-alias filtering and zero differing-pixel
acceptance; it does not opt into masks or windowed counts. A transparent-white regression
now detects a change missed by version 7. That comparator migration did not regenerate references.
The subsequent dependency refresh updates eight owner-authorized, agent-reviewed text-rendering baselines only;
dimensions, layout and zero-pixel tolerance remain unchanged. Capture details and hashes are in
`docs/verification/macos-screenshot-provenance.json`.
The registry source pins `react-resizable-panels@4.24.0` for copied consumers too;
new Workspace APIs remain unused.

The version-scoped `deepmerge@^4` override installs the exact npm alias
`@stackline/deepmerge@1.1.2` for Ultracite, shadcn and `@shadcn/registry`.
It replaces the prototype-poisoning behavior in CVE-2026-93753 without changing the audit
policy or adding an advisory exception. Formik's separate deepmerge 2.x remains unchanged.
The fork has no runtime dependencies and preserves the default callable CommonJS/ESM API,
recursive configuration merging, custom array merging and `merge.all`.
`scripts/deepmerge.integration.test.ts` exercises the dependency resolved by each tooling
consumer, hostile input in both merge positions, and ordinary configuration behavior.
Remove the override when those consumers resolve an upstream release with the same fix;
rerun the security audit, regressions and registry consumer checks first.
See the [fork's release and compatibility notes](https://github.com/alexandroit/stackline-deepmerge/releases/tag/v1.1.2)
and [Bun's version-scoped override semantics](https://bun.com/docs/pm/overrides#version-scoped-overrides).

The 2026-11-08 refresh updates stable production/dev packages and both existing experimental
comparison tracks (React Hook Form `8.0.0-beta.5` and TanStack Form `2.0.0-alpha.3`).
TanStack v2 submission callbacks now read `validatorOutputs`, not `schemaOutputs`.
Protobuf runtime and generators move together to 2.17.0; Buf locks and registry output are regenerated.
The new React Doctor `forwarded-set-state-in-effect` rule is enforced as an error.

Six redundant overrides were removed: MCP SDK, Rspack, Vercel's Zod, KaTeX, Lodash ES and Sharp.
Their parents now resolve compatible versions normally. Security overrides remain for Glob 14.0.4,
Minimatch 11.0.8, Typography's selector parser 6.1.6, Vercel's path-to-regexp 6.3.0, router's
path-to-regexp 8.4.2 and the deepmerge fork. The path-to-regexp lines intentionally differ: the
parents rely on different APIs; forcing v9 into either is not a compatible upgrade.

The 2.6.4 verification previously refreshed three transitive resolutions to their smallest
fixed releases: `@hono/node-server` 2.1.3, `seroval` 1.6.11 and `systeminformation` 5.33.16.
These remediate nine audit advisories without adding dependencies, overrides or audit exceptions.
The current refresh supersedes these resolutions with compatible releases, including Seroval 1.7.10. See the [static-path advisory](https://github.com/advisories/GHSA-rmxm-3fg6-px4f),
[Seroval injection advisory](https://github.com/advisories/GHSA-f86p-h4j2-7qgj) and
[systeminformation command-injection advisory](https://github.com/advisories/GHSA-3f7j-7jwc-fxfj).

The 2026-11-17 runtime/development refresh uses the latest stable npm tags for the 16 requested
packages (Biome was already current), plus `tsrs` 0.25.0 on its existing TypeScript 7.1 beta track.
[Oxlint 1.94.0](https://github.com/oxc-project/oxc/releases/tag/oxlint_v1.94.0) and
[Oxfmt 0.79.0](https://github.com/oxc-project/oxc/releases/tag/oxfmt_v0.79.0) add safer fixes,
more suggestions and Prettier 3.10.1 support. Installed rule catalogs contain no new IDs.
The disabled-rule review enables four Biome and 19 Oxlint rules as errors without broadening
any file exemptions. Parameter count is capped at seven to preserve existing callback contracts.
Async form callbacks and default-handled protobuf enum values remain supported by the
configured Promise/exhaustiveness checks. React refs and IDs use recognizable local names;
named loop/await results preserve runtime behavior. React Doctor keeps shorthand true props,
and named forwardRef render callbacks retain their debugging/display names.

Oxlint's type-aware runner is explicitly `node_modules/.bin/tsrs-lint`. Source and test
`tsrs --noEmit` commands remain available; the combined gate checks the primary program once because it includes authored tests. The installed stable-tag tsrs runner accepts the
Boolean `checksConditionals` option. tsrs 7.1.0-beta.tsrs8 also accepts Oxlint's object-form
`flagUnions` option, but both `strict` and `all` report 27–28 truthiness checks on React 19
`ReactNode` values, whose union includes a Promise. Those are not Promise misuse, so the Boolean
form stays. Numeric CSS parsing,
empty callback expressions, generic builder returns and compiler inference retain their
existing contracts rather than accepting destructive autofixes.

Astro 7.4.12 and Vite 8.3.8 retain their compatible framework/bundler pairing. Targeted lockfile
updates select `@astrojs/node` 11.1.13, `@hono/node-server` 2.1.8 and Hono 4.13.19 within their
parents' existing ranges. The existing Minimatch override advances to 11.0.8 for its compile-cost,
cache-retention and literal-escaping fixes. These updates add no audit exceptions or new overrides.

## Dependency override decisions (reviewed 2026-11-15)

Review owner ranges, security fixes and consumer behavior together; a clean audit alone does not prove compatibility.
The existing Blume patch and `deepmerge@^4` alias retain their removal conditions above.

| Original override                 | Decision and owner constraint                                                                                                          | Removal condition / verification                                                                                                            |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `@modelcontextprotocol/sdk`       | Remove the redundant pin; Blume accepts `^1.30.0`. Locked SDK remains 1.32.1.                                                          | No package or integrity change; frozen install and audit.                                                                                   |
| `@rspack/core`                    | Remove: Rsbuild 2.3.1 now supports the locked Rspack 2.3.1 through `~2.3.1`.                                                           | Native compiler, React Compiler, mock and browser suites verify the owner-supported resolution.                                             |
| Typography → selector parser      | Use the security-backported 6.1.6 rather than force 7.x onto Typography's exact 6.0.10. Shadcn independently resolves supported 7.2.1. | Remove when Typography accepts a fixed parser. Prose, excluded children and nested modifiers compile; representative CSS is byte-identical. |
| Vercel CLI config → Zod           | Remove after the supported Functions → OIDC → CLI-config update below.                                                                 | Fixed bundled and declared Zod; config passthrough, rejection and auth-file filtering regressions.                                          |
| Vercel routing → `path-to-regexp` | Keep 6.3.0 instead of the owner's exact vulnerable 6.1.0; do not force router's v8 grammar.                                            | Remove when routing-utils drops or updates the old import; optional/repeated rewrite captures must still work.                              |
| `deepmerge@^4`                    | Keep the scoped 1.1.2 security replacement; do not replace Formik's separate 2.x.                                                      | Fixed upstream owner release; hostile-key, array, custom-merge, cycle and clone regressions.                                                |
| `glob`                            | Keep 14.0.4 security remediation despite NFT's `^13.0.0`; no speculative latest-major substitution.                                    | Remove when NFT accepts a fixed version. Dynamic asset tracing covers symlinks, dotfiles and dependency-directory exclusions.               |
| `katex`                           | Remove: Mermaid 12.3.0 now accepts `^0.18.0`, resolving KaTeX 0.18.10 without a pin.                                                   | Preserve inline/display/error output and diagram math labels on the owner-supported family.                                                 |
| `lodash-es`                       | Remove: Chevrotain 13.2.0 no longer pins Lodash ES; remaining owners resolve fixed 4.18.1.                                             | Retain Mermaid parsing and Formik integration checks without a global pin.                                                                  |
| `minimatch`                       | Keep 11.0.8 for compile-cost, retained-cache and literal-escaping fixes, despite older ESLint/filelist ranges.                         | Remove when owners select fixed compatible releases; config matching and filelist expansion/exclusions exercise both API families.          |
| Router → `path-to-regexp`         | Keep 8.4.2. Although Router accepts `^8.0.0`, removing the override resolves vulnerable 8.2.0.                                         | Require an unforced fixed resolution and clean audit; keep v8 separate from Vercel's v6 replacement.                                        |
| `sharp`                           | Remove the redundant pin; Blume accepts `^0.35.5` and Astro `^0.35.4`. Locked Sharp/native packages remain unchanged.                  | Frozen install and image/documentation build; do not remove native image functionality.                                                     |

Selector-parser 6.1.6 and 7.1.8 fix the newer
[quadratic parsing advisory](https://github.com/postcss/postcss-selector-parser/security/advisories/GHSA-67xj-gfww-g738);
7.2.1 also restores constructor escaping compatibility and fixes its TypeScript declaration
([release notes](https://github.com/postcss/postcss-selector-parser/releases/tag/7.2.1)).
This project parses trusted build-time CSS, not remote selectors. Router's unpinned downgrade
reintroduces [optional-group](https://github.com/pillarjs/path-to-regexp/security/advisories/GHSA-j3q9-mxjg-w52f)
and [wildcard](https://github.com/pillarjs/path-to-regexp/security/advisories/GHSA-27v5-c462-wpq7) denial-of-service advisories.

CLI-config 0.3.1 bundled Zod 4.1.11: changing its installed dependency never rewrote that embedded code.
The supported chain from Astro's existing Functions range now selects Functions 3.11.3 → OIDC 4.0.9 →
CLI-config 0.4.0, whose artifact embeds Zod 4.6.7 and declares `^4.6.6`. This removes the ineffective
leaf override without overriding an owner's exact pin. The [collection-exhaustion advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5)
was not reachable through the old default object/scalar config schemas; nevertheless the new artifact fixes the embedded runtime.
Verification uses fixture config only, never real credentials, token refresh or deployment. New DPoP/affinity APIs are not adopted.

Dependency probes resolve each tool through its consuming package. The same tests exercise
Bun’s isolated local install and the hoisted CI install without relying on root-level transitive packages.

Run the owner compatibility checks with
`node scripts/run-tests.ts integration scripts/dependency-overrides.integration.test.ts scripts/deepmerge.integration.test.ts`.
These targeted probes do not certify every third-party feature or platform. Keep frozen installation, security audit,
registry consumers, form integrations, native compiler and complete documentation/browser gates before delivery.

## Client payload budgets

`@bufbuild/cel` stays at `^0.6.2`. Its RE2 0.6.2 fixes [an infinite loop](https://github.com/bufbuild/cel-es/issues/357)
when a pattern is compiled on an engine whose ICU ships Unicode 18 data (ICU 79, already in Homebrew Node):
`\p{L}` or a case-insensitive astral letter never finishes compiling with RE2 0.6.1.
[Protovalidate 1.3.2](https://github.com/bufbuild/protovalidate-es/releases/tag/v1.3.2) declares
CEL/RE2 0.6.2 directly. The former scoped override is removed: both this repository and registry
consumers now resolve the fixed runtime without a consumer-owned workaround. The existing isolated
RE2 compilation and bundle checks protect this boundary.

Own-code bundle checks remain in place. Fully resolved, no-externals host/default-UI probes additionally bound initial,
async and total gzip JavaScript: `motion` and `@uiw/react-codemirror` are absent from all chunks (UI transitions use native CSS / Base UI state attributes, and `JSONCodeEditor` loads each CodeMirror package through a dynamic import that keeps only the exports it uses, all in one `Promise.all`, so packages load in parallel and are tree-shaken to the extensions it uses, keeping the former basic-setup history, keymaps, bracket handling, folding and search without the wrapper); `date-fns` is absent from host and initial default-UI loads (AutoForm date normalization uses native `Date` helpers); and `Calendar` (`react-day-picker`), CodeMirror and the copy-toast module remain deferred from initial load. Built-route budgets follow representative routes'
static, literal-dynamic, inline and island module graphs, counting shared chunks once. Pagefind's runtime/worker and ELK's embedded fallback are accounted for explicitly; unexpected computed import or worker sites fail. These measure compressed artifact graphs,
not observed network traffic or CSS, font and WASM payloads.

## Formatting and edit hooks

Biome owns JavaScript, TypeScript, JSON and CSS/SCSS formatting. JavaScript files that contain JSX
must use `.jsx` instead of `.js`, `.mjs` or `.cjs`. Oxfmt owns Astro, Markdown and YAML; Biome still
lints those languages. Ultracite
reenabled Biome Markdown formatting after upstream whitespace fixes, but this repository keeps
one formatter for those files. MDX stays with Blume.
`bun run lint:fix` runs both formatters before the read-only lint gate. Biome skips files with
parse errors in the write phase, including import organization and other assist fixes. The
read-only gate still fails on those errors.

Oxfmt's `astro: true` requires the pinned `@astrojs/compiler-rs` development dependency.
Astro-only overrides preserve this project's single quotes and trailing-comma convention.
The project uses Astro 7, so it does not need the Astro 6 whitespace compatibility option.
Ultracite 8.1 replaces the local 8.0.2 Tailwind compatibility patch.

`ultracite fix --hook` leaves files unchanged when stdin has no readable edit path.
The hook integration suite exercises missing, unknown, invalid and unreadable payloads,
plus a valid edit that formats only its target. Run it with
`node scripts/run-tests.ts integration scripts/ultracite-hooks.integration.test.ts`.

## Rule decisions and coverage

`lint:rules` compares installed Biome, Oxlint, shadcn and React Doctor catalogs with explicit decisions.
New or removed rules fail until reviewed. Biome has 695 rules globally enabled as errors out of
880 explicit decisions. The React, Astro, Playwright, TanStack and type-aware presets match
this project's dependencies. React Native, Drizzle, Vue and Svelte presets are not installed.
`.oxlintrc.jsonc` records all 886 Oxlint decisions,
including nursery rules. Incompatible duplicate conventions retain one owner: Biome owns
mixed/type-only import placement and lowercase hexadecimal digits.
`prefer-return-this-type` is not safe for generic builders: an intersection silently erased the
field registry's accumulated literal names. A compiler-contract regression protects that API.

Framework-specific checks, opposite conventions, manual-memoization requirements and reflective
generic APIs cannot all be enforced simultaneously. Inapplicable checks remain explicitly off.
The 2.6.3 review enables 19 of its 33 new rules, including Boolean sort comparators,
unsafe returns and TanStack Query rest destructuring. Two existing applicable rules also
become errors: Playwright describe callbacks and scoped Astro styles. Positional Playwright
selectors remain valid for ordered collection tests; underscore conventions and mandatory
minimum animation durations add noise here. Loop expressions now use named inputs before iteration. `Iterator.zip` remains unavailable
in the project's Node 26 runtime.
Other disabled additions target frameworks the project does not use.

### Landmines and Ultracite 8.3

The existing Biome core, React, Astro, Playwright, TanStack and type-aware presets now resolve to
Ultracite 8.3.2. Biome keeps its previous automatic import style: mixed imports can inline their
type specifiers, while pure type imports erase at runtime. Oxlint still rejects type-only
specifiers that would emit an empty side-effect import. No lint severity was lowered to reconcile
the preset's new separated-import default.

Landmines 0.1.1 runs in the main Oxlint pass, not a separate check developers can forget.
The checked-in JSONC mirrors
`ultracite/oxlint/landmines`; `lint:rules` compares its plugin registrations and rule options with
the installed preset and independently enumerates every rule exported by the four plugins.
All ten rules must be errors, and scoped Landmines overrides are rejected.

| Namespace             | Rules                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------- |
| `landmines-testing`   | `no-test-doubles`, `strict-msw`, `no-fixed-sleep`, `no-unsignaled-poll`, `no-flake-masking` |
| `landmines-structure` | `colocated-tests`, `test-file-names`, `package-exports`                                     |
| `landmines-style`     | `no-comments`                                                                               |
| `landmines-types`     | `no-explicit-return-types`                                                                  |

The stricter existing no-comment and no-suppression checks remain active. Native form code keeps
its explicit public contracts through typed bindings, typed results, and type-only overloads
instead of coercing narrowed values or unpinning declarations.

**Detection limits.** Landmines 0.1.1 recognizes Jest and Vitest replacement APIs, but does not
consistently recognize Rstest or Bun. `lint:tests` adds checks for direct Rstest module/global
replacements and function-double factories, and Bun's `mock(implementation)` and `mock.module`.
The supplement also checks direct Rstest retry/timeout configuration and polling on recorders
through `rs.waitFor` or Testing Library’s `waitFor`. Keep test, hook, and assertion calls under their original names. A fixture
can extend `test as base` but must register cases as `test(...)`. Skips, focused cases, conditional
registration and expected-failure modifiers can hide a regression. They are rejected for runner
imports, fixtures and Bun's typed globals. Assert the specific failure instead. A bare
`expect(value)` is not an assertion. MSW 2 listeners and workers must explicitly set `onUnhandledRequest: 'error'`;
allow real traffic with individual passthrough handlers. These are local AST checks, not
whole-program data-flow analysis.

Landmines' colocation rule resolves imports into conventional package `src/` roots. The local
check also resolves runtime imports using the repository's TypeScript configuration and requires
adjacency when it can identify a single implementation owner. It does not guess owners for
multi-module workflows, E2E, or conformance suites.

The existing Rstest **project** deadlines are separate from per-test timeout bumps and are not
recognized by upstream's config visitor. Do not raise them to hide a failing test. Use explicit
readiness, real HTTP responses, and native browser assertions instead.

Oxlint now owns three orphaned Ultracite core checks: named capture groups, references to
deprecated APIs, and confusing use of void results. Void-only shorthand and callbacks with void
contracts stay valid because their callers discard the result; using a void result as a value
still fails. No file is excluded from these rules.

[AGENTS.md](../AGENTS.md) is the shared instruction entry point. Claude and Copilot have pointers to
the same rules. CI runs the same checked-in commands for all contributors: neither an AI-specific
hook nor an editor extension is necessary for enforcement. See the
[adoption and coverage record](verification/landmines-migration.md).

### Lintmax profile

The [Lintmax 0.1.109 package](https://www.npmjs.com/package/lintmax/v/0.1.109) supplies the policy,
not a second formatter. We enabled 78 more errors from its `oxlintrc.json` in the pinned
Oxlint pass: 30 accessibility, 24 React, 21 test, two import and one TypeScript rule. For example,
empty anchors, children on void elements and expectations without matchers now fail checks.
The Vitest plugin does not recognize every Bun or Rstest binding; `lint:tests` covers the latter.

Review upgrades against the published package's Oxlint categories, plugin list and explicit
exceptions. Keep Biome and Oxfmt as the formatters. Running Lintmax's self-updating CLI in CI
would give the same commit different tools over time and conflict with this project's style.

### Suite discovery and CI ownership

`bun run test:discovery` runs `test:unit` with a fresh Bun timings report, then asks each
Rstest suite for its files without starting servers. Each authored runtime test must appear
once. Both host viewports are required and count as one suite; compiler fixtures are separate.
`verify` rebuilds the registry and fails on drift. In parallel, `docs` owns the built-site
browser journeys and audit against the checked-in registry. `quality:gate` runs both locally.

`doctor:strict` runs the same full, warning-blocking React Doctor command as `doctor`, once.
It also checks the JSON report: a successful exit with skipped maintainability checks is
not a clean scan. Every project must finish and scan files. The gate prints the reason
for an incomplete run rather than retrying it or extending the analysis deadline.

Installed consumers build each HTML entry before Vite serves it. Desktop and mobile tests
share a two-worker pool. They check the optimized bundles without spending browser
deadlines on compilation. The fixture leaves ring and error colors as host variables so
the browser resolves the same color mix after minification.

QuickJS execution uses Chromium's WebAssembly engine, not Bun's. The separate worker suite
exercises the production worker boundary. Chromium uses one worker to keep page startup
out of another test's form and tooltip timing budgets. Built-site and installed-consumer projects are independent.
The docs runner awaits the build before it starts measuring preview readiness.

### Cloudflare Oxlint preset review

Protoform adopts five rules from the quality plugin exposed by the published
[Cloudflare Oxlint preset 0.1.0](https://npmx.dev/package/@cloudflare/oxlint-config).
The plugin is shipped by
[nkzw](https://github.com/nkzw-tech/oxlint-config) and adapts rules from
[Dillon Mulroy’s anti-slop plugin](https://github.com/dmmulroy/anti-slop/tree/13909c9e07590f5a85d93c62712259fe14a883f7).
These are syntax and scope checks. The existing tsrs beta runner still handles
type-aware lint and compiler diagnostics.

| Enabled rule                 | What it prevents                                                         |
| ---------------------------- | ------------------------------------------------------------------------ |
| `no-array-filter-map`        | Adjacent eager array transforms that can use a single pass.              |
| `no-object-parameters`       | Bare `object` inputs instead of the shape a function can consume.        |
| `no-reduce-accumulator-copy` | Growing reducer copies that the existing spread rule does not cover.     |
| `no-unknown-type-aliases`    | Aliases that hide `unknown`; keep it visible at real parsing boundaries. |
| `no-widen-then-assert`       | Erasing a known local type and asserting it back later.                  |

This is selective adoption, not a replacement preset. Cloudflare's test and JavaScript
overrides turn off safety checks Protoform currently enforces, and its import-style
rules overlap with Biome. Local compiler options, plugins, generated-file ignores, and
exact bridge exemptions are unchanged. `lint:rules` checks all 12 plugin decisions against
the installed catalog. Seven remain off:

| Deferred rule(s)                                  | Why they stay off                                                                     |
| ------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `no-chained-type-assertions`                      | Generic form-library and React bridges need type proofs, not different casts.         |
| `no-conditional-empty-object-spread`              | Adapters use this pattern to omit optional properties, not pass `undefined`.          |
| `no-known-value-widening`                         | It also flags intentional return shapes for adapters and demo factories.              |
| `no-reflect-apply`, `no-reflect-get`              | Dynamic dispatch and property access are used at descriptor and adapter seams.        |
| `no-unknown-returns`, `no-unsafe-dictionary-type` | Some descriptor-driven values are intentionally untyped until the caller parses them. |

### Biome 2.6.4 additions

The installed schema adds 30 rule decisions. Six gain error-level enforcement; recursion is production-scoped:

| Rule                    | Reason                                                                         |
| ----------------------- | ------------------------------------------------------------------------------ |
| `noConsoleSpaces`       | Avoid doubled separators in multi-argument console output.                     |
| `noMagicArrayFlatDepth` | Name non-default flattening depths; no explanatory comment is required.        |
| `noReturnArrayPush`     | Do not accidentally return an array length from a collector or callback.       |
| `noUselessRecursion`    | Use iterative production traversal where self-calls add avoidable stack depth. |
| `noYamlBooleanKeys`     | Quote boolean-looking mapping keys so they remain strings.                     |
| `useWhileLoopCondition` | Put a loop's leading break condition in its header.                            |

The 22 new Vue/Svelte checks remain off because this project uses neither framework.
`noNull` remains off: JSON, protobuf values, React refs and absent UI output legitimately use
`null`; replacing it with `undefined` changes contracts. IIFE readability stays with Oxlint: Biome's `noUnreadableIife` fixer expands arrow returns
that the required `arrow-body-style` fixer immediately collapses. An executable probe preserves the existing Oxlint diagnostic and verifies that accepted
named factories are stable across repeated formatter/fixer passes. `noUselessRecursion` is enabled in `registry/`, `examples/`
and `components/`, not test-only screenshot polling, which must remain sequential under
its existing await-in-loop ban. No previously enforced rule was weakened.
Oxfmt still owns Markdown formatting, even with Biome's Markdown fixes, so formatters do not compete.

Adoption replaces needless wrapper-validation recursion.
CEL cause traversal now preserves original diagnostics for deep or cyclic error collections
instead of replacing them with a stack-overflow error. Public evaluator regressions cover both.

### Biome 2.6.5–2.6.6 additions

Biome 2.6.6 fixes rule selection in groups exceeding 256 entries. The nursery group now
has 281 explicit decisions. The upgrade reviews all 97 additions since 2.6.4 and enables
34 as errors, including invalid numeric arguments, constant comparisons, event/Promise
misuse, Playwright browser-scope references, stable Query clients and Tailwind v4 variable
shorthand. Dynamic-delete checks align with the existing Oxlint rule; excessive nesting is
bounded at four blocks. Both checks accept the current source without exemptions.
The full-config regression exercises a rule beyond index 255 as well as invalid numeric
precision, while continuing to accept intentional `null` values.

The 60 new Vue, Svelte and Next.js checks stay off because those runtimes are not used.
Three other additions remain off: `noMapSpread` can replace immutable per-item copies with
an unsafe `Object.assign` fix that mutates the original objects;
`noSyncMethods` rejects intentional CLI/test setup; `usePackageJsonCpu` would unnecessarily restrict
architecture-independent source consumers. No previously enforced rule is weakened.

Source adoption makes nullable conditions explicit without changing empty-string fallbacks,
uses equivalent array predicates and Tailwind shorthand, and annotates the sequential server
startup reducer's Promise accumulator. Registry copies are regenerated from authored source.

### Biome 2.6.7–2.6.8 additions

The installed schema adds 49 nursery rules across these two patches; 31 become errors.
They cover invalid Fetch options, late `event.currentTarget` reads, deprecated Buffer
construction, redundant types/spreads, invalid namespace imports, global regular expressions,
mock assertions, package licenses and YAML structure. Every pre-upgrade rule decision and
exception boundary is unchanged. Three conformance helpers now check `Array.find()` results
explicitly against `undefined` to satisfy the updated type inference.

The remaining 18 additions are explicitly off:

- Ten target Drizzle, Vue or Svelte, which are not project runtimes.
- `noDisabledAttribute` conflicts with intentional native disabled controls, which prevent
  editing and submission rather than merely announcing an unavailable action.
- `noExcessiveSelectorComplexity` and `noTailwindRestrictedClasses` require project-specific
  limits/denylists that this upgrade does not introduce.
- `useConsistentBooleanName` would impose new names on public protobuf/form contracts;
  `useCalledWith` rejects intentional lifecycle call-count assertions.
- `noYamlEmptyMapValues` rejects intentional YAML null values, including workflow event declarations.
- `noMisusedSpread` incorrectly treats the JSON editor's `Array.isArray()`-narrowed,
  subsequently reassigned array as a string inside React callbacks.
- `useAtomicUpdates` does not recognize the QuickJS controller's revision guards/submission
  lock or the screenshot poller's sequential updates. These are not unguarded stale writes.

The release-hardening suite rejects invalid Fetch bodies, non-global `replaceAll()` regexes,
late `currentTarget` access and empty YAML sequence entries, and accepts valid counterparts.
The full source lint gate exercises the intentionally accepted cases above.

Biome 2.6.8 improves flow narrowing, conditional types and overload selection. The faster
suppression-free and Tailwind lint paths apply without configuration changes; this repository
has not benchmarked the upstream performance claims. Markdown/YAML formatting remains with Oxfmt.

### Biome 2.6.9, Oxlint 1.95–1.96 and tsrs 7.1 beta additions (reviewed 2026-12-02)

Blume 2.2.7 and React Doctor 0.9.23 were already the latest stable releases. Biome 2.6.9 adds
28 nursery rules, which Ultracite 8.3.2 leaves off; this review enables 21 of them as errors.
Most found nothing in the current source and now guard against `delete` on array elements,
Astro default exports, useless `bind()`, nested ternaries, default values and `Set`
construction, conflicting Tailwind classes and incomplete TanStack Query keys. Five need
source changes:

- `noTestGlobals`: 99 Rstest files import `test` from `@rstest/core` instead of relying on the
  runner's global. Biome's own fix would import from `@jest/globals`, so it is not used.
- `useExpectToStrictEqual`: 359 `toEqual()` assertions become `toStrictEqual()`, which also
  checks `undefined` properties, array sparseness and class types.
- `noExpectToHaveBeenCalledOnce`, `useEarlyContinue` and `useExpectToHaveLength` apply their fixes.

Seven additions stay off. The Vue and Biome-plugin rules target code this project does not
have. `useTopLevelDescribe` would wrap 109 flat test files in `describe` blocks without adding
isolation. `noTestHooks` only sees Playwright member hooks such as `test.beforeEach`, which the
end-to-end suites use for shared navigation and page-error collection.
`useConsistentIndexedObjectStyle` conflicts with the existing mergeable public dictionary
interfaces, as its Oxlint counterpart does.

Upgrading also tightens existing rules. Ultracite 8.3.1 sets `useImportType` to
`separatedType`, so 171 files move inline `type` specifiers into separate `import type`
declarations, matching the Oxlint and ESLint presets. Biome 2.6.9's `noMisusedPromises` reports
React 19 `ReactNode` labels used directly as conditions; those components now test
`Boolean(label)`. `noUnnecessaryConditions` removes optional chaining that an earlier guard
already proved safe, and the chart tooltip value type now admits the `null` it already handled.

Oxlint 1.95–1.96 adds 14 rules. `typescript/no-unsafe-class-instance-assignment` needs
tsrs 7.1.0-beta.tsrs5 or later, which the pinned 7.1.0-beta.tsrs8 satisfies. It and
`jsdoc/require-template-description` are errors and find nothing. The
twelve Jest and Vitest padding rules stay off like the existing padding rules: the formatter owns
blank lines, and the Vitest variants alone report about 2,900 sites.

React Doctor overrides were re-derived from a run with every override removed. Fifty-five
file and rule pairs no longer matched any finding, mostly Motion-era exemptions (`use-lazy-motion`,
`prefer-motion-transform-property`, `no-layout-property-animation`), plus blanket
`no-barrel-import` and `no-multi-comp` component globs. They are removed; 15 entries remain.
`docs:blume:audit` no longer skips `url_style`, which reports nothing.

### Biome 2.6.10 additions (reviewed 2026-12-04)

Biome 2.6.10 adds 36 nursery rules, which Ultracite 8.3.2 leaves off; this review enables 21 of
them as errors. Fourteen find nothing in the current source and now guard against AMD modules,
bracket access on `Map` and `Set`, duplicate and mutable exports, negated equality comparisons,
outer-scope references in isolated functions, deprecated Sass color functions, `export *` from
modules without named exports, TanStack Query results used as hook dependencies, query options
built without `queryOptions()`, and index-existence, negative-index and `Set` method idioms.
`useConsistentBooleanProps` uses its `implicit` mode, which matches React Doctor's shorthand
`true` props.

Seven need source changes:

- `noTailwindLegacyImportant`: 31 classes in 18 registry files move the important modifier to
  Tailwind 4's suffix form, so `!border-input` becomes `border-input!`. Tailwind compiles both
  forms to the same declarations and variant selectors; only the class name changes.
- `useElseIf`: 24 adjacent comparisons of the same value use `else if`; 19 are in tests. They were
  edited by hand: in 2.6.10, the rule's unsafe fix duplicated and dropped branches when it rewrote
  several neighboring `if` statements in one pass, so do not apply it with `--unsafe`.
- `noBreakInNestedLoop`: the bookstore demo's update-mask loop and the Protovalidate violation
  path move their `switch` statements into helper functions.
- `noDuplicateIfBranches`: the protoc plugin's message-field walk merges three identical branches.
- `useCustomErrorDefinition`: `ProtoOperationError` and the CEL cost-limit error accept optional
  `ErrorOptions` and pass them to `super()`, so callers can attach a `cause`.
- `noArrayReduce`: the CEL expression-id maximum uses a loop. The promise chains that start test
  servers and install version-matrix consumers one at a time keep `reduce()`, because
  `noAwaitInLoops` rejects the loop form. Those two scripts are the only exemption, listed in
  `scripts/lint-exceptions.ts`.
- `useConsistentDefaultExportStyle`: two demo components declare their default export inline.

Fifteen additions stay off. `noMixedReturns` conflicts with `noUselessUndefined`: without a
return type, the `return undefined` it asks for is rejected, and most of its 110 reports are
React cleanup callbacks that return early with `return;`. The eleven Convex and three Vue rules
target code this project does not have.

Upgrading also changes existing rules. `useTailwindSortedClasses` reorders seven class strings
(safe fix). `useStrictBooleanExpressions` reports a nullable lookup in
`scripts/check-core-boundaries.ts`, which now reads each file name with its contents.
`useAwaitThenable` no longer infers the consumer version-matrix `.then()` chain as a Promise, so
it uses the same `async` reducer as the test-server chain.

On this repository, `biome check .` averaged 20.7 s on 2.6.10 and 25.9 s on 2.6.9 with the same
configuration, about 20% faster. Each figure is five warm runs on a shared machine (18.7–23.4 s and
24.7–27.5 s). With the 21 new error rules it averaged 19.7 s.

### Biome 2.6.11 additions

Seven new nursery rules run as errors. `noUnknownAtRuleDescriptor` checks CSS descriptors and
`usePackageJsonValidOs` checks package metadata. `useRegexIgnoreCase` flags redundant case pairs.
`noUnsafeMemberAccess`, `useConsistentGenericConstructors`, `usePromiseParamNames` and `useSetHas`
agree with existing Oxlint checks.

`useAwaitInsteadOfThen` stays off, matching Oxlint's `promise/prefer-await-to-then` decision.
Synchronous React effects can attach rejection and cleanup handlers to background work while
returning a teardown function. Requiring `await` there would introduce extra async wrappers.

### Strictness follow-up (reviewed 2026-12-06)

At review time, the npm stable tags were Biome 2.6.10, Ultracite 8.3.2, Blume 2.2.7 and React Doctor
0.9.23; all four were already pinned. This follow-up adds enforcement rather than changing
dependency versions or switching presets.

- `noMisusedSpread` and `noYamlEmptyMapValues` run without waivers. A checked `JSONValue[]` annotation
  preserves callback inference; explicit YAML nulls leave the parsed workflows unchanged.
- `useConsistentIndexedObjectStyle` requires `Record` for plain dictionaries. Public declarations
  remain interfaces extending `Record`, preserving augmentation, readonly dependency values and
  string/number keys rather than adopting breaking type aliases.
- `useAtomicUpdates` detects stale writes across suspension points. Server fixtures release their
  cleanup handle before awaiting it. Only the revision-protected QuickJS controller and sequential
  screenshot poller remain exempt.
- `useBaseline` checks CSS compatibility. Only `theme.css` allows its existing `fullscreen` selector
  and `user-select` property as progressive enhancements.

Callback nesting is capped at five (Ultracite's preset allows ten), and the secret entropy
threshold is 65, the tighter setting that catches the synthetic regression fixture without
new diagnostics on the authored tree. `useElseIf` remains an error, but its unsafe fixer is
disabled: it can duplicate or drop neighboring branches in Biome 2.6.10. Ultracite's
`useUnicodeRegex` diagnostic remains active with its behavior-changing flag fix marked unsafe.

Astro regains import, variable and iterable-key checks. Only the bookstore template retains the
unknown-attribute waiver for valid HTML `class` attributes inside template expressions. Test files
now inherit the misplaced-assertion check. Tailwind shorthand and catalog import-order waivers
are removed, along with stale waivers in the CEL runtime, multi-select and React error boundary.
`useAwaitThenable` and `noUnnecessaryConditions` remain waived only where the current analyzer
still reports valid code.

[Oxfmt 0.81.0](https://github.com/oxc-project/oxc/releases/tag/oxfmt_v0.81.0) preserves explicit
YAML block-scalar indentation during reformatting. The prior version could change the parsed
value; a CLI regression exercises the difference. No formatting ownership changed.

`docs:blume:validate:gate` makes the [Blume source validator](https://useblume.dev/docs/cli/validate)
fail on unexpected warnings in both local gates and docs CI. The one intentional loopback server
warning for `./openapi.yaml` at `http://127.0.0.1:55012` remains visible; duplicate or different
warnings fail. Use `docs:blume:validate` with flags such as `--strict` or `--external` to run the
upstream CLI directly. The offline audit already runs every applicable check, and React Doctor
keeps its existing full warning-blocking scan.

### Release hardening

Additional compatible checks now enforce:

- `promise/always-return`: return intermediate promise results. `ignoreLastCallback: true`
  permits terminal side effects; it does not exempt returned multi-statement callbacks.
- `typescript/return-await`: `error-handling-correctness-only` prevents promises escaping
  `try`/`catch` without imposing an opposite return style elsewhere.
- `typescript/no-unsafe-type-assertion`: prefer runtime guards, validated JSON, discriminated
  unions and typed CSS-variable objects instead of narrowing casts.
- `noConditionalExpect` and `useExpect`: tests must execute assertions. Assertion helpers use
  `expect.hasAssertions()`; fixture-specific assertions are selected before test registration.
- `useAstroClientOnlyDirectiveValue`: client-only islands name their renderer.
- `useUniqueElementIds`: production components use instance-specific IDs. Isolated tests may
  exercise explicit IDs. `ChartContainer` and `ChartStyle` are excluded because their `id`
  scopes `data-chart`, not a DOM ID.
- `noExplicitAny` remains an error in inherited test-file overrides, not only production code.

The assertion rule has four scoped override groups naming 18 exact integration files in
`.oxlintrc.jsonc`, not directories or tests. These bridge runtime protobuf descriptors to Buf
conditional types, dynamic native form-library paths, erased React-context generics, custom
control names/ReactNode metadata, and Base UI render/ref/Motion contracts. Other unsafe-value
checks remain active in those files. Changes to these contracts need the hook, adapter,
conversion, preservation, registry and consumer suites; disabling the rule does not validate
external data. `scripts/release-hardening.test.ts` runs the installed linters on bad and valid
fixtures, including rejection of unsafe assignments inside an assertion-exempt bridge.

Runtime regressions found during adoption are covered directly: numeric step controls deliver
real change events and preserve ref attachment; repeated demo forms keep labels isolated;
malformed oneofs and FieldMasks are rejected rather than discarded. CEL runtime failures now
block validation with a safe root error instead of returning success. Providers cannot submit
primitive or array success values; all four form engines exercise rejection and recovery.
Applications that depended on fail-open CEL behavior must correct their expressions.

Existing compatibility/false-positive exemptions remain visible. `lint:exceptions` compares all
four lint configs against `origin/main`, including Oxlint. It rejects global error downgrades and
new or broadened waivers for protected rules. It permits narrowing existing waivers and bounded
adoption of a previously globally disabled rule, provided that rule had no scoped baseline policy.
The approved Biome 2.6 false-positive owners remain explicit and separately bounded.

Ordinary lint/fix commands reject compiler, linter, formatter and React Doctor suppression comments.
The scanner parses comments, including those after interpolated templates, rather than rejecting
strings that merely document directives. Alternate/nested quality configs are rejected.

`lint:coverage` verifies actual Biome/Oxlint file discovery, including Markdown, YAML and SCSS.
It reads the file list from the same warning-blocking Biome check that enforces formatting,
imports, and lint rules. A linter-only file filter or disabled linter would break this guarantee.
The authored `buf.gen.*.yaml` configs are explicitly included after Ultracite's generated-file
ignore; their names do not make them generated outputs.
`typecheck:coverage` verifies native
compiler programs, including tests and JavaScript. Only exact reviewed outputs in
`scripts/generated-sources.json` are exempt from source ownership. A new `gen/escape.ts` or
`escape_pb.ts` is not exempt. MDX uses Blume's parser/typechecker/build/audit, not Oxfmt's different grammar.

These checks prevent accidental bypasses, not malicious edits to the gates themselves. Protect
required CI checks and review policy changes at the repository-hosting layer.

## Upstream evidence

- [Landmines source and rule reference](https://github.com/interfere-inc/landmines)
- [Ultracite 8.3.0 Landmines preset](https://www.ultracite.ai/changelog/ultracite-8-3-0)
- [Ultracite 8.3.1 patch](https://www.ultracite.ai/changelog/ultracite-8-3-1)
- [Biome 2.6.8 release notes](https://github.com/biomejs/biome/releases/tag/%40biomejs%2Fbiome%402.6.8)
- [Biome 2.6.7 release notes](https://github.com/biomejs/biome/releases/tag/%40biomejs%2Fbiome%402.6.7)
- [Biome 2.6.6 release notes](https://github.com/biomejs/biome/releases/tag/%40biomejs%2Fbiome%402.6.6)
- [Biome 2.6.5 release notes](https://github.com/biomejs/biome/releases/tag/%40biomejs%2Fbiome%402.6.5)

- [tsrs CLI usage](https://github.com/oxc-project/tsrs/blob/main/docs/USAGE.md)
- [tsrs compatibility and platform support](https://github.com/oxc-project/tsrs/blob/main/docs/COMPATIBILITY.md)
- [Ultracite 8.1 release notes](https://github.com/haydenbleasel/ultracite/pull/857)
- [Ultracite upgrade guide](https://www.ultracite.ai/docs/upgrade)
- [Biome 2.6.4 release notes](https://github.com/biomejs/biome/releases/tag/%40biomejs%2Fbiome%402.6.4)
- [Biome 2.6.3 release notes](https://biomejs.dev/internals/changelog/version/2-6-3/)
- [Oxfmt Astro configuration](https://www.ultracite.ai/docs/configuration#formatting-astro-files-oxfmt)
- [Oxlint release notes](https://github.com/oxc-project/oxc/releases/tag/oxlint_v1.92.0)
- [Type-aware Oxlint](https://oxc.rs/docs/guide/usage/linter/type-aware)
- [Biome conflicting-rule guidance](https://biomejs.dev/guides/upgrade-to-biome-v2/)
- [Blume release notes](https://github.com/haydenbleasel/blume/releases/tag/blume%402.2.7)
- [React Scan installation](https://github.com/aidenybai/react-scan#manual-installation)
