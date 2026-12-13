# Protoform UI · measurements

Main [742e65e71](https://github.com/malinskibeniamin/protoform/commit/742e65e71c5e1cee491423b38acc3c40488f2412) vs [PR #160](https://github.com/malinskibeniamin/protoform/pull/160) at [b6bae9fc2](https://github.com/malinskibeniamin/protoform/commit/b6bae9fc243d73882c9b8ca65d51b1e5c71a4d06).

## Lint

Median seconds for a complete `bun run lint`. This is a local measurement, not end-to-end CI latency.

| Profile | Time | Main | PR | Reduction | Faster PR runs |
| --- | --- | ---: | ---: | ---: | ---: |
| Default | Elapsed | 22.078 | 16.814 | 23.8% | 5 / 5 |
| Default | CPU | 93.006 | 56.586 | 39.2% | 5 / 5 |
| Rayon / Go = 3 | Elapsed | 36.411 | 22.700 | 37.7% | 5 / 5 |
| Rayon / Go = 3 | CPU | 85.722 | 51.514 | 39.9% | 5 / 5 |

[All 32 samples](lint-timings.csv), including warm-ups and 1-minute system load at the start of each run. Every lint command exited 0. Each reduction is the difference between medians divided by the main median. CPU is aggregate user + system time, which can exceed elapsed time.

### How to repeat

1. Use two clean source trees with the exact tracked files of each revision. On each, install with Bun 1.4.4 and `bun install --frozen-lockfile --linker hoisted`. We used Node 26.13.0 on a shared 14-core Apple M4 Max, Darwin 25.6 arm64. No build products were needed. Check that running the commands leaves the tracked trees clean.
2. Run the two revisions one at a time, back to back. Alternate the first revision on each pair. Warm each side three times, then record five pairs. Measure the whole command with a monotonic clock and child-process CPU counters, redirecting both output streams to a log.
3. We first ran with `RAYON_NUM_THREADS=3` and `GOMAXPROCS=3`, then repeated with both variables unset, fresh installs and the starting order reversed. These variables limit the corresponding runtimes, not every tool. Neither profile sets `NODE_COMPILE_CACHE`.

Biome reported 899 files on main and 923 on the PR. Oxlint reported 832 and 850. The new gate reads file coverage and diagnostics from one Biome check. It also checks runner-specific test patterns. This measures the combined change, not the cost of a single rule.

## Consumer payload

[All eight builds](consumer-bytes.csv) use the production Vite 8.3.8 [consumer budget settings](https://github.com/malinskibeniamin/protoform/blob/b6bae9fc243d73882c9b8ca65d51b1e5c71a4d06/scripts/bundle-budget.integration.test.ts#L43). Each build re-exports the real AutoForm entry with no externalized packages. Gzip each emitted JavaScript chunk independently. Follow static imports from the entry to calculate initial bytes. Sum the remaining chunks for deferred bytes. The two builds per entry and revision agreed exactly.

| Entry | Main initial | PR initial | Change | Deferred, both | PR total / budget |
| --- | ---: | ---: | ---: | ---: | ---: |
| Host | 202,237 | 202,451 | +214 B | 0 | 202,451 / 215,000 |
| Default UI | 338,853 | 339,092 | +239 B | 181,839 | 520,931 / 535,000 |

The lint improvement is not a runtime speed claim. Neither demo chunks nor documentation application bundles are used to estimate consumer payloads.
