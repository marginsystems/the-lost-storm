import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sceneZone } from '../../test/motion-support.ts';
import { SCENE_BASE } from '../../test/road-support.ts';
import { createWorld } from './create.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import { settleGaits } from './movement.ts';
import { stepWorld } from './step.ts';
import type { World } from './types.ts';
import { enterZone } from './zones.ts';

const content: Content = loadContent();

function runway(hero: string = 'man'): World {
  const world: World = createWorld(content, { seed: 11, save: null, hero });
  enterZone(world, sceneZone(SCENE_BASE, 'test_runway', { tiles: Array.from({ length: 12 }, (): string => '............'), props: [], start: { x: 6, z: 24 } }), { type: 'start' });
  world.monsters = [];
  world.player.facing = Math.PI / 2;
  return world;
}

for (const hero of ['man', 'woman']) for (const hz of [30, 60, 120]) {
  void test(`a click pushes off immediately, reaches cruise and brakes onto the mark for ${hero} at ${hz} Hz`, (): void => {
    const world: World = runway(hero);
    assert.equal(world.player.hero, hero);
    const dest = { x: 12, z: 24 };
    const speed: number = world.player.stats.moveSpeed * 0.78;
    const speeds: number[] = [];
    for (let tick: number = 0; tick < 2 * hz; tick += 1) {
      stepWorld(world, tick === 0 ? [{ type: 'move', dest, held: false }] : [], 1 / hz);
      assert.ok(world.player.pos.x <= dest.x + 1e-6);
      if (world.player.gait === 0) break;
      speeds.push(world.player.gait);
    }
    assert.ok(Math.abs(dest.x - world.player.pos.x) < 0.001);
    const first: number = speeds[0] ?? 0;
    assert.ok(first > 0 && first < speed * 0.06);
    assert.ok(Math.abs((speeds[Math.ceil(hz * 0.4)] ?? 0) - speed) < 1e-6);
    assert.ok((speeds.at(-2) ?? speed) < speed * 0.9);
    assert.ok((speeds.at(-1) ?? speed) < speed * 0.1);
    assert.ok(speeds.length / hz < 1.6);
  });
}

void test('continuous aim updates do not restart the launch', (): void => {
  const world: World = runway();
  for (let tick: number = 0; tick < 40; tick += 1) {
    stepWorld(world, [{ type: 'move', dest: { x: 20 + tick / 10, z: 24 }, held: true }], 1 / 60);
    if (tick > 22) assert.ok(Math.abs(world.player.gait - world.player.stats.moveSpeed * 0.78) < 1e-6);
  }
});

void test('holding the same destination through the dead zone lets the last step brake there', (): void => {
  const world: World = runway();
  const dest = { x: 10, z: 24 };
  let last: number = 0;
  for (let tick: number = 0; tick < 90; tick += 1) {
    stepWorld(world, [{ type: 'move', dest, held: true }], 1 / 60);
    if (world.player.gait > 0) last = world.player.gait;
  }
  assert.ok(Math.abs(world.player.pos.x - dest.x) < 0.001);
  assert.ok(last > 0 && last < world.player.stats.moveSpeed * 0.5);
  assert.equal(world.player.gait, 0);
});

void test('passing the last intermediate waypoint brakes on the very same step', (): void => {
  const world: World = runway();
  const hero = world.player;
  const dest = { x: hero.pos.x + 0.35, z: hero.pos.z };
  hero.path = [{ x: hero.pos.x + 0.1, z: hero.pos.z }, dest];
  hero.intent = { type: 'move', dest };
  hero.gait = hero.stats.moveSpeed;
  stepWorld(world, [], 1 / 60);
  assert.equal(hero.path.length, 1);
  assert.ok(hero.gait > 0 && hero.gait < hero.stats.moveSpeed * 0.9);
});

void test('a wall that clips a stride also limits the next launch', (): void => {
  const world: World = runway();
  const hero = world.player;
  const start = { ...hero.pos };
  const dt: number = 1 / 60;
  hero.motion = 'stride';
  hero.walked = { x: hero.stats.moveSpeed * dt, z: 0 };
  hero.pos.x += hero.walked.x / 4;
  settleGaits(new Map([[hero, start]]), dt);
  assert.ok(Math.abs(hero.gait - hero.stats.moveSpeed / 4) < 1e-6);
  stepWorld(world, [{ type: 'move', dest: { x: 18, z: 24 }, held: false }], dt);
  assert.ok(hero.gait > 0 && hero.gait < hero.stats.moveSpeed * 0.7);
});
