import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import { cast, offset, run, shapeArena, SHAPE_DT } from '../../test/shape-support.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import { MINION_BURSTS, minionBurst } from './minion-bursts.ts';

interface Puff {
  readonly y: number;
  readonly count: number;
  readonly color: string;
}

function risen(): { readonly world: World; readonly events: readonly WorldEvent[] } {
  const world: World = shapeArena(['echo_company']);
  world.player.mana = world.player.stats.maxMana;
  const events: WorldEvent[] = cast(world, 0, offset(4, 0));
  for (let waited: number = 0; waited < 2 && world.minions.length === 0; waited += SHAPE_DT) events.push(...run(world, SHAPE_DT));
  return { world, events };
}

function puffs(world: World, events: readonly WorldEvent[]): Puff[] {
  const seen: Puff[] = [];
  for (const event of events) minionBurst(world, event, (_x: number, y: number, _z: number, color: Color, count: number): void => { seen.push({ y, count, color: color.getHexString() }); }, (hex: string): Color => new Color(hex));
  return seen;
}

void test('each shade rises in a low burst of its own colour', (): void => {
  const { world, events } = risen();
  const rises: number = events.filter((event: WorldEvent): boolean => event.type === 'minion_rise').length;
  const seen: Puff[] = puffs(world, events);
  assert.ok(rises > 0);
  assert.equal(seen.length, rises);
  const color: string = new Color(world.minions[0]?.def.look.color ?? '#000000').getHexString();
  assert.ok(seen.every((puff: Puff): boolean => puff.y === MINION_BURSTS.riseHeight && puff.count === MINION_BURSTS.riseCount && puff.color === color));
});

void test('a shade that fades leaves a higher, smaller burst, and other events leave none', (): void => {
  const { world } = risen();
  const shade = world.minions[0];
  assert.ok(shade !== undefined);
  const fade: WorldEvent = { type: 'minion_fade', minionId: shade.id, calledBy: 'echo_company', pos: shade.pos };
  assert.deepEqual(puffs(world, [fade]).map((puff: Puff): number => puff.y), [MINION_BURSTS.fadeHeight]);
  assert.deepEqual(puffs(world, [{ type: 'minion_fade', minionId: -1, calledBy: 'echo_company', pos: shade.pos }]), []);
});
