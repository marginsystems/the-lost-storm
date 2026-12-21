import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sceneZone } from '../../test/motion-support.ts';
import { SCENE_BASE } from '../../test/road-support.ts';
import { arena, place } from '../../test/arena-support.ts';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import { placeArea } from '../world/areas.ts';
import { offenceOf } from '../world/combat.ts';
import { freshPlayer } from '../world/create.ts';
import { settleGaits } from '../world/movement.ts';
import { stepWorld } from '../world/step.ts';
import type { Command, World } from '../world/types.ts';
import { enterZone } from '../world/zones.ts';
import { createPredictor, PREDICT, type Predictor } from './predict.ts';

void test('replaying a click advances the launch once and restores the server gait between frames', (): void => {
  const content = loadContent();
  const world: World = worldIn(content, content.world.start, 11);
  enterZone(world, sceneZone(SCENE_BASE, 'test_launch', { tiles: Array.from({ length: 12 }, (): string => '............'), props: [], start: { x: 6, z: 24 } }), { type: 'start' });
  world.monsters = [];
  world.player.facing = Math.PI / 2;
  const move: Command = { type: 'move', dest: { x: 18, z: 24 }, held: false };
  const predictor: Predictor = createPredictor();
  predictor.heard(world, 0, 0);
  predictor.sent(world, 1, move, 0);
  predictor.show(world, PREDICT.stepMs);
  const first: number = world.player.gait;
  assert.ok(first > 0 && first < world.player.stats.moveSpeed);
  predictor.show(world, 6 * PREDICT.stepMs);
  const shown: number = world.player.pos.x;
  const midway: number = world.player.gait;
  assert.ok(midway > first && midway < world.player.stats.moveSpeed * 0.5);
  predictor.restore(world.player);
  assert.equal(world.player.gait, 0);
  for (let tick: number = 0; tick < 6; tick += 1) stepWorld(world, tick === 0 ? [move] : [], PREDICT.stepMs / 1000);
  assert.ok(Math.abs(midway - world.player.gait) < 1e-6);
  assert.ok(Math.abs(shown - world.player.pos.x) < 1e-6);
});

void test('replay uses the settled speed after a push and caps the next stride at cruise', (): void => {
  const content = loadContent();
  const world: World = worldIn(content, content.world.start, 11);
  enterZone(world, sceneZone(SCENE_BASE, 'test_push', { tiles: Array.from({ length: 12 }, (): string => '............'), props: [], start: { x: 6, z: 24 } }), { type: 'start' });
  world.monsters = [];
  const hero = world.player;
  hero.facing = Math.PI / 2;
  const dt: number = PREDICT.stepMs / 1000;
  const start = { ...hero.pos };
  stepWorld(world, [{ type: 'move', dest: { x: 18, z: 24 }, held: false }], dt);
  const driven: number = hero.gait;
  hero.pos.x += 0.3;
  settleGaits(new Map([[hero, start]]), dt);
  const pushed: number = hero.gait;
  assert.ok(pushed > hero.stats.moveSpeed);
  const predictor: Predictor = createPredictor();
  predictor.heard(world, 0, 0);
  predictor.show(world, PREDICT.stepMs);
  const shown: number = hero.pos.x;
  assert.ok(hero.gait > driven && Math.abs(hero.gait - hero.stats.moveSpeed * 0.78) < 1e-6);
  predictor.restore(hero);
  assert.equal(hero.gait, pushed);
  stepWorld(world, [], dt);
  assert.ok(Math.abs(shown - hero.pos.x) < 1e-6);
});

