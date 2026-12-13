import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import structure from '@interfere/landmines/structure';
import style from '@interfere/landmines/style';
import testing from '@interfere/landmines/testing';
import types from '@interfere/landmines/types';
import shadcn from '@shadcn/lint';
import ts from 'typescript';
import landminesPreset from 'ultracite/oxlint/landmines';
import { z } from 'zod';
import doctorConfig from '../doctor.config';
import quality from './cloudflare-quality-plugin';
import { authoredFiles } from './source-files';

const objectSchema = z.record(z.string(), z.unknown());
const groups = ['A11y', 'Complexity', 'Correctness', 'Nursery', 'Performance', 'Security', 'Style', 'Suspicious'];

function object(value: unknown) {
  return objectSchema.parse(value);
}

function readConfig(file: string) {
  const parsed = ts.parseConfigFileTextToJson(file, readFileSync(file, 'utf8'));
  if (parsed.error) {
    throw new Error(`${file}: ${ts.flattenDiagnosticMessageText(parsed.error.messageText, '\n')}`);
  }
  const value: unknown = parsed.config;
  return object(value);
}

function checkCatalog(tool: string, available: string[], configured: Record<string, unknown>) {
  const expected = new Set(available);
  const actual = Object.keys(configured);
  const missing = available.filter((rule) => !Object.hasOwn(configured, rule));
  const obsolete = actual.filter((rule) => !expected.has(rule));
  if (missing.length > 0 || obsolete.length > 0) {
    throw new Error(
      `${tool}: review new/removed rules individually. Missing: ${missing.join(', ')}. Removed: ${obsolete.join(', ')}.`
    );
  }
  for (const [rule, config] of Object.entries(configured)) {
    let severity: unknown = config;
    if (Array.isArray(config)) {
      const values: unknown[] = config;
      [severity] = values;
    } else if (typeof config === 'object' && config !== null) {
      severity = object(config)['level'];
    }
    if (severity !== 'error' && severity !== 'off') {
      throw new Error(`${tool}/${rule}: use an error or an explicitly reviewed off decision, never advisory warnings.`);
    }
  }
}

const qualityConfigPattern =
  /(?:^|\/)(?:biome\.jsonc?|\.(?:eslint|prettier|oxlint|biome)ignore|\.oxlintrc(?:\.jsonc?)?|(?:oxlint\.config|doctor\.config|\.oxfmtrc|oxfmt\.config)\.(?:jsonc?|[cm]?[jt]s))$/u;
const canonicalConfigs = new Set(['biome.jsonc', '.oxlintrc.jsonc', 'doctor.config.ts', '.oxfmtrc.json']);
const shadowConfigs = authoredFiles().filter((file) => qualityConfigPattern.test(file) && !canonicalConfigs.has(file));
if (shadowConfigs.length > 0) {
  throw new Error(`Nested/alternate quality configs are forbidden: ${shadowConfigs.join(', ')}`);
}
const biome = readConfig('biome.jsonc');
if (object(biome['linter'])['enabled'] !== true || object(biome['formatter'])['enabled'] !== true) {
  throw new Error('Biome linting and formatting must both remain enabled.');
}
for (const config of [biome, ...z.array(objectSchema).parse(biome['overrides'])]) {
  const linter = object(config['linter'] ?? {});
  if (linter['enabled'] === false || Object.hasOwn(linter, 'includes')) {
    throw new Error('Biome lint coverage must match file discovery; do not disable or filter the linter.');
  }
}
const definitions = object(readConfig('node_modules/@biomejs/biome/configuration_schema.json')['$defs']);
const biomeRules = object(object(biome['linter'])['rules']);
for (const group of groups) {
  const names = Object.keys(object(object(definitions[group])['properties'])).filter(
    (name) => name !== 'preset' && name !== 'recommended'
  );
  checkCatalog(`Biome ${group}`, names, object(biomeRules[group.toLowerCase()]));
}

const availableOxlint = z
  .array(z.object({ scope: z.string(), value: z.string() }))
  .parse(JSON.parse(execFileSync('oxlint', ['--rules', '--format', 'json'], { encoding: 'utf8' })));
const oxlint = readConfig('.oxlintrc.jsonc');
const oxlintRules = object(oxlint['rules']);
const plugins = new Set(z.array(z.string()).parse(oxlint['plugins']));
for (const plugin of ['import', 'jsx-a11y', 'react', 'typescript', 'vitest']) {
  if (!plugins.has(plugin)) {
    throw new Error(`The Lintmax profile requires the Oxlint ${plugin} plugin.`);
  }
}
const landminesRules = Object.fromEntries(
  Object.entries(oxlintRules).filter(([rule]) => rule.startsWith('landmines-'))
);
checkCatalog(
  'Oxlint',
  availableOxlint.map(({ scope, value }) => (scope === 'eslint' ? value : `${scope.replaceAll('_', '-')}/${value}`)),
  Object.fromEntries(
    Object.entries(oxlintRules).filter(([rule]) => !(rule.startsWith('landmines-') || rule.startsWith('quality/')))
  )
);
checkCatalog(
  'Oxlint quality plugin',
  Object.keys(quality.rules).map((rule) => `quality/${rule}`),
  Object.fromEntries(Object.entries(oxlintRules).filter(([rule]) => rule.startsWith('quality/')))
);
checkCatalog(
  'Landmines',
  [structure, style, testing, types].flatMap(({ meta, rules }) =>
    Object.keys(rules).map((rule) => `${meta?.name}/${rule}`)
  ),
  landminesRules
);
if (
  !(
    isDeepStrictEqual(
      z
        .array(objectSchema)
        .parse(oxlint['jsPlugins'])
        .filter((plugin) => String(plugin['name']).startsWith('landmines-')),
      landminesPreset.jsPlugins
    ) && isDeepStrictEqual(landminesRules, landminesPreset.rules)
  ) ||
  Object.values(landminesRules).some((config) => (Array.isArray(config) ? config[0] : config) !== 'error')
) {
  throw new Error('Oxlint must load the entire installed Ultracite Landmines preset at error severity.');
}
const overrides = z.array(objectSchema).parse(oxlint['overrides']);
for (const override of overrides) {
  if (
    Object.keys(object(override['rules'] ?? {})).some((rule) => rule.startsWith('landmines-')) ||
    Object.hasOwn(override, 'jsPlugins')
  ) {
    throw new Error('Landmines plugin and rule decisions cannot be overridden.');
  }
}

checkCatalog(
  'shadcn',
  Object.keys(shadcn.rules).map((rule) => `shadcn/${rule}`),
  Object.fromEntries(
    Object.entries(object(readConfig('shadcn-lint.jsonc')['rules'])).filter(([rule]) => rule.startsWith('shadcn/'))
  )
);

const availableDoctor = z
  .array(z.object({ key: z.string() }))
  .parse(JSON.parse(execFileSync('react-doctor', ['rules', 'list', '--json'], { encoding: 'utf8' })));
checkCatalog(
  'React Doctor',
  availableDoctor.map(({ key }) => key),
  object(doctorConfig.rules)
);
console.info(
  'Every installed Biome, Oxlint, Landmines, shadcn and React Doctor rule has an explicit error/off decision.'
);
