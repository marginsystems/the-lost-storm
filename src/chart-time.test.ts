import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../sim/content/content.ts';
import type { Content } from '../sim/content/types.ts';
import { createWorld } from '../sim/world/create.ts';
import type { Command, World, WorldEvent } from '../sim/world/types.ts';
import { chartTime, studyFrame, whileStudying } from './chart-time.ts';

const content: Content = loadContent();

void test('an open chart pauses only local solo play and yields immediately to the shared simulation', (): void => {
  const world: World = createWorld(content, { seed: 1, save: null });
  assert.equal(chartTime(false, world, false, false), 'closed');
  assert.equal(chartTime(true, world, false, false), 'paused');
  assert.equal(chartTime(true, world, true, false), 'live');
  assert.equal(chartTime(true, world, false, true), 'live');
  world.run.active = { zone: world.zone.id, depth: 1, pins: [] };
  assert.equal(chartTime(true, world, false, false), 'live');
  world.run.active = null;
  world.heroes.push({ ...world.player, id: world.player.id + 1 });
  assert.equal(chartTime(true, world, false, false), 'live');
});

void test('chart commands change the build once without ticking combat or consuming queued work', (): void => {
  const world: World = createWorld(content, { seed: 1, save: null });
  world.player.skillPoints = 2;
  world.player.life = 4;
  const stop: Command = { type: 'stop' };
  const queue: Command[] = [stop, { type: 'hold', slot: 0, down: true }, { type: 'move', dest: { x: 10, z: 10 }, held: true }, { type: 'allocate', node: 'storm_storm_bolt' }, { type: 'allocate', node: 'storm_storm_bolt' }];
  const time: number = world.time;
  const now: number = world.now;
  const events: readonly WorldEvent[] = studyFrame(world, queue);
  assert.ok(events.some((event: WorldEvent): boolean => event.type === 'character_changed'));
  assert.deepEqual(world.player.allocated, ['storm_storm_bolt']);
  assert.equal(world.player.skillPoints, 1);
  assert.deepEqual(studyFrame(world, queue), []);
  assert.deepEqual(queue, [stop]);
  world.player.freeReset = true;
  studyFrame(world, [{ type: 'respec' }]);
  assert.equal(world.player.allocated.length, 0);
  assert.equal(world.player.skillPoints, 2);
  assert.equal(world.player.life, 4);
  assert.equal(world.time, time);
  assert.equal(world.now, now);
});

void test('while reading, releases reach the next step without buffering attacks or movement', (): void => {
  assert.ok(whileStudying({ type: 'hold', down: false, slot: 2 }));
  assert.ok(whileStudying({ type: 'stop' }));
  assert.ok(whileStudying({ type: 'refund', node: 'a' }));
  assert.ok(whileStudying({ type: 'choose_change', skill: 'a', becomes: 'b' }));
  assert.ok(!whileStudying({ type: 'hold', down: true, slot: 2 }));
  assert.ok(!whileStudying({ type: 'move', held: false, dest: { x: 4, z: 0 } }));
});
