import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shapeArena } from '../../test/shape-support.ts';
import type { Vec2 } from '../math.ts';
import type { World } from '../world/types.ts';
import { createPredictor } from './predict.ts';
import type { Predictor } from './predict.ts';

function ready(): { readonly world: World; readonly predictor: Predictor; readonly start: Vec2 } {
  const world: World = shapeArena([]);
  world.player.facing = Math.PI / 2;
  const predictor: Predictor = createPredictor();
  predictor.heard(world, 0, 0);
  return { world, predictor, start: { ...world.player.pos } };
}

void test('a walk that is not sent yet is shown at once and no answer to an older command takes it away', (): void => {
  const { world, predictor, start } = ready();
  predictor.sent(world, 1, { type: 'flask', slot: 0 }, 0);
  predictor.foresee(world, { type: 'walk', held: true, dest: { x: start.x + 3, z: start.z } }, 0);
  predictor.restore(world.player);
  predictor.heard(world, 1, 20);
  assert.equal(predictor.pending(), 1);
  predictor.show(world, 60);
  assert.ok(world.player.pos.x > start.x);
});

void test('the walk that is sent answers for the ones shown before it, and the round trip is measured from its own send', (): void => {
  const { world, predictor, start } = ready();
  predictor.foresee(world, { type: 'walk', held: true, dest: { x: start.x + 3, z: start.z } }, 0);
  predictor.foresee(world, { type: 'walk', held: true, dest: { x: start.x + 3, z: start.z + 1 } }, 10);
  predictor.sent(world, 1, { type: 'walk', held: true, dest: { x: start.x + 3, z: start.z + 2 } }, 40);
  assert.equal(predictor.pending(), 3);
  predictor.heard(world, 1, 100);
  assert.equal(predictor.pending(), 0);
  assert.equal(predictor.latency(), 60);
});

void test('a walk that will never be sent is let go, and what was sent stays', (): void => {
  const { world, predictor, start } = ready();
  predictor.sent(world, 1, { type: 'walk', held: false, dest: { x: start.x + 3, z: start.z } }, 0);
  predictor.foresee(world, { type: 'walk', held: true, dest: { x: start.x, z: start.z + 3 } }, 10);
  predictor.forgo();
  assert.equal(predictor.pending(), 1);
});

void test('a hero whose walk is given again every frame still turns before the server answers', (): void => {
  const { world, predictor, start } = ready();
  world.player.facing = Math.PI;
  predictor.heard(world, 0, 0);
  predictor.sent(world, 1, { type: 'walk', held: false, dest: { x: start.x + 3, z: start.z } }, 0);
  for (let at: number = 10; at <= 300; at += 10) {
    predictor.restore(world.player);
    predictor.show(world, at);
    if (at === 200) {
      const travel: number = world.player.pos.x - start.x;
      assert.ok(Math.abs(world.player.facing - Math.PI / 2) < 0.1, `${world.player.facing}`);
      assert.ok(travel > 0.1 && travel < 0.2, `${travel}`);
    }
    predictor.foresee(world, { type: 'walk', held: true, dest: { x: world.player.pos.x + 3, z: world.player.pos.z } }, at);
  }
  assert.ok(Math.abs(world.player.facing - Math.PI / 2) < 0.1, `${world.player.facing}`);
  assert.ok(world.player.pos.x > start.x + 0.3, `${world.player.pos.x - start.x}`);
});
