import { realpathSync } from 'node:fs';
import { createRequire, findPackageJSON } from 'node:module';
import { resolve } from 'node:path';

export function packageManifest(...owners: string[]) {
  let parent = resolve('package.json');
  for (const owner of owners) {
    const manifest = findPackageJSON(owner, parent);
    if (manifest === undefined) {
      throw new Error(`Cannot resolve ${owner} from ${parent}.`);
    }
    parent = realpathSync(manifest);
  }
  return parent;
}

export function requireFrom(...owners: string[]) {
  return createRequire(packageManifest(...owners));
}
