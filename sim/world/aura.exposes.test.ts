import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARENA_CONTENT, arena, place } from '../../test/arena-support.ts';
import { offset } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import type { SkillDef } from '../content/types.ts';
import { placeArea } from './areas.ts';
import { exposedScale } from './aura.ts';
import { offenceOf } from './combat.ts';
import type { AreaState, World } from './types.ts';

const UMBRA: SkillDef = must(ARENA_CONTENT.skills.get('umbra'), 'umbra');
const GHOST_WAVE: SkillDef = must(ARENA_CONTENT.skills.get('ghost_wave'), 'ghost_wave');
const STORM_BOLT: SkillDef = must(ARENA_CONTENT.skills.get('storm_bolt'), 'storm_bolt');

function umbras(world: World): readonly AreaState[] {
  return world.areas.filter((area: AreaState): boolean => area.skill.id === 'umbra');
}

void test('Umbras that only lay foes open stand together, and each opens the foes inside it to shadow skills alone', (): void => {
  const world: World = arena(5);
  placeArea(world, offenceOf(world.player), UMBRA, offset(-5, 0));
  placeArea(world, offenceOf(world.player), UMBRA, offset(5, 0));
  assert.equal(umbras(world).length, 2);
  const inside = place(world, 'test_shambler', offset(5, 0));
  const outside = place(world, 'test_shambler', offset(0, 8));
  assert.ok(Math.abs(exposedScale(world, world.player, inside, GHOST_WAVE) - 1.2) < 1e-9);
  assert.equal(exposedScale(world, world.player, inside, STORM_BOLT), 1);
  assert.equal(exposedScale(world, world.player, outside, GHOST_WAVE), 1);
});
