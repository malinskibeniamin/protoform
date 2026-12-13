import { spawnSync } from 'node:child_process';
import { z } from 'zod';

const reportSchema = z.object({
  ok: z.boolean(),
  mode: z.string(),
  reactDetected: z.boolean().default(false),
  error: z.unknown(),
  skippedProjects: z.array(z.unknown()).default([]),
  projects: z.array(
    z.object({
      directory: z.string(),
      complete: z.boolean(),
      scannedFileCount: z.number().default(0),
      skippedChecks: z.array(z.string()),
      skippedCheckReasons: z.record(z.string(), z.string()).optional(),
    })
  ),
  diagnostics: z.array(
    z.object({
      filePath: z.string(),
      line: z.number(),
      column: z.number(),
      severity: z.string(),
      plugin: z.string(),
      rule: z.string(),
      message: z.string(),
    })
  ),
});

const scan = spawnSync('bun', ['run', 'doctor', '--json'], {
  encoding: 'utf8',
  maxBuffer: 32 * 1024 * 1024,
  stdio: ['ignore', 'pipe', 'inherit'],
});
if (scan.error) {
  throw scan.error;
}
if (!scan.stdout.trim()) {
  throw new Error(`React Doctor returned no report (exit: ${scan.signal ?? scan.status}).`);
}
const { diagnostics, ...report } = reportSchema.parse(JSON.parse(scan.stdout));
const complete =
  report.ok &&
  report.error === null &&
  report.mode === 'full' &&
  report.reactDetected &&
  report.projects.length > 0 &&
  report.skippedProjects.length === 0 &&
  report.projects.every(
    (project) => project.complete && project.scannedFileCount > 0 && project.skippedChecks.length === 0
  );

for (const issue of diagnostics) {
  console.error(
    `${issue.filePath}:${issue.line}:${issue.column} ${issue.severity} ${issue.plugin}/${issue.rule}: ${issue.message}`
  );
}
if (!complete) {
  console.error('React Doctor did not complete the full scan:', JSON.stringify(report, null, 2));
}
if (scan.status !== 0 || !complete || diagnostics.length > 0) {
  process.exitCode = scan.status || 1;
} else {
  const scanned = report.projects.reduce((count, project) => count + project.scannedFileCount, 0);
  console.info(`React Doctor: ${scanned} files scanned, no skipped checks or blocking diagnostics.`);
}
