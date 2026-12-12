import { execFile, execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import { authoredFiles } from './source-files';

const runtimeTest = /\.test\.[cm]?[jt]sx?$/u;
const rstestSuffix = /\.(?:browser|conformance|dom|e2e|integration)\.test\.tsx?$/u;
const suites = ['integration', 'browser', 'conformance', 'e2e', 'canary', 'host', 'quickjs'];
const run = promisify(execFile);
const listedFiles = z.array(z.object({ file: z.string(), project: z.string().optional(), type: z.literal('file') }));

function runUnitTests() {
  const directory = mkdtempSync(join(tmpdir(), 'protoform-discovery-'));
  const report = join(directory, 'timings.json');
  try {
    execFileSync('bun', ['run', 'test:unit:ci', `--timings=${report}`, '--update-timings'], { stdio: 'inherit' });
    const { files } = z
      .object({ files: z.record(z.string(), z.number()) })
      .parse(JSON.parse(readFileSync(report, 'utf8')));
    return Object.keys(files).map((file) => ({ file, suite: 'bun' }));
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
}

async function listSuite(suite: string) {
  const { stdout } = await run('node', ['scripts/run-tests.ts', suite, 'list', '--filesOnly', '--json']);
  return listedFiles.parse(JSON.parse(stdout)).map(({ file, project }) => ({
    file: relative(process.cwd(), file),
    suite: project ? `${suite}:${project}` : suite,
  }));
}

const units = runUnitTests();
const projects = await Promise.all(suites.map(listSuite));
const assignments = Map.groupBy([...units, ...projects.flat()], ({ file }) => file);
const tests = authoredFiles().filter((file) => runtimeTest.test(file));
const invalid = tests.flatMap((file) => {
  const owners = (assignments.get(file) ?? []).map(({ suite }) => suite).toSorted();
  const [owner] = owners;
  const valid =
    owners.join(',') === 'host:desktop,host:mobile' ||
    (owners.length === 1 && !owner?.startsWith('host:') && !(owner === 'bun' && rstestSuffix.test(file)));
  return valid ? [] : [`${file}: ${owners.join(', ') || 'no runner'}`];
});
if (invalid.length > 0) {
  throw new Error(`Each authored test needs exactly one matching suite:\n${invalid.join('\n')}`);
}
console.info(`Verified test discovery: ${tests.length} runtime files across Bun and Rstest.`);
