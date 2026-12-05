#!/usr/bin/env bun

import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type {
  AutoFormAuditFormat,
  AutoFormAuditTarget,
} from '../registry/base-nova/protoform/components/auto-form/audit';
import {
  auditAutoFormConfigurations,
  formatAutoFormAuditReport,
} from '../registry/base-nova/protoform/components/auto-form/audit';

export interface ProtoformCliArguments {
  command: 'audit';
  configPaths: string[];
  format: AutoFormAuditFormat;
}

const USAGE = 'Usage: protoform audit [config.ts ...] [--format json|sarif]';

export function parseProtoformCliArguments(arguments_: readonly string[]): ProtoformCliArguments {
  const [command, ...options] = arguments_;
  if (command !== 'audit') {
    throw new Error('Unknown command "'.concat(command ?? '', '". ', USAGE));
  }

  const configPaths: string[] = [];
  let format: AutoFormAuditFormat = 'json';
  for (let index = 0; index < options.length; index += 1) {
    const option = options[index];
    if (option === '--format') {
      const value = options[index + 1];
      if (value !== 'json' && value !== 'sarif') {
        throw new Error('Unsupported format "'.concat(value ?? '', '". Use json or sarif.'));
      }
      format = value;
      index += 1;
      continue;
    }
    if (option?.startsWith('--')) {
      throw new Error('Unknown option "'.concat(option, '". ', USAGE));
    }
    if (option) {
      configPaths.push(option);
    }
  }

  return {
    command,
    configPaths: configPaths.length > 0 ? configPaths : ['protoform.audit.ts'],
    format,
  };
}

function isAuditTarget(value: unknown): value is AutoFormAuditTarget {
  return (
    typeof value === 'object' &&
    value !== null &&
    'name' in value &&
    typeof value.name === 'string' &&
    'schema' in value
  );
}

async function loadAuditTargets(configPath: string): Promise<AutoFormAuditTarget[]> {
  const modulePath = pathToFileURL(resolve(configPath)).href;
  const module: unknown = await import(modulePath);
  if (typeof module !== 'object' || module === null) {
    throw new TypeError('Audit target module must be an object.');
  }
  const candidate: unknown =
    ('default' in module ? module.default : undefined) ?? ('auditTargets' in module ? module.auditTargets : undefined);
  if (!(Array.isArray(candidate) && candidate.every(isAuditTarget))) {
    throw new TypeError(`${configPath} must export an AutoFormAuditTarget array as default or auditTargets.`);
  }
  return candidate;
}

export async function runProtoformCli(arguments_: readonly string[]): Promise<0 | 1> {
  const parsed = parseProtoformCliArguments(arguments_);
  const resolvedValues1 = await Promise.all(parsed.configPaths.map(loadAuditTargets));
  const targets = resolvedValues1.flat();
  const report = auditAutoFormConfigurations(targets);
  process.stdout.write(`${formatAutoFormAuditReport(report, parsed.format)}\n`);
  return report.diagnostics.some((diagnostic) => diagnostic.severity === 'error') ? 1 : 0;
}

if (import.meta.main) {
  runProtoformCli(process.argv.slice(2))
    .then((exitCode) => {
      process.exitCode = exitCode;
    })
    .catch((error: unknown) => {
      process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
      process.exitCode = 1;
    });
}
