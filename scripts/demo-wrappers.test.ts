import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { reconcileWrappers, wrapperDigests } from './demo-wrappers';

declare const { expect, test }: typeof import('bun:test');

test('only prunes unchanged generated wrappers and never overwrites a hand-edited demo', () => {
  const directory = mkdtempSync(join(tmpdir(), 'protoform-wrappers-'));
  const stale = join(directory, 'old.tsx');
  const edited = join(directory, 'profile.tsx');
  const replacement = "export const title = 'My profile';";
  try {
    writeFileSync(stale, 'export const retired = true;');
    writeFileSync(edited, "export const title = 'Profile';");
    const original = wrapperDigests(directory, ['old.tsx', 'profile.tsx']);
    writeFileSync(edited, replacement);

    expect(() => reconcileWrappers(directory, original, [])).toThrow('profile.tsx');
    expect(() => reconcileWrappers(directory, original, ['profile.tsx'])).toThrow('profile.tsx');
    expect(readFileSync(edited, 'utf8')).toBe(replacement);
    expect(existsSync(stale)).toBe(true);

    rmSync(edited);
    reconcileWrappers(directory, original, []);
    expect(existsSync(stale)).toBe(false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
