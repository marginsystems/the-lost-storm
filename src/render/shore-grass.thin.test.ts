import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GrassTuft } from './shore-grass.ts';
import { thinnable } from './shore-grass.ts';

void test('a lighter preset thins the grass evenly along the shore instead of dropping one end of it', (): void => {
  const tufts: GrassTuft[] = Array.from({ length: 2000 }, (_unused: unknown, index: number): GrassTuft => ({ x: 0, z: index / 40, turn: 0, scale: 1, tone: 0 }));
  const mixed: GrassTuft[] = thinnable(tufts);
  assert.equal(new Set(mixed).size, tufts.length);
  const kept: GrassTuft[] = mixed.slice(0, 700);
  for (let from: number = 0; from < 50; from += 10) {
    const near: number = kept.filter((tuft: GrassTuft): boolean => tuft.z >= from && tuft.z < from + 10).length;
    assert.ok(near > 100 && near < 180, `${near} tufts from ${from} m`);
  }
});
