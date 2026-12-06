import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';
import { z } from 'zod';

declare const { expect, test }: typeof import('bun:test');

const object = z.record(z.string(), z.unknown());

function copyBiomeConfiguration(directory: string): void {
  writeFileSync(join(directory, 'biome.jsonc'), readFileSync('biome.jsonc', 'utf8'));
  writeFileSync(join(directory, 'theme.css'), readFileSync('theme.css', 'utf8'));
  symlinkSync(resolve('node_modules'), join(directory, 'node_modules'), 'dir');
}

function lintBiomeProbe(source: string, rule: string, extraArgs: string[] = []) {
  const directory = mkdtempSync(join(tmpdir(), 'protoform-biome-policy-'));
  const fixture = join(directory, 'probe.ts');
  try {
    copyBiomeConfiguration(directory);
    writeFileSync(fixture, source);
    const result = spawnSync(
      resolve('node_modules/.bin/biome'),
      [
        'lint',
        fixture,
        '--config-path',
        directory,
        '--vcs-enabled=false',
        '--colors=off',
        `--only=${rule}`,
        ...extraArgs,
      ],
      { encoding: 'utf8', timeout: 10_000 }
    );
    return { result, source: readFileSync(fixture, 'utf8') };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test('refuses to format a file with syntax errors', () => {
  const directory = mkdtempSync(join(tmpdir(), 'protoform-biome-format-errors-'));
  const fixture = join(directory, 'probe.ts');
  const source = 'export const  label= "draft"\nexport const incomplete = ;\n';
  try {
    copyBiomeConfiguration(directory);
    writeFileSync(fixture, source);
    const result = spawnSync(
      resolve('node_modules/.bin/biome'),
      ['format', '--write', fixture, '--config-path', directory, '--vcs-enabled=false', '--colors=off'],
      { encoding: 'utf8', timeout: 10_000 }
    );
    expect(result.error).toBeUndefined();
    expect(result.stderr).toContain('parse');
    expect(result.status).toBe(1);
    expect(readFileSync(fixture, 'utf8')).toBe(source);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}, 25_000);

test.each(['.js', '.mjs', '.cjs'])(
  'rejects JSX in %s but accepts it in .jsx',
  (extension) => {
    const directory = mkdtempSync(join(tmpdir(), 'protoform-biome-jsx-extension-'));
    const source = 'const Example = () => <div />;\n';
    const format = (suffix: string) => {
      const fixture = join(directory, `probe${suffix}`);
      writeFileSync(fixture, source);
      return spawnSync(
        resolve('node_modules/.bin/biome'),
        ['format', fixture, '--config-path', directory, '--vcs-enabled=false', '--colors=off'],
        { encoding: 'utf8', timeout: 10_000 }
      );
    };
    try {
      copyBiomeConfiguration(directory);
      const invalid = format(extension);
      expect(invalid.error).toBeUndefined();
      expect(invalid.stderr).toContain('parse');
      expect(invalid.status).toBe(1);
      const valid = format('.jsx');
      expect(valid.error).toBeUndefined();
      expect(valid.status, valid.stdout + valid.stderr).toBe(0);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  },
  25_000
);

test('keeps malformed source untouched in lint:fix without letting it pass the final check', () => {
  const directory = mkdtempSync(join(tmpdir(), 'protoform-lint-fix-errors-'));
  const fixture = join(directory, 'probe.ts');
  const source = "import type { Z } from './z';\nimport type { A } from './a';\nexport const broken: A | Z = ;\n";
  try {
    copyBiomeConfiguration(directory);
    const { scripts } = z
      .object({ scripts: z.object({ 'lint:fix': z.string() }) })
      .parse(JSON.parse(readFileSync('package.json', 'utf8')));
    writeFileSync(
      join(directory, 'package.json'),
      JSON.stringify({
        engines: { node: '>=26' },
        scripts: {
          ...scripts,
          lint: 'biome check . --vcs-enabled=false --colors=off --error-on-warnings',
          'lint:no-suppressions': 'true',
        },
      })
    );
    const oxlintConfigLeavingProbeToBiome = { ignorePatterns: ['probe.ts'] };
    writeFileSync(join(directory, '.oxlintrc.jsonc'), JSON.stringify(oxlintConfigLeavingProbeToBiome));
    writeFileSync(join(directory, '.gitignore'), '/node_modules/\n');
    writeFileSync(join(directory, '.oxfmtrc.json'), readFileSync('.oxfmtrc.json', 'utf8'));
    writeFileSync(join(directory, 'fixture.yml'), 'name: Example\n');
    writeFileSync(join(directory, 'healthy.ts'), 'export const healthy=true;\n');
    writeFileSync(fixture, source);
    const init = spawnSync('git', ['init', '--quiet'], { cwd: directory, encoding: 'utf8' });
    expect(init.status, init.stderr).toBe(0);
    const result = spawnSync(process.execPath, ['run', 'lint:fix'], {
      cwd: directory,
      encoding: 'utf8',
      timeout: 15_000,
    });
    expect(result.error).toBeUndefined();
    expect(result.stderr).toMatch(/probe\.ts:\d+:\d+ parse/u);
    expect(result.status).toBe(1);
    expect(readFileSync(fixture, 'utf8')).toBe(source);
    expect(readFileSync(join(directory, 'healthy.ts'), 'utf8')).toBe('export const healthy = true;\n');
    expect(result.stderr).toContain('$ biome check . --vcs-enabled=false --colors=off --error-on-warnings');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}, 25_000);

test('reports adjacent branches without letting the unsafe useElseIf fixer duplicate them', () => {
  const source =
    "export function pick(value: string) { if (value === 'a') { console.log('A'); } if (value === 'b') { console.log('B'); } if (value === 'c') { console.log('C'); } }\n";
  const { result, source: output } = lintBiomeProbe(source, 'nursery/useElseIf', ['--write', '--unsafe']);
  expect(result.error).toBeUndefined();
  expect(result.stdout + result.stderr).toContain('lint/nursery/useElseIf');
  expect(result.status).toBe(1);
  expect(output).toBe(source);
});

test('preserves the explicit indentation of YAML block-scalar content', () => {
  const result = spawnSync(resolve('node_modules/.bin/oxfmt'), ['--stdin-filepath=workflow-probe.yml'], {
    input: 'config:\n    payload: |2\n      literal\n      second\n',
    encoding: 'utf8',
    timeout: 10_000,
  });
  expect(result.error).toBeUndefined();
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toBe('config:\n  payload: |2\n    literal\n    second\n');
});

test('limits callbacks to five levels even when the preset allows more', () => {
  const lint = (depth: number) =>
    lintBiomeProbe(
      `declare function run(callback: () => void): void; ${'run(() => '.repeat(depth)}{}${')'.repeat(depth)};\n`,
      'complexity/noExcessiveNestedCallbacks'
    ).result;
  const rejected = lint(6);
  expect(rejected.error).toBeUndefined();
  expect(rejected.stdout + rejected.stderr).toContain('lint/complexity/noExcessiveNestedCallbacks');
  expect(rejected.status).toBe(1);
  expect(lint(5).status).toBe(0);
});

test('enforces explicit-any safety in inherited test-file scopes', () => {
  const directory = mkdtempSync(join(tmpdir(), 'protoform-release-test-types-'));
  const fixture = join(directory, '.tmp/release-test-types-probe/probe.test.ts');
  const args = [
    'lint',
    fixture,
    '--config-path',
    directory,
    '--vcs-enabled=false',
    '--colors=off',
    '--max-diagnostics=none',
  ];
  try {
    mkdirSync(dirname(fixture), { recursive: true });
    copyBiomeConfiguration(directory);
    writeFileSync(fixture, 'export function unsafe(value: any) { return typeof value; }\n');
    const invalid = spawnSync(resolve('node_modules/.bin/biome'), args, { encoding: 'utf8', timeout: 10_000 });
    expect(invalid.error).toBeUndefined();
    expect(invalid.stdout + invalid.stderr).toContain('lint/suspicious/noExplicitAny');
    writeFileSync(fixture, 'export function safe(value: unknown) { return typeof value; }\n');
    const valid = spawnSync(resolve('node_modules/.bin/biome'), args, { encoding: 'utf8', timeout: 10_000 });
    expect(valid.error).toBeUndefined();
    expect(valid.status, valid.stdout + valid.stderr).toBe(0);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}, 25_000);

test('keeps enabled and disabled nursery rules distinct beyond 256 entries', () => {
  const directory = mkdtempSync(join(tmpdir(), 'protoform-biome-rule-selection-'));
  const fixture = join(directory, '.tmp/biome-rule-selection-probe/probe.ts');
  const args = [
    'lint',
    fixture,
    '--config-path',
    directory,
    '--vcs-enabled=false',
    '--colors=off',
    '--max-diagnostics=none',
  ];
  try {
    mkdirSync(dirname(fixture), { recursive: true });
    copyBiomeConfiguration(directory);
    writeFileSync(
      fixture,
      `export function absent(): null { return null; }
export const precision = (42).toFixed(101);
export function drain(items: string[]) {
  while (true) {
    if (items.length === 0) { break; }
    items.pop();
  }
}
`
    );
    const invalid = spawnSync(resolve('node_modules/.bin/biome'), args, { encoding: 'utf8', timeout: 10_000 });
    expect(invalid.error).toBeUndefined();
    expect(invalid.status).toBe(1);
    expect(invalid.stdout + invalid.stderr).toContain('lint/nursery/noNumberArgumentOutOfRange');
    expect(invalid.stdout + invalid.stderr).toContain('lint/nursery/useWhileLoopCondition');
    expect(invalid.stdout + invalid.stderr).not.toContain('lint/nursery/noNull');
    writeFileSync(
      fixture,
      `export function absent(): null { return null; }
export const precision = (42).toFixed(2);
export function drain(items: string[]) {
  while (items.length > 0) { items.pop(); }
}
`
    );
    const valid = spawnSync(resolve('node_modules/.bin/biome'), args, { encoding: 'utf8', timeout: 10_000 });
    expect(valid.error).toBeUndefined();
    expect(valid.status, valid.stdout + valid.stderr).toBe(0);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}, 25_000);

function readConfig(file: string): Record<string, unknown> {
  const value: unknown = ts.parseConfigFileTextToJson(file, readFileSync(file, 'utf8')).config;
  return object.parse(value);
}

test('release rules reject broken async control flow without rejecting terminal side effects', () => {
  mkdirSync('.tmp', { recursive: true });
  const directory = mkdtempSync(resolve('.tmp/release-async-'));
  const fixture = join(directory, 'probe.ts');
  const configPath = join(directory, 'oxlint.json');
  const config = readConfig('.oxlintrc.jsonc');
  const configuredRules = object.parse(config['rules']);
  const targets = ['typescript/return-await', 'promise/always-return', 'typescript/no-unsafe-type-assertion'];
  writeFileSync(
    configPath,
    JSON.stringify({
      plugins: ['typescript', 'promise'],
      categories: { correctness: 'off' },
      options: { typeAware: true },
      rules: Object.fromEntries(targets.map((rule) => [rule, configuredRules[rule]])),
    })
  );
  const args = ['--config', configPath, '--no-ignore', '--format', 'json', fixture];
  try {
    writeFileSync(
      fixture,
      `export async function unsafeReturn() {
  try { return Promise.reject(new Error('failed')); }
  catch (error) { throw new Error('reported', { cause: error }); }
}
export function brokenChain() {
  return Promise.resolve(1).then(() => { Promise.resolve(2); }).then(value => value);
}
export function unsafeCast(value: unknown) { return value as string; }
`
    );
    const invalid = spawnSync(resolve('node_modules/.bin/oxlint'), args, { encoding: 'utf8', timeout: 30_000 });
    expect(invalid.error).toBeUndefined();
    expect(invalid.status).toBe(1);
    expect(invalid.stdout).toContain('typescript(return-await)');
    expect(invalid.stdout).toContain('promise(always-return)');
    expect(invalid.stdout).toContain('typescript(no-unsafe-type-assertion)');

    writeFileSync(
      fixture,
      `export async function safeReturn() {
  try { return await Promise.resolve(1); }
  catch (error) { throw new Error('reported', { cause: error }); }
}
export async function ordinaryReturn() { return Promise.resolve(1); }
export async function ordinaryAwait() { return await Promise.resolve(1); }
export function terminalEffect(report: (value: number) => void) {
  Promise.resolve(1).then(value => { report(value); }).catch(error => { throw error; });
}
export function returnedEffect(report: (value: number) => void) {
  return Promise.resolve(1).then(value => report(value));
}
export function safeNarrow(value: unknown) {
  if (typeof value !== 'string') { throw new TypeError('Expected text'); }
  return value;
}
`
    );
    const valid = spawnSync(resolve('node_modules/.bin/oxlint'), args, { encoding: 'utf8', timeout: 30_000 });
    expect(valid.error).toBeUndefined();
    expect(valid.status, valid.stdout + valid.stderr).toBe(0);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}, 65_000);

test.each([
  {
    path: 'scripts/biome-strictness-probe.ts',
    group: 'security',
    rule: 'noSecrets',
    invalid: `export const sample = '${['example', '9pXTnHo', 'TxYuHvRr', 'NyL2qE'].join('')}';`,
    valid: "export const sample = 'example-secret-placeholder';",
  },
  {
    path: 'scripts/biome-strictness-probe.ts',
    group: 'nursery',
    rule: 'useAtomicUpdates',
    invalid: 'let total = 0; export async function add(load: () => Promise<number>) { total += await load(); }',
    valid:
      'let total = 0; export async function add(load: () => Promise<number>) { const amount = await load(); total += amount; }',
  },
  {
    path: 'scripts/biome-strictness-probe.ts',
    group: 'nursery',
    rule: 'useConsistentIndexedObjectStyle',
    invalid: 'export interface Values { [key: string]: unknown; }',
    valid: 'export interface Values extends Record<string, unknown> {}',
  },
  {
    path: 'scripts/biome-strictness-probe.ts',
    group: 'nursery',
    rule: 'noMisusedSpread',
    invalid: 'declare function load(): Promise<{ enabled: boolean }>; export const value = { ...load() };',
    valid: 'declare function load(): Promise<{ enabled: boolean }>; export const value = { ...await load() };',
  },
  {
    path: '.github/workflows/biome-strictness-probe.yml',
    group: 'nursery',
    rule: 'noYamlEmptyMapValues',
    invalid: 'on:\n  pull_request:\n',
    valid: 'on:\n  pull_request: null\n',
  },
  {
    path: 'components/docs/biome-strictness-probe.astro',
    group: 'correctness',
    rule: 'noUnusedImports',
    invalid: "---\nimport Widget from './widget';\n---\n<div />",
    valid: "---\nimport Widget from './widget';\n---\n<Widget />",
  },
  {
    path: 'scripts/biome-strictness-probe.test.ts',
    group: 'suspicious',
    rule: 'noMisplacedAssertion',
    invalid: "import { expect } from 'bun:test'; expect(1).toBe(1);",
    valid: "import { expect, test } from 'bun:test'; test('value', () => { expect(1).toBe(1); });",
  },
  {
    path: 'components/biome-strictness-probe.css',
    group: 'suspicious',
    rule: 'useBaseline',
    invalid: '.example { view-transition-name: example; }',
    valid: '.example { color: red; }',
  },
  {
    path: 'scripts/biome-hardening-probe.ts',
    group: 'complexity',
    rule: 'useMaxParams',
    invalid:
      'export function collect(a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) { return [a, b, c, d, e, f, g, h]; }',
    valid:
      'export function collect(a: number, b: number, c: number, d: number, e: number, f: number, g: number) { return [a, b, c, d, e, f, g]; }',
  },
  {
    path: 'scripts/biome-hardening-probe.ts',
    group: 'style',
    rule: 'useGlobalThis',
    invalid: 'export const location = window.location;',
    valid: 'export const location = globalThis.window.location;',
  },
  {
    path: 'components/biome-hardening-probe.tsx',
    group: 'nursery',
    rule: 'useReactNamingConvention',
    invalid: "import { useRef } from 'react'; export function useValue() { const value = useRef(0); return value; }",
    valid:
      "import { useRef } from 'react'; export function useValue() { const valueRef = useRef(0); return valueRef; }",
  },
  {
    path: 'scripts/biome-hardening-probe.ts',
    group: 'nursery',
    rule: 'noUnreadableForOfExpression',
    invalid:
      'export function visit(values: string[] | undefined) { for (const value of values ?? []) { console.log(value); } }',
    valid:
      'export function visit(values: string[] | undefined) { const selected = values ?? []; for (const value of selected) { console.log(value); } }',
  },
  {
    path: 'scripts/biome-patch-probe.ts',
    group: 'nursery',
    rule: 'noInvalidFetchOptions',
    invalid: "export const request = new Request('/api', { method: 'GET', body: 'payload' });",
    valid: "export const request = new Request('/api', { method: 'POST', body: 'payload' });",
  },
  {
    path: 'scripts/biome-patch-probe.ts',
    group: 'nursery',
    rule: 'useGlobalRegexInReplaceAll',
    invalid: "export function normalize(value: string) { return value.replaceAll(/x/, 'y'); }",
    valid: "export function normalize(value: string) { return value.replaceAll(/x/g, 'y'); }",
  },
  {
    path: 'components/biome-patch-probe.tsx',
    group: 'nursery',
    rule: 'noLateCurrentTargetAccess',
    invalid:
      "export function listen(element: HTMLElement) { element.addEventListener('click', async (event) => { await Promise.resolve(); console.log(event.currentTarget); }); }",
    valid:
      "export function listen(element: HTMLElement) { element.addEventListener('click', async (event) => { const target = event.currentTarget; await Promise.resolve(); console.log(target); }); }",
  },
  {
    path: '.github/workflows/biome-patch-probe.yml',
    group: 'nursery',
    rule: 'noYamlEmptySequenceEntries',
    invalid: 'branches:\n  - main\n  -\n',
    valid: 'branches:\n  - main\n  - release\n',
  },
  {
    path: 'components/docs/release-probe.astro',
    group: 'nursery',
    rule: 'useAstroClientOnlyDirectiveValue',
    invalid: '<Widget client:only />',
    valid: '<Widget client:only="react" />',
  },
  {
    path: 'scripts/release-probe.test.ts',
    group: 'suspicious',
    rule: 'noConditionalExpect',
    invalid: "test('conditional', () => { if (enabled) { expect(value).toBe(1); } });",
    valid: "test('unconditional', () => { expect(value).toBe(1); });",
  },
  {
    path: 'scripts/release-probe.test.ts',
    group: 'suspicious',
    rule: 'useExpect',
    invalid: "test('empty', () => { runAction(); });",
    valid: "test('helper assertions run', () => { expect.hasAssertions(); expectThroughHelper(); });",
  },
  {
    path: 'registry/base-nova/protoform/components/release-probe.tsx',
    group: 'correctness',
    rule: 'useUniqueElementIds',
    invalid: 'export function Field() { return <input id="name" />; }',
    valid: 'export function Field() { const id = useId(); return <input id={id} />; }',
  },
  {
    path: 'scripts/biome-patch-probe.ts',
    group: 'nursery',
    rule: 'noDynamicDelete',
    invalid: 'export function remove(record: Record<string, string>, key: string) { delete record[key]; }',
    valid:
      'export function remove(record: Record<string, string>, key: string) { Reflect.deleteProperty(record, key); }',
  },
  {
    path: 'scripts/biome-patch-probe.ts',
    group: 'nursery',
    rule: 'noExcessiveNestedBlocks',
    invalid:
      'export function accepts(a: boolean, b: boolean, c: boolean, d: boolean, e: boolean) { if (a) { if (b) { if (c) { if (d) { if (e) { return true; } } } } } return false; }',
    valid:
      'export function accepts(a: boolean, b: boolean, c: boolean, d: boolean, e: boolean) { return a && b && c && d && e; }',
  },
  {
    path: 'scripts/biome-patch-probe.ts',
    group: 'nursery',
    rule: 'noConsoleSpaces',
    invalid: "console.warn('Loading ', 'catalog');",
    valid: "console.warn('Loading', 'catalog');",
  },
  {
    path: 'scripts/biome-patch-probe.ts',
    group: 'nursery',
    rule: 'noMagicArrayFlatDepth',
    invalid: 'export const records = [[[7]]].flat(2);',
    valid: 'const nestedCollectionDepth = 2; export const records = [[[7]]].flat(nestedCollectionDepth);',
  },
  {
    path: 'scripts/biome-patch-probe.ts',
    group: 'nursery',
    rule: 'noReturnArrayPush',
    invalid: "export function append() { const records: string[] = []; return records.push('row'); }",
    valid: "export function append() { const records: string[] = []; records.push('row'); return records; }",
  },

  {
    path: 'registry/base-nova/protoform/lib/biome-patch-probe.ts',
    group: 'nursery',
    rule: 'noUselessRecursion',
    invalid:
      'export function drain(count: number): number { if (count > 0) { return drain(count - 1); } return count; }',
    valid:
      'export function drain(count: number): number { let remaining = count; while (remaining > 0) { remaining -= 1; } return remaining; }',
  },
  {
    path: '.github/workflows/biome-patch-probe.yml',
    group: 'nursery',
    rule: 'noYamlBooleanKeys',
    invalid: 'true: enabled\n',
    valid: '"true": enabled\non: [push, pull_request]\n',
  },
  {
    path: 'scripts/biome-patch-probe.ts',
    group: 'nursery',
    rule: 'useWhileLoopCondition',
    invalid:
      'export function drain(items: string[]) { while (true) { if (items.length === 0) { break; } items.pop(); } }',
    valid: 'export function drain(items: string[]) { while (items.length > 0) { items.pop(); } }',
  },
])(
  '$rule rejects its unsafe fixture and accepts its legitimate counterpart',
  ({ path, group, rule, invalid, valid }) => {
    const directory = mkdtempSync(join(tmpdir(), 'protoform-release-biome-'));
    const fixture = join(directory, path);
    const config = readConfig('biome.jsonc');
    const groups = object.parse(object.parse(config['linter'])['rules']);
    const rules = object.parse(groups[group]);
    const isolatedRules: Record<string, Record<string, unknown>> = Object.fromEntries(
      Object.entries(groups).map(([name, entries]) => [
        name,
        Object.fromEntries(Object.keys(object.parse(entries)).map((entry) => [entry, 'off'])),
      ])
    );
    isolatedRules[group] = { ...isolatedRules[group], [rule]: rules[rule] };
    const overrides = z
      .array(object)
      .parse(config['overrides'])
      .flatMap((override) => {
        const { linter } = override;
        if (linter === undefined) {
          return [];
        }
        const configured = object.parse(object.parse(linter)['rules']);
        const section = configured[group];
        if (section === undefined) {
          return [];
        }
        const value = object.parse(section)[rule];
        return value === undefined
          ? []
          : [{ includes: override['includes'], linter: { rules: { [group]: { [rule]: value } } } }];
      });
    mkdirSync(dirname(fixture), { recursive: true });
    writeFileSync(
      join(directory, 'biome.json'),
      JSON.stringify({
        root: true,
        vcs: { enabled: false },
        html: { experimentalFullSupportEnabled: true },
        linter: { enabled: true, rules: isolatedRules },
        overrides,
      })
    );
    const args = ['lint', fixture, '--config-path', directory, '--colors=off', '--error-on-warnings'];
    try {
      writeFileSync(fixture, invalid);
      const rejected = spawnSync(resolve('node_modules/.bin/biome'), args, { encoding: 'utf8', timeout: 10_000 });
      expect(rejected.error).toBeUndefined();
      expect(rejected.status).toBe(1);
      expect(rejected.stdout + rejected.stderr).toContain(`lint/${group}/${rule}`);
      writeFileSync(fixture, valid);
      const accepted = spawnSync(resolve('node_modules/.bin/biome'), args, { encoding: 'utf8', timeout: 10_000 });
      expect(accepted.error).toBeUndefined();
      expect(accepted.status, accepted.stdout + accepted.stderr).toBe(0);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  },
  25_000
);

test('bounds assertion exceptions to named bridges and keeps other safety checks active there', () => {
  const directory = mkdtempSync(join(tmpdir(), 'protoform-bridge-policy-'));
  const config = readConfig('.oxlintrc.jsonc');
  const configuredRules = object.parse(config['rules']);
  const bridge = 'registry/base-nova/protoform/lib/protobuf-provider/hook-runtime.ts';
  const leaf = 'registry/base-nova/protoform/components/input/index.tsx';
  const targets = ['typescript/no-unsafe-type-assertion', 'typescript/no-unsafe-assignment'];
  const args = ['--config', 'oxlint.json', '--format', 'json', bridge, leaf];
  try {
    symlinkSync(resolve('node_modules'), join(directory, 'node_modules'), 'dir');
    writeFileSync(join(directory, 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true } }));
    writeFileSync(
      join(directory, 'oxlint.json'),
      JSON.stringify({
        plugins: ['typescript'],
        categories: { correctness: 'off' },
        options: { typeAware: true },
        rules: Object.fromEntries(targets.map((rule) => [rule, configuredRules[rule]])),
        overrides: config['overrides'],
      })
    );
    for (const path of [bridge, leaf]) {
      mkdirSync(dirname(join(directory, path)), { recursive: true });
      writeFileSync(join(directory, path), 'export function cast(value: unknown) { return value as string; }');
    }
    const result = spawnSync(resolve('node_modules/.bin/oxlint'), args, {
      cwd: directory,
      encoding: 'utf8',
      timeout: 30_000,
    });
    expect(result.error).toBeUndefined();
    expect(result.stdout, result.stdout + result.stderr).toContain('diagnostics');
    const { diagnostics } = z
      .object({ diagnostics: z.array(z.object({ filename: z.string(), code: z.string() })) })
      .parse(JSON.parse(result.stdout));
    expect(result.status).toBe(1);
    expect(diagnostics).toStrictEqual([{ filename: leaf, code: 'typescript(no-unsafe-type-assertion)' }]);
    writeFileSync(join(directory, bridge), 'export const unsafe: string = JSON.parse("{}");');
    const unsafeBridge = spawnSync(resolve('node_modules/.bin/oxlint'), args, {
      cwd: directory,
      encoding: 'utf8',
      timeout: 30_000,
    });
    expect(unsafeBridge.error).toBeUndefined();
    expect(unsafeBridge.stdout).toContain('typescript(no-unsafe-assignment)');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}, 65_000);

test('keeps one IIFE diagnostic owner and stable accepted factory fixes', () => {
  const directory = mkdtempSync(join(tmpdir(), 'protoform-arrow-compatibility-'));
  const fixture = join(directory, 'probe.ts');
  const oxlintConfig = join(directory, 'oxlint.json');
  const oxlintRules = object.parse(readConfig('.oxlintrc.jsonc')['rules']);
  const biomeConfig = readConfig('biome.jsonc');
  const groups = object.parse(object.parse(biomeConfig['linter'])['rules']);
  const rules: Record<string, Record<string, unknown>> = Object.fromEntries(
    Object.entries(groups).map(([group, entries]) => [
      group,
      Object.fromEntries(Object.keys(object.parse(entries)).map((rule) => [rule, 'off'])),
    ])
  );
  rules['nursery'] = { ...rules['nursery'], noUnreadableIife: object.parse(groups['nursery'])['noUnreadableIife'] };
  try {
    writeFileSync(
      oxlintConfig,
      JSON.stringify({
        plugins: ['eslint', 'unicorn'],
        categories: { correctness: 'off' },
        rules: {
          'arrow-body-style': oxlintRules['arrow-body-style'],
          'unicorn/no-unreadable-iife': oxlintRules['unicorn/no-unreadable-iife'],
        },
      })
    );
    writeFileSync(
      join(directory, 'biome.json'),
      JSON.stringify({ root: true, vcs: { enabled: false }, linter: { rules } })
    );
    writeFileSync(fixture, 'export const snapshot = (() => ({ ready: true }))();\n');
    const oxlintArgs = ['--config', oxlintConfig, '--no-ignore', '--fix', fixture];
    const biomeArgs = ['check', fixture, '--config-path', directory, '--write', '--colors=off'];
    const rejectedIife = spawnSync(
      resolve('node_modules/.bin/oxlint'),
      oxlintArgs.filter((arg) => arg !== '--fix'),
      { encoding: 'utf8', timeout: 10_000 }
    );
    expect(rejectedIife.error).toBeUndefined();
    expect(rejectedIife.status).toBe(1);
    expect(rejectedIife.stdout + rejectedIife.stderr).toContain('unicorn(no-unreadable-iife)');
    const biomeOwnedElsewhere = spawnSync(resolve('node_modules/.bin/biome'), biomeArgs, {
      encoding: 'utf8',
      timeout: 10_000,
    });
    expect(biomeOwnedElsewhere.error).toBeUndefined();
    expect(biomeOwnedElsewhere.status, biomeOwnedElsewhere.stdout + biomeOwnedElsewhere.stderr).toBe(0);
    writeFileSync(
      fixture,
      'function createSnapshot() { return { ready: true }; } export const snapshot = createSnapshot();\n'
    );
    const firstOxlint = spawnSync(resolve('node_modules/.bin/oxlint'), oxlintArgs, {
      encoding: 'utf8',
      timeout: 10_000,
    });
    expect(firstOxlint.error).toBeUndefined();
    expect(firstOxlint.status, firstOxlint.stdout + firstOxlint.stderr).toBe(0);
    const firstBiome = spawnSync(resolve('node_modules/.bin/biome'), biomeArgs, { encoding: 'utf8', timeout: 10_000 });
    expect(firstBiome.error).toBeUndefined();
    expect(firstBiome.status, firstBiome.stdout + firstBiome.stderr).toBe(0);
    const formatted = readFileSync(fixture, 'utf8');
    const secondOxlint = spawnSync(resolve('node_modules/.bin/oxlint'), oxlintArgs, {
      encoding: 'utf8',
      timeout: 10_000,
    });
    const secondBiome = spawnSync(resolve('node_modules/.bin/biome'), biomeArgs, { encoding: 'utf8', timeout: 10_000 });
    expect(secondOxlint.error).toBeUndefined();
    expect(secondBiome.error).toBeUndefined();
    expect(secondOxlint.status, secondOxlint.stdout + secondOxlint.stderr).toBe(0);
    expect(secondBiome.status, secondBiome.stdout + secondBiome.stderr).toBe(0);
    expect(readFileSync(fixture, 'utf8')).toBe(formatted);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}, 65_000);
