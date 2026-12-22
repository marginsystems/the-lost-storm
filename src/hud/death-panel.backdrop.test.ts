import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const source: string = readFileSync(new URL('./death-panel.ts', import.meta.url), 'utf8');

void test('the death backdrop is painted while the game loads, so the first death does not stop to paint it', (): void => {
  const mounted: string = /mountDither\(screen, \{([^}]*)\}/.exec(source)?.[1] ?? '';
  assert.ok(mounted.includes('layers: BACKDROPS.death'), mounted);
  assert.ok(mounted.includes('eager: true'), mounted);
});
