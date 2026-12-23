import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BACKDROPS } from './backdrops.ts';
import type { ColourStop } from './paint.ts';

void test('the veil over the waking hero darkens smoothly into the corners and draws no ring on the ground', (): void => {
  const [veil] = BACKDROPS.wakeSoft;
  assert.ok(veil !== undefined);
  assert.equal(veil.size.kind, 'farthest-corner');
  assert.equal(veil.stops.at(-1)?.at, 1);
  const slopes: readonly number[] = veil.stops.slice(1).map((next: ColourStop, index: number): number => {
    const last: ColourStop = veil.stops[index] ?? next;
    return (next.colour.a - last.colour.a) / (next.at - last.at);
  });
  assert.ok(slopes.every((slope: number): boolean => slope > 0));
  const bends: readonly number[] = slopes.map((slope: number, index: number): number => Math.abs(slope - (slopes[index - 1] ?? 0)));
  assert.ok(Math.max(...bends) < 0.5, bends.map((bend: number): string => bend.toFixed(2)).join(' '));
});
