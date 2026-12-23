import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ShorePath } from '../../sim/content/story-types.ts';
import type { PathStone } from './shore-props.ts';
import { pathStones, SHORE_RUBBLE } from './shore-props.ts';

const path: ShorePath = { surface: 'shore_road', width: 3.4, length: 58, sway: 1.4, rubble: ['a', 'b'] };

void test('the stones beside the road lie in groups with bare stretches between them, not in an even row', (): void => {
  const stones: PathStone[] = pathStones(path);
  const taken: Set<number> = new Set<number>(stones.map((stone: PathStone): number => Math.floor(stone.z / 2)));
  const stretches: number = Math.floor(path.length / 2);
  assert.ok(taken.size < stretches * 0.8, `${taken.size} of ${stretches}`);
  assert.ok(stones.length / taken.size > 2);
  const { sunk }: Readonly<Record<'sunk', number>> = SHORE_RUBBLE;
  assert.ok(sunk > 0.2 && sunk < 0.5);
});
