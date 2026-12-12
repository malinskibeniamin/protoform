import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from '@rstest/core';

function lintWithBiome(filename: string, source: string) {
  mkdirSync('.tmp', { recursive: true });
  const directory = mkdtempSync(resolve('.tmp/biome-rule-probe-'));
  try {
    copyFileSync('biome.jsonc', resolve(directory, 'biome.jsonc'));
    copyFileSync('theme.css', resolve(directory, 'theme.css'));
    writeFileSync(resolve(directory, filename), source);
    const result = spawnSync(
      resolve('node_modules/.bin/biome'),
      ['lint', filename, '--colors=off', '--vcs-enabled=false', '--max-diagnostics=none'],
      { cwd: directory, encoding: 'utf8', timeout: 10_000 }
    );
    expect(result.error).toBeUndefined();
    return { diagnostics: result.stdout + result.stderr, status: result.status };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

describe('strict React tooling', () => {
  test('rejects unsafe and redundant patterns with the configured Biome 2.6 rules', () => {
    const invalid = lintWithBiome(
      'probe.test.ts',
      `
export function isPositive(value: number) {
  if (value > 0) {
    return true;
  }
  return false;
}
export function copyDate(value: Date) {
  return new Date(value.getTime());
}
export function invert(value: number) {
  return value * -1;
}
export function callDirectly() {
  return isPositive.call(null, 1);
}
export function order(values: number[]) {
  return values.toSorted((left, right) => left > right);
}
const {} = {};
`
    );

    expect(invalid.status, invalid.diagnostics).toBe(1);
    for (const rule of [
      'useSimplifiedBooleanReturn',
      'noUselessDateGetTime',
      'useUnaryMinus',
      'noUselessCall',
      'noBooleanSortComparator',
    ]) {
      expect(invalid.diagnostics).toContain(`lint/nursery/${rule}`);
    }
    expect(invalid.diagnostics).toContain('lint/correctness/noEmptyPattern');

    const valid = lintWithBiome(
      'probe.test.ts',
      'export function order(values: number[]) { return values.toSorted((left, right) => left - right); }\n'
    );
    expect(valid.status, valid.diagnostics).toBe(0);
  });

  test('enforces Ultracite label associations for shadcn controls', () => {
    const imports = `
import { Input } from '@/registry/base-nova/protoform/components/input';
import { Label } from '@/registry/base-nova/protoform/components/label';
`;
    const invalid = lintWithBiome(
      'probe.tsx',
      `${imports}
export function Field() {
  return <><Label>Name</Label><Input aria-label="Name" /></>;
}
`
    );
    expect(invalid.status, invalid.diagnostics).toBe(1);
    expect(invalid.diagnostics).toContain('lint/a11y/noLabelWithoutControl');

    const valid = lintWithBiome(
      'probe.tsx',
      `${imports}
export function Field() {
  return <Label>Name<Input aria-label="Name" /></Label>;
}
`
    );
    expect(valid.status, valid.diagnostics).toBe(0);
    expect(valid.diagnostics).not.toContain('lint/a11y/noLabelWithoutControl');
  });

  test('rejects empty links and hidden children with the Lintmax Oxlint profile', () => {
    mkdirSync('.tmp', { recursive: true });
    const directory = mkdtempSync(resolve('.tmp/lintmax-probe-'));
    const fixture = resolve(directory, 'links.tsx');
    try {
      writeFileSync(fixture, 'export function Links() { return <><a href="/docs" /><input>Hidden</input></>; }\n');
      const result = spawnSync(resolve('node_modules/.bin/oxlint'), ['--config', '.oxlintrc.jsonc', fixture], {
        encoding: 'utf8',
        env: { ...process.env, OXLINT_TSGOLINT_PATH: resolve('node_modules/.bin/tsrs-lint') },
      });
      const diagnostics = result.stdout + result.stderr;
      expect(result.status, diagnostics).toBe(1);
      expect(diagnostics).toContain('jsx-a11y(anchor-has-content)');
      expect(diagnostics).toContain('react(void-dom-elements-no-children)');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  test('formats Astro templates with Oxfmt and remains idempotent', () => {
    const formatter = resolve('node_modules/.bin/oxfmt');
    const args = ['--stdin-filepath', 'probe.astro'];
    const result = spawnSync(formatter, args, {
      input: '<main><h1>Protoform</h1></main>',
      encoding: 'utf8',
      timeout: 10_000,
    });

    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('<main>\n  <h1>Protoform</h1>\n</main>\n');

    const repeated = spawnSync(formatter, args, { input: result.stdout, encoding: 'utf8', timeout: 10_000 });
    expect(repeated.error).toBeUndefined();
    expect(repeated.status).toBe(0);
    expect(repeated.stdout).toBe(result.stdout);
  });

  test.each(['node', 'dom', 'conformance'])('executes fail-fast React Compiler in the %s test project', (suite) => {
    mkdirSync('.tmp', { recursive: true });
    const directory = mkdtempSync(resolve('.tmp/react-compiler-probe-'));
    const fixture = resolve(directory, 'probe.test.tsx');
    const config = resolve(directory, 'rstest.config.ts');
    const baseConfig = resolve(`rstest.${suite}.config.ts`);
    const run = () =>
      spawnSync(process.execPath, ['scripts/run-tests.ts', suite, '--config', config, '--reporters', 'dot'], {
        encoding: 'utf8',
        timeout: 20_000,
      });
    try {
      writeFileSync(
        config,
        `import base from ${JSON.stringify(baseConfig)};
const project = base.projects === undefined
  ? base
  : base.projects.find((candidate) => candidate.name === ${JSON.stringify(suite)});
if (project === undefined) throw new Error('Compiler probe could not find its test project');
export default { ...project, include: [${JSON.stringify(fixture)}], performance: { buildCache: false } };
`
      );
      writeFileSync(
        fixture,
        `import { expect, test } from '@rstest/core';
export function Probe({ label }: { label: string }) { return <p>{label}</p>; }
test('valid component', () => { expect(typeof Probe).toBe('function'); });
`
      );
      const valid = run();
      expect(valid.error).toBeUndefined();
      expect(valid.stdout + valid.stderr).toContain('1 passed');
      expect(valid.status).toBe(0);

      writeFileSync(
        fixture,
        `import { expect, test } from '@rstest/core';
let renders = 0;
export function Probe() { renders += 1; return <p>{renders}</p>; }
test('invalid component', () => { expect(typeof Probe).toBe('function'); });
`
      );
      const invalid = run();
      expect(invalid.error).toBeUndefined();
      expect(invalid.status).toBe(1);
      expect(invalid.stdout + invalid.stderr).toContain('[ReactCompiler] Cannot reassign variables declared outside');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  test('rejects a React Doctor scan that skips maintainability without reporting a lint error', () => {
    mkdirSync('.tmp', { recursive: true });
    const cwd = mkdtempSync(resolve('.tmp/doctor-probe-'));
    try {
      mkdirSync(resolve(cwd, 'scripts'));
      for (const file of ['package.json', 'tsconfig.json', 'doctor.config.ts', 'scripts/check-react-doctor.ts']) {
        copyFileSync(file, resolve(cwd, file));
      }
      writeFileSync(resolve(cwd, 'index.tsx'), 'export function Greeting() { return <span>Hello</span>; }\n');
      execFileSync('git', ['init', '--quiet'], { cwd });
      execFileSync('git', ['add', '.'], { cwd });
      const result = spawnSync('bun', ['run', 'doctor:strict'], {
        cwd,
        encoding: 'utf8',
        env: { ...process.env, REACT_DOCTOR_DEAD_CODE_PHASE_TIMEOUT_MS: '1' },
      });
      expect(result.status, result.stdout + result.stderr).toBe(1);
      expect(result.stderr).toContain('dead-code');
      expect(result.stderr).toContain('Maintainability analysis');
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  test('rejects null assignments in authored tests through the primary strict compiler program', () => {
    mkdirSync('.tmp', { recursive: true });
    const directory = mkdtempSync(resolve('.tmp/typecheck-probe-'));
    const fixture = resolve(directory, 'scripts/probe.test.ts');
    const run = () =>
      spawnSync('bun', ['run', 'typecheck:source', '--incremental', 'false', '--pretty', 'false'], {
        cwd: directory,
        encoding: 'utf8',
        timeout: 20_000,
      });
    try {
      copyFileSync('package.json', resolve(directory, 'package.json'));
      copyFileSync('tsconfig.json', resolve(directory, 'tsconfig.json'));
      mkdirSync(resolve(directory, 'scripts'));
      writeFileSync(fixture, 'export const value: string = null;\n');
      const primary = run();
      expect(primary.error).toBeUndefined();
      expect(primary.status).toBe(2);
      expect(primary.stdout + primary.stderr).toMatch(/probe\.test\.ts.*error TS2322/u);

      writeFileSync(fixture, "export const value: string = 'valid';\n");
      const valid = run();
      expect(valid.error).toBeUndefined();
      expect(valid.status, valid.stdout + valid.stderr).toBe(0);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
