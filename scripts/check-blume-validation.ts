import { spawnSync } from 'node:child_process';
import { z } from 'zod';

const validationReport = z.object({
  diagnostics: z.array(
    z.object({ code: z.string(), severity: z.enum(['error', 'info', 'warning']), message: z.string() })
  ),
  summary: z.object({ error: z.int().nonnegative(), warning: z.int().nonnegative() }),
});

const localExampleWarning =
  'In OpenAPI spec "./openapi.yaml": The spec\'s server http://127.0.0.1:55012 is a local address,';

export function assertBlumeValidation(output: string): void {
  const { diagnostics, summary } = validationReport.parse(JSON.parse(output));
  const warnings = diagnostics.filter((diagnostic) => diagnostic.severity === 'warning');
  if (
    summary.error > 0 ||
    diagnostics.some((diagnostic) => diagnostic.severity === 'error') ||
    warnings.length !== summary.warning ||
    warnings.length > 1 ||
    warnings.some(
      (warning) => warning.code !== 'BLUME_OPENAPI_LOCAL_SERVER' || !warning.message.startsWith(localExampleWarning)
    )
  ) {
    throw new Error(
      'Blume validation found unexpected diagnostics. Only the checked-in local OpenAPI server is allowed.'
    );
  }
}

if (import.meta.main) {
  if (process.argv.length > 2) {
    throw new Error('The validation gate takes no arguments. Use docs:blume:validate for CLI flags.');
  }
  const result = spawnSync('blume', ['validate', '--json'], { encoding: 'utf8' });
  if (result.error) {
    throw result.error;
  }
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  if (result.status === 0) {
    assertBlumeValidation(result.stdout);
  } else {
    process.exitCode = result.status ?? 1;
  }
}
