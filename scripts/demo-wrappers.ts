import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

const wrapperFilename = /^[a-z0-9-]+\.tsx$/u;

function digest(path: string) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

export function wrapperDigests(directory: string, filenames: readonly string[]) {
  return Object.fromEntries(filenames.toSorted().map((name) => [name, digest(join(directory, name))]));
}

export function reconcileWrappers(directory: string, previous: Record<string, string>, filenames: readonly string[]) {
  const current = new Set(filenames);
  const obsolete: string[] = [];
  const candidates = new Set([...Object.keys(previous), ...current]);
  for (const name of candidates) {
    if (!wrapperFilename.test(name)) {
      throw new Error(`Invalid demo wrapper name: ${name}`);
    }
    const path = join(directory, name);
    const entry = lstatSync(path, { throwIfNoEntry: false });
    if (!entry) {
      continue;
    }
    if (!entry.isFile() || digest(path) !== previous[name]) {
      throw new Error(`Refusing to remove or overwrite ${path}. Move the edited file before regenerating demos.`);
    }
    if (!current.has(name)) {
      obsolete.push(path);
    }
  }
  for (const path of obsolete) {
    unlinkSync(path);
  }
}
