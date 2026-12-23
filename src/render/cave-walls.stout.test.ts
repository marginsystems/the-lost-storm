import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CaveWallLook } from '../../sim/content/cave-walls.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { caveWallLook } from './cave-wall-look.ts';
import { CAVE_WALLS, stoutLimit } from './cave-walls.ts';

const zone: ZoneDef = must(loadContent().zones.get('under_hall'), 'under_hall');
const look: CaveWallLook = must(caveWallLook(zone), 'cave walls');

void test('rock with floor close behind it stays low, so a thin spit never stands up as a blade', (): void => {
  assert.equal(stoutLimit(look, CAVE_WALLS.hideStep), look.low);
  assert.ok(stoutLimit(look, 4) < look.tall / 2);
});

void test('the thicker the rock, the taller it may stand, and rock with no floor behind it is free', (): void => {
  const widths: readonly number[] = [1, 3, 5, 7, 9];
  const limits: readonly number[] = widths.map((width: number): number => stoutLimit(look, width));
  assert.ok(limits.every((limit: number, index: number): boolean => index === 0 || limit >= (limits[index - 1] ?? 0)));
  assert.equal(stoutLimit(look, CAVE_WALLS.hideReach), Number.POSITIVE_INFINITY);
});
