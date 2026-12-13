import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { expect, test } from '@rstest/core';

test('fails the coverage gate for Biome errors and for files excluded from Oxlint', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'protoform-lint-coverage-'));
  const config = join(cwd, '.oxlintrc.jsonc');
  const source = join(cwd, 'subject.ts');
  const check = () =>
    spawnSync('bun', [resolve('scripts/check-lint-coverage.ts')], {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, PATH: [resolve('node_modules/.bin'), process.env['PATH']].join(delimiter) },
    });
  try {
    execFileSync('git', ['init', '--quiet'], { cwd });
    writeFileSync(config, '{}\n');
    writeFileSync(source, 'export const value=42;\n');
    const unformatted = check();
    expect(unformatted.status, unformatted.stderr).toBe(1);
    expect(unformatted.stderr).toContain('subject.ts');

    writeFileSync(source, 'export const value = 42;\n');
    const valid = check();
    expect(valid.status, valid.stderr).toBe(0);

    writeFileSync(config, '{ "ignorePatterns": ["subject.ts"] }\n');
    const missing = check();
    expect(missing.status, missing.stderr).toBe(1);
    expect(missing.stderr).toContain('Oxlint: subject.ts');
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
