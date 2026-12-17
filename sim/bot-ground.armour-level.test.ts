import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARENA_CENTRE, arena, place } from '../test/arena-support.ts';
import { must } from '../test/support.ts';
import { standingBurn } from './bot-ground.ts';
import type { SkillDef } from './content/types.ts';
import { placeArea } from './world/areas.ts';
import { offenceOf } from './world/combat.ts';
import type { MonsterState, Offence, World } from './world/types.ts';

const ARMOUR_LEVEL = { foe: 1.4, window: 2, heroLevel: 60, armour: 2000, orphan: -1 } as const;

function burnUnder(owned: boolean): { readonly burn: number; readonly foe: MonsterState; readonly world: World } {
  const world: World = arena(43);
  world.player.pos = { x: ARENA_CENTRE.x, z: ARENA_CENTRE.z };
  world.player.level = ARMOUR_LEVEL.heroLevel;
  world.player.stats = { ...world.player.stats, armour: ARMOUR_LEVEL.armour };
  const foe: MonsterState = place(world, 'test_rower', { x: ARENA_CENTRE.x + ARMOUR_LEVEL.foe, z: ARENA_CENTRE.z });
  const patch: SkillDef = must(world.content.skills.get('cinder_patch'), 'cinder_patch');
  const offence: Offence = owned ? offenceOf(foe) : { ...offenceOf(foe), sourceId: ARMOUR_LEVEL.orphan };
  placeArea(world, offence, patch, world.player.pos);
  return { burn: standingBurn(world, world.player.pos, ARMOUR_LEVEL.window), foe, world };
}

void test('a burning patch is forecast through armour at the level of the foe that laid it, and at the hero\'s own level once that foe is gone', (): void => {
  const owned = burnUnder(true);
  const orphaned = burnUnder(false);
  assert.ok(owned.foe.level < owned.world.player.level);
  assert.ok(owned.burn > 0);
  assert.ok(orphaned.burn > owned.burn, `${orphaned.burn} against ${owned.burn}`);
});
