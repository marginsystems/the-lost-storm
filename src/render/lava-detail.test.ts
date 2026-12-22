import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LavaDetail } from './lava-detail.ts';
import { bakeLavaDetail, foldAt } from './lava-detail.ts';

const detail: LavaDetail = bakeLavaDetail(64);

function lane(offset: number): number[] {
  return Array.from({ length: detail.size * detail.size }, (_: unknown, at: number): number => detail.pixels[at * 4 + offset] ?? 0);
}

void test('the skin has slopes both ways, folds of many heights and gaps between its plates', (): void => {
  for (const offset of [0, 1]) {
    const mean: number = lane(offset).reduce((sum: number, value: number): number => sum + value, 0) / (detail.size * detail.size);
    assert.ok(Math.abs(mean - 127.5) < 4, `slope mean ${mean}`);
  }
  const heights: number[] = lane(2);
  assert.ok(Math.max(...heights) - Math.min(...heights) > 90);
  const plates: number[] = lane(3);
  assert.ok(plates.some((value: number): boolean => value < 20) && plates.some((value: number): boolean => value > 180));
});

void test('the fold height read on the processor is the one in the texture and repeats with it', (): void => {
  const metres = 6.4;
  const texel: number = metres / detail.size;
  assert.ok(Math.abs(foldAt(detail, 10.5 * texel, 3.5 * texel, metres) - (detail.pixels[(3 * detail.size + 10) * 4 + 2] ?? 0) / 255) < 1e-6);
  assert.ok(Math.abs(foldAt(detail, 1.3, 2.7, metres) - foldAt(detail, 1.3 + metres, 2.7 - metres, metres)) < 1e-6);
});
