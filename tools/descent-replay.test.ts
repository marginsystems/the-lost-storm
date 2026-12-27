import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../sim/content/content.ts';
import { stepWorld } from '../sim/world/step.ts';
import type { Command, World } from '../sim/world/types.ts';
import { worldIn } from '../test/support.ts';
import { REACH, reachFork, reachLeg, startReach } from './descent-replay.ts';

void test('the native traversal replay uses the live Descent command, restores random rolls and crosses the first fork', (): void => {
  const content = loadContent();
  const world: World = worldIn(content, content.world.town, 29);
  const commands: Command[] = [];
  const initial = { ...world.rng };
  const restore = startReach({ world, send: (command: Command): void => void commands.push(command) });
  const step: number = 1 / 60;
  const events = stepWorld(world, commands, step);
  assert.ok(events.some((event): boolean => event.type === 'zone_changed' && event.to === REACH.zone));
  assert.deepEqual(world.rng, initial);
  restore();
  assert.equal(world.run.active?.depth, REACH.depth);
  assert.equal(world.run.active.route?.seed, REACH.seed);
  const fork = reachFork(world);
  world.player.invulnerable = REACH.invulnerable;
  Object.assign(world.player.pos, reachLeg(fork, false));
  for (const forward of [true, false]) {
    stepWorld(world, [{ type: 'move', dest: reachLeg(fork, forward), held: false }], step);
    for (let tick: number = 1; tick < REACH.turnMs / (1000 * step); tick += 1) stepWorld(world, [], step);
    assert.ok(forward ? world.player.pos.z < fork.cut - 1 : world.player.pos.z > fork.cut + 1);
  }
  assert.deepEqual([REACH.width * REACH.ratio, REACH.height * REACH.ratio], [3456, 1836]);
});
