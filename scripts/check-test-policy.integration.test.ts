import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from '@rstest/core';

function probe(cwd: string) {
  return spawnSync('bun', [resolve('scripts/check-test-policy.ts')], { cwd, encoding: 'utf8' });
}

function initializeFixture(cwd: string) {
  const init = spawnSync('git', ['init', '--quiet'], { cwd, encoding: 'utf8' });
  if (init.status !== 0) {
    throw new Error(init.stderr, { cause: init.error });
  }
  writeFileSync(join(cwd, 'tsconfig.json'), '{}');
}

test('discovers test helpers and rejects native runner replacements, retries, and recorder polling', () => {
  const directory = mkdtempSync(join(tmpdir(), 'protoform-test-policy-'));
  const file = join(directory, 'e2e.test-utils.ts');
  const imports =
    "import { rstest as runner } from '@rstest/core';\nimport { mock as recorder } from 'bun:test';\nimport { waitFor as eventually } from '@testing-library/react';";
  try {
    initializeFixture(directory);
    writeFileSync(
      file,
      `${imports}
runner.fn(() => 'replacement');
runner.mock('./dependency', () => ({}));
runner.mockObject(console);
runner.importMock('./dependency');
runner.requireMock('./dependency');
recorder(() => 'replacement');
recorder.module('./dependency', () => ({}));
runner.setConfig({ retry: 1, testTimeout: 60000 });
runner.waitFor(() => expect(recorder.mock.calls).toHaveLength(1));
eventually(() => expect(onSubmit).not.toHaveBeenCalled());
`
    );
    const rejected = probe(directory);
    expect(rejected.status, rejected.stderr).toBe(1);
    expect(rejected.stderr).toContain('e2e.test-utils.ts');
    expect(rejected.stderr.match(/spies must only observe/gu)).toHaveLength(7);
    expect(rejected.stderr).toContain('do not set retry, testTimeout, or hookTimeout inside tests');
    expect(rejected.stderr.match(/instead of polling recorded calls/gu)).toHaveLength(2);

    writeFileSync(
      file,
      `${imports}
runner.fn();
runner.fn(undefined);
runner.mock('./dependency', { spy: true });
runner.mockObject(console, { spy: true });
runner.spyOn(console, 'info');
recorder();
eventually(() => expect(input).toHaveAttribute('aria-invalid', 'true'));
`
    );
    const accepted = probe(directory);
    expect(accepted.status, accepted.stderr).toBe(0);
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
});

test('requires a clear implementation owner outside package src directories', () => {
  const directory = mkdtempSync(join(tmpdir(), 'protoform-test-owner-'));
  const owner = join(directory, 'components', 'feature');
  const detached = join(directory, 'subject.test.ts');
  const colocated = join(owner, 'subject.test.ts');
  try {
    initializeFixture(directory);
    mkdirSync(owner, { recursive: true });
    writeFileSync(join(owner, 'subject.ts'), 'export const value = 1;\n');
    writeFileSync(detached, "import { value } from './components/feature/subject';\nexport const checked = value;\n");
    const rejected = probe(directory);
    expect(rejected.status, rejected.stderr).toBe(1);
    expect(rejected.stderr).toContain('colocate this test with its implementation in components/feature');

    renameSync(detached, colocated);
    writeFileSync(colocated, "import { value } from './subject';\nexport const checked = value;\n");
    const accepted = probe(directory);
    expect(accepted.status, accepted.stderr).toBe(0);
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
});

test('keeps tests and hooks visible to Landmines and rejects assertions without a matcher', () => {
  const directory = mkdtempSync(join(tmpdir(), 'protoform-runner-bindings-'));
  const file = join(directory, 'subject.test.ts');
  try {
    initializeFixture(directory);
    writeFileSync(
      file,
      `import { beforeEach as prepare, describe, test as check, expect } from '@rstest/core';
import * as bun from 'bun:test';
import { test as scenario } from './e2e.test-utils';
prepare(() => Promise.resolve());
check('does not retry', { retry: 1, timeout: 20000 }, async () => {
  await new Promise(resolve => setTimeout(resolve, 100));
});
bun.test.skip('ignored', () => {});
scenario.only('focused', () => {});
declare const { it }: typeof import('bun:test');
it.if(false)('filtered out', () => {});
describe.skipIf(true)('skipped suite', () => {});
const test = check.extend({});
test.runIf(false)('not run', () => {});
test.todo('not implemented');
test.skip('skipped', () => {});
test.fails('any failure', () => {});
expect(1);
expect(2).not.toBe;
`
    );
    const rejected = probe(directory);
    expect(rejected.status, rejected.stderr).toBe(1);
    expect(rejected.stderr.match(/visible to Landmines/gu)).toHaveLength(4);
    expect(rejected.stderr.match(/call a matcher/gu)).toHaveLength(2);
    expect(rejected.stderr.match(/unconditional case/gu)).toHaveLength(6);

    writeFileSync(
      file,
      `import { test as base, expect } from '@rstest/playwright';
const test = base.extend({ browserName: 'chromium' });
test('renders the title', async ({ page }) => {
  await expect(page).toHaveTitle('Protoform');
  expect([1]).toContainEqual(expect.any(Number));
});
const check = new RegExp('title');
check.test('title');
const parser = { skipIf: Boolean };
parser.skipIf('title');
`
    );
    const accepted = probe(directory);
    expect(accepted.status, accepted.stderr).toBe(0);
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
});

test('requires MSW to reject unmatched requests without restricting other servers', () => {
  const directory = mkdtempSync(join(tmpdir(), 'protoform-msw-policy-'));
  const file = join(directory, 'api.test.ts');
  const imports = `import { setupServer as setup } from 'msw/node';
import { setupWorker } from 'msw/browser';
const server = setup();`;
  try {
    initializeFixture(directory);
    writeFileSync(
      file,
      `${imports}
server.listen({ onUnhandledRequest: () => undefined });
setupWorker().start({ onUnhandledRequest: 'error', ...options });`
    );
    const rejected = probe(directory);
    expect(rejected.status, rejected.stderr).toBe(1);
    expect(rejected.stderr.match(/onUnhandledRequest: 'error'/gu)).toHaveLength(2);
    writeFileSync(
      file,
      `${imports}
server.listen({ onUnhandledRequest: 'error' });
setupWorker().start({ ...options, onUnhandledRequest: 'error' });
httpServer.listen({ port: 0 });`
    );
    const accepted = probe(directory);
    expect(accepted.status, accepted.stderr).toBe(0);
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
});
