import RELEASE_SYNC from '@jitl/quickjs-wasmfile-release-sync';
import { expect, test } from '@rstest/core';
import { DefaultIntrinsics, errors, newQuickJSWASMModuleFromVariant, Scope } from 'quickjs-emscripten-core';
import { createQuickJsContext, executionLimitReached } from './runtime';

test('interrupts at the 50 ms execution boundary, not one clock tick later', () => {
  expect(executionLimitReached(100, 149.99)).toBe(false);
  expect(executionLimitReached(100, 150)).toBe(true);
});

test('releases the WASM runtime if QuickJS rejects a context during creation', async () => {
  const module = await newQuickJSWASMModuleFromVariant(RELEASE_SYNC);
  const runtime = module.newRuntime();
  const intrinsics = { ...DefaultIntrinsics, Unsupported: true };
  expect(() => Scope.withScope((scope) => createQuickJsContext(scope, runtime, { intrinsics }))).toThrow(
    errors.QuickJSUnknownIntrinsic
  );
  expect(runtime.alive).toBe(false);
});