void test('replayed strides stop against a stationary ally without moving the ally or accumulating drive', (): void => {
  const content = loadContent();
  const world: World = worldIn(content, content.world.start, 11);
  enterZone(world, sceneZone(SCENE_BASE, 'test_contact', { tiles: Array.from({ length: 12 }, (): string => '............'), props: [], start: { x: 6, z: 24 } }), { type: 'start' });
  world.monsters = [];
  const hero = world.player;
  hero.facing = Math.PI / 2;
  const stop: number = hero.pos.x + 0.2;
  const ally = { ...freshPlayer(content, null, 'woman'), id: hero.id + 1, pos: { x: stop + 2 * hero.radius, z: hero.pos.z } };
  const at = { ...ally.pos };
  world.heroes.push(ally);
  const move: Command = { type: 'move', dest: { x: 18, z: 24 }, held: false };
  const predictor: Predictor = createPredictor();
  predictor.heard(world, 0, 0);
  predictor.sent(world, 1, move, 0);
  predictor.show(world, 7 * PREDICT.stepMs);
  assert.ok(Math.abs(hero.pos.x - stop) < 1e-6);
  assert.equal(hero.gait, 0);
  assert.deepEqual(ally.pos, at);
  predictor.restore(hero);
  for (let tick: number = 0; tick < 7; tick += 1) stepWorld(world, tick === 0 ? [move] : [], PREDICT.stepMs / 1000);
  assert.ok(Math.abs(hero.pos.x - stop) < 1e-6);
  assert.equal(hero.gait, 0);
});

void test('a ward stops both the predicted stride and the server stride before the next launch', (): void => {
  const content = loadContent();
  const world: World = worldIn(content, content.world.start, 11);
  enterZone(world, sceneZone(SCENE_BASE, 'test_ward', { tiles: Array.from({ length: 12 }, (): string => '............'), props: [], start: { x: 6, z: 24 } }), { type: 'start' });
  world.monsters = [];
  const hero = world.player;
  hero.facing = Math.PI / 2;
  const stop: number = hero.pos.x + 0.2;
  const radius: number = 2;
  world.wards = [{
    id: world.nextId, ownerId: 0, origin: 'scene', age: 0, lowering: null, calmed: null,
    def: { radius, rise: 0.5, fall: 0.5, lifetime: 10, admits: ['monster'], stopsStrikes: true, grace: 2 },
    pos: { x: stop + radius + hero.radius, z: hero.pos.z },
  }];
  const move: Command = { type: 'move', dest: { x: 18, z: 24 }, held: false };
  const predictor: Predictor = createPredictor();
  predictor.heard(world, 0, 0);
  predictor.sent(world, 1, move, 0);
  predictor.show(world, 7 * PREDICT.stepMs);
  assert.ok(Math.abs(hero.pos.x - stop) < 1e-6);
  assert.equal(hero.gait, 0);
  predictor.restore(hero);
  for (let tick: number = 0; tick < 7; tick += 1) stepWorld(world, tick === 0 ? [move] : [], PREDICT.stepMs / 1000);
  assert.ok(Math.abs(hero.pos.x - stop) < 1e-6);
  assert.equal(hero.gait, 0);
});

void test('a hostile wall stops replay and the server without predicting combat effects', (): void => {
  const world: World = arena(1);
  const hero = world.player;
  const start = { ...hero.pos };
  const foe = place(world, 'test_shambler', { x: start.x + 8, z: start.z + 8 });
  const segment = must(world.content.skills.get('firewall_segment'), 'segment');
  must(placeArea(world, offenceOf(foe), segment, { x: start.x + 0.005, z: start.z - 0.4 }, { x: 0, z: 1 }, 0.8), 'wall');
  hero.facing = Math.PI / 2;
  const move: Command = { type: 'move', dest: { x: start.x + 4, z: start.z }, held: false };
  const predictor: Predictor = createPredictor();
  predictor.heard(world, 0, 0);
  predictor.sent(world, 1, move, 0);
  const life: number = hero.life;
  predictor.show(world, 3 * PREDICT.stepMs);
  assert.deepEqual(hero.pos, start);
  assert.equal(hero.gait, 0);
  assert.equal(hero.life, life);
  predictor.restore(hero);
  stepWorld(world, [move], PREDICT.stepMs / 1000);
  assert.deepEqual(hero.pos, start);
  assert.equal(hero.gait, 0);
});
