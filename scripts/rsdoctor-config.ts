import { resolve } from 'node:path';
import type { ExtendConfigFn } from '@rstest/core';

export function rsdoctorConfig(suite: string) {
  const configureRsdoctor: ExtendConfigFn = async () => {
    if (process.env['PROTOFORM_RSDOCTOR'] !== 'true') {
      return { performance: { buildCache: { cacheDirectory: resolve('node_modules/.cache', `rstest-${suite}`) } } };
    }

    const { RsdoctorRspackPlugin } = await import('@rsdoctor/core');
    const plugin = new RsdoctorRspackPlugin({
      disableClientServer: true,
      features: { treeShaking: true },
      output: {
        mode: 'brief',
        options: { type: ['html', 'json'] },
        reportDir: resolve('artifacts/rsdoctor', suite),
      },
      supports: { brotli: true },
    });
    plugin.options.disableClientServer = true;

    return {
      performance: { buildCache: false },
      tools: { rspack: { plugins: [plugin] } },
    };
  };
  return configureRsdoctor;
}
