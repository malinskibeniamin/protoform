import { defineConfig } from '@rstest/core';
import { domProjects } from './rstest.dom.config';

export default defineConfig({
  pool: { maxWorkers: process.env['PROTOFORM_SERIAL_INTEGRATION'] === '1' ? 1 : 4 },
  projects: ['./rstest.node.config.ts', ...domProjects],
});
