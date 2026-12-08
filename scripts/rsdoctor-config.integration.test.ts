import { resolve } from 'node:path';
import { afterEach, expect, rs, test } from '@rstest/core';

import { rsdoctorConfig } from './rsdoctor-config';

afterEach(() => {
  rs.unstubAllEnvs();
});

test('caches normal test builds', async () => {
  rs.stubEnv('PROTOFORM_RSDOCTOR', undefined);
  expect(await rsdoctorConfig('unit')({})).toStrictEqual({
    performance: { buildCache: { cacheDirectory: resolve('node_modules/.cache/rstest-unit') } },
  });
});

test('preserves server-disabled report settings inside Rstest', async () => {
  rs.stubEnv('PROTOFORM_RSDOCTOR', 'true');
  rs.stubEnv('RSTEST', 'true');

  expect(await rsdoctorConfig('integration')({})).toMatchObject({
    performance: { buildCache: false },
    tools: {
      rspack: {
        plugins: [
          {
            isRsdoctorPlugin: true,
            options: {
              disableClientServer: true,
              output: {
                mode: 'brief',
                options: { type: ['html', 'json'] },
                reportDir: resolve('artifacts/rsdoctor/integration'),
              },
            },
          },
        ],
      },
    },
  });
});
