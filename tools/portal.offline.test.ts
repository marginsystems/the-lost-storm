import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { OFFLINE, filesUnder } from './portal.ts';
import type { PortalFile } from './portal.ts';

const ROOT: string = resolve(import.meta.dirname, '..');
const OWN_FILE: RegExp = /\?worker(?!&inline)|new Worker\(new URL\(/;

void test('the one-page offline game has a stand-in for every module that starts a script in its own file', (): void => {
  const launchers: readonly string[] = filesUnder(join(ROOT, 'src'))
    .map((file: PortalFile): string => `src/${file.path}`)
    .filter((path: string): boolean => path.endsWith('.ts') && !path.endsWith('.test.ts') && OWN_FILE.test(readFileSync(join(ROOT, path), 'utf8')));
  assert.ok(launchers.includes('src/hideout/voice-launch.ts'));
  for (const path of launchers) {
    const standIn: string | undefined = OFFLINE.swaps[path];
    assert.ok(standIn !== undefined, `${path} starts a script in its own file and has no offline stand-in`);
    assert.ok(existsSync(join(ROOT, standIn)), standIn);
    assert.doesNotMatch(readFileSync(join(ROOT, standIn), 'utf8'), OWN_FILE);
  }
});
