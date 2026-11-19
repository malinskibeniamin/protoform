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
  const imports = "import { rstest as runner } from '@rstest/core';\nimport { mock as recorder } from 'bun:test';";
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
`
    );
    const rejected = probe(directory);
    expect(rejected.status, rejected.stderr).toBe(1);
    expect(rejected.stderr).toContain('e2e.test-utils.ts');
    expect(rejected.stderr.match(/spies must only observe/gu)).toHaveLength(7);
    expect(rejected.stderr).toContain('do not set retry or testTimeout inside tests');
    expect(rejected.stderr).toContain('instead of polling recorded calls');

    writeFileSync(
      file,
      `${imports}
runner.fn();
runner.fn(undefined);
runner.mock('./dependency', { spy: true });
runner.mockObject(console, { spy: true });
runner.spyOn(console, 'info');
recorder();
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
