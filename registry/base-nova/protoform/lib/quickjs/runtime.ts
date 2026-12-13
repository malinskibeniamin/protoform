import type { ContextOptions, QuickJSRuntime, Scope } from 'quickjs-emscripten-core';

export function executionLimitReached(startedAt: number, now: number) {
  return now >= startedAt + 50;
}

export function createQuickJsContext(
  scope: Scope,
  runtime: QuickJSRuntime,
  options: Pick<ContextOptions, 'intrinsics'> = {}
) {
  scope.manage(runtime);
  runtime.setMemoryLimit(8 * 1024 * 1024);
  runtime.setMaxStackSize(256 * 1024);
  const context = scope.manage(runtime.newContext(options));
  const startedAt = performance.now();
  runtime.setInterruptHandler(() => executionLimitReached(startedAt, performance.now()));
  return context;
}
