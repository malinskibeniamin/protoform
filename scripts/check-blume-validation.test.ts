import { spawnSync } from 'node:child_process';
import { assertBlumeValidation } from './check-blume-validation';

declare const { expect, test }: typeof import('bun:test');

const localOpenApi = {
  code: 'BLUME_OPENAPI_LOCAL_SERVER',
  severity: 'warning',
  message:
    'In OpenAPI spec "./openapi.yaml": The spec\'s server http://127.0.0.1:55012 is a local address, so readers cannot reach it.',
};

function report(...diagnostics: (typeof localOpenApi)[]): string {
  return JSON.stringify({
    diagnostics,
    summary: {
      error: diagnostics.filter(({ severity }) => severity === 'error').length,
      warning: diagnostics.filter(({ severity }) => severity === 'warning').length,
    },
  });
}

test('accepts clean Blume output and the single intentional local server warning', () => {
  expect(() => assertBlumeValidation(report())).not.toThrow();
  expect(() => assertBlumeValidation(report(localOpenApi))).not.toThrow();
});

test.each([
  ['duplicate local warning', report(localOpenApi, localOpenApi)],
  ['different loopback server', report({ ...localOpenApi, message: localOpenApi.message.replace('55012', '55110') })],
  [
    'same server from another spec',
    report({ ...localOpenApi, message: localOpenApi.message.replace('./openapi.yaml', './other.yaml') }),
  ],
  [
    'new warning',
    report(localOpenApi, { code: 'BLUME_NAV_ENTRY', message: 'Navigation entry missing', severity: 'warning' }),
  ],
  ['error', report({ ...localOpenApi, severity: 'error' })],
  ['unreported warning', '{"diagnostics":[],"summary":{"error":0,"warning":1}}'],
  ['invalid report', '{"diagnostics":[]}'],
])('rejects Blume output with %s', (_name, output) => {
  expect(() => assertBlumeValidation(output)).toThrow();
});

test('keeps the original validation command available for strict CLI checks', () => {
  const result = spawnSync(process.execPath, ['run', 'docs:blume:validate', '--strict', '--json'], {
    encoding: 'utf8',
    timeout: 15_000,
  });
  expect(result.error).toBeUndefined();
  expect(result.stdout).toContain('BLUME_OPENAPI_LOCAL_SERVER');
  expect(result.status).toBe(1);
}, 20_000);

test('rejects arguments to the fixed-policy validation gate instead of silently dropping them', () => {
  const result = spawnSync(process.execPath, ['run', 'docs:blume:validate:gate', '--external'], {
    encoding: 'utf8',
    timeout: 15_000,
  });
  expect(result.error).toBeUndefined();
  expect(result.stderr).toContain('Use docs:blume:validate for CLI flags.');
  expect(result.status).toBe(1);
});
