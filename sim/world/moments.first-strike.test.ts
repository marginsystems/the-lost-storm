import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DT, run, standAt } from '../../test/moment-support.ts';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { MomentField, StrikeArea, StrikeNear } from '../content/moment-types.ts';
import type { Content } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { distance } from '../math.ts';
import { findPath } from '../nav/path.ts';
import { inSight } from './moment-ground.ts';
import { MOMENTS, nearestFight, nearRing } from './moments.ts';
import type { MomentState, World } from './types.ts';

const CONTENT: Content = loadContent();
const HALL_SPOTS: readonly Vec2[] = [{ x: 28, z: 30 }, { x: 42, z: 30 }, { x: 24, z: 13 }, { x: 74, z: 30 }, { x: 76, z: 30 }];

void test('the first moment falls on visible, reachable open ground when no clear nearby strike fits', (): void => {
  for (const spot of HALL_SPOTS) {
    const world: World = worldIn(CONTENT, 'hall_of_time', 5);
    standAt(world, spot);
    const field: MomentField = must(world.zone.moments, 'the Hall moment field');
    run(world, field.grace + MOMENTS.retry + DT * 2);
    const moment: MomentState = must(nearestFight(world), `strike from (${spot.x}, ${spot.z})`);
    assert.equal(moment.def.id, 'first_fire');
    const near: StrikeNear = must(field.near, 'nearby strike settings');
    const reach: number = distance(moment.pos, spot);
    assert.ok(reach > near.max);
    assert.ok(reach <= nearRing(near, MOMENTS.nearRings - 1).max || field.areas.some((area: StrikeArea): boolean => distance(moment.pos, area) < area.radius));
    assert.ok(inSight(world, spot, moment.pos));
    assert.ok(findPath(world.grid, spot, moment.pos).length > 0);
  }
});
