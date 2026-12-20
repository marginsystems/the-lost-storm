import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cast, offset, run, shapeArena, SHAPE_DT } from '../../test/shape-support.ts';
import type { MinionState } from './minion-types.ts';
import type { World, WorldEvent } from './types.ts';

const CALL: number = 0;
const LONG_LIFE: number = 60;

function call(world: World): WorldEvent[] {
  world.player.cooldowns = {};
  world.player.mana = world.player.stats.maxMana;
  const before: number = world.minions.length;
  const events: WorldEvent[] = cast(world, CALL, offset(4, 0));
  for (let waited: number = 0; waited < 2 && world.minions.length === before; waited += SHAPE_DT) events.push(...run(world, SHAPE_DT));
  return events;
}

void test('the oldest shades go back first even when they have more time left than newer ones', (): void => {
  const world: World = shapeArena(['risen_shade']);
  const skill = world.player.skills[0];
  if (skill?.delivery.type !== 'summon') throw new Error('expected a triggered summon');
  const delivery = { ...skill.delivery, count: 3 };
  world.player.skills[0] = { ...skill, delivery };
  call(world);
  const first: ReadonlySet<number> = new Set<number>(world.minions.map((minion: MinionState): number => minion.id));
  for (const minion of world.minions) minion.timeLeft = LONG_LIFE;
  run(world, 1);
  call(world);
  run(world, 1);
  const sent: readonly number[] = call(world).flatMap((event: WorldEvent): number[] => (event.type === 'minion_fade' ? [event.minionId] : []));
  assert.ok(sent.length > 0);
  assert.ok(sent.every((id: number): boolean => first.has(id)));
});
