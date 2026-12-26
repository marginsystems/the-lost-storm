import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arena, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import { distance, type Vec2 } from '../math.ts';
import { placeArea } from '../world/areas.ts';
import { offenceOf } from '../world/combat.ts';
import { stepWorld } from '../world/step.ts';
import type { Command, World } from '../world/types.ts';
import { applyFrame, frameFor, freshSent, readCopyFrame } from './frame.ts';
import { createPredictor, PREDICT, type Predictor } from './predict.ts';

void test('a confirmed push advances between snapshots and a burst of walk frames settles to the server', (): void => {
  const server: World = arena(1);
  const client: World = arena(2);
  const predictor: Predictor = createPredictor();
  const sent = freshSent();
  const dt: number = PREDICT.stepMs;
  const receive = (at: number, ack: number): void => {
    predictor.restore(client.player);
    const frame = readCopyFrame(JSON.parse(JSON.stringify(frameFor(server, server.player.id, sent))));
    applyFrame(client, frame, server.player.id);
    predictor.heard(client, ack, at);
  };
  const start: Vec2 = { ...server.player.pos };
  server.player.facing = Math.PI / 2;
  server.player.knock = { x: 11, z: 0 };
  receive(0, 0);
  predictor.show(client, dt / 2);
  assert.ok(client.player.pos.x > start.x + 0.15);
  predictor.show(client, 5 * dt);
  assert.ok(client.player.pos.x <= start.x + 11 * dt / 1000 + 1e-6);
  predictor.restore(client.player);
  assert.deepEqual(client.player.pos, start);
  assert.deepEqual(client.player.knock, server.player.knock);
  for (let tick: number = 1; tick <= 20; tick += 1) {
    stepWorld(server, [], dt / 1000);
    receive((tick + 5) * dt, 0);
    predictor.show(client, (tick + 5) * dt);
    assert.ok(distance(client.player.pos, server.player.pos) < 0.03);
  }
  const move: Command = { type: 'move', held: true, dest: { x: start.x + 10, z: start.z } };
  predictor.sent(client, 1, move, 25 * dt);
  let previous: Vec2 = { ...client.player.pos };
  let largest: number = 0;
  for (let tick: number = 1; tick <= 120; tick += 1) {
    const at: number = (25 + tick) * dt;
    if (tick <= 24 || tick >= 30) {
      const count: number = tick === 30 ? 6 : 1;
      for (let i: number = 0; i < count; i += 1) {
        stepWorld(server, tick === 2 ? [move] : [], dt / 1000);
        receive(at, tick >= 2 ? 1 : 0);
      }
    }
    predictor.show(client, at);
    largest = Math.max(largest, distance(previous, client.player.pos));
    previous = { ...client.player.pos };
  }
  assert.ok(largest < 0.35, `maximum display step ${largest} m`);
  assert.equal(predictor.pending(), 0);
  assert.ok(server.player.pos.x > start.x + 8);
  assert.ok(distance(client.player.pos, server.player.pos) < 0.01);
});

void test('projecting a push into a hostile wall does not apply a slam or consume the impulse', (): void => {
  const world: World = arena(3);
  const hero = world.player;
  const start = { ...hero.pos };
  const foe = place(world, 'test_shambler', { x: start.x + 8, z: start.z + 8 });
  const segment = must(world.content.skills.get('firewall_segment'), 'segment');
  must(placeArea(world, offenceOf(foe), segment, { x: start.x + 0.1, z: start.z - 0.4 }, { x: 0, z: 1 }, 0.8), 'wall');
  hero.knock = { x: 10, z: 0 };
  const predictor = createPredictor();
  predictor.heard(world, 0, 0);
  const before: string = JSON.stringify(hero);
  const events: number = world.events.length;
  predictor.show(world, PREDICT.stepMs);
  assert.deepEqual(hero.pos, start);
  predictor.restore(hero);
  assert.equal(JSON.stringify(hero), before);
  assert.equal(world.events.length, events);
});

void test('late frames share one display interval and genuine discontinuities still snap', (): void => {
  const world: World = arena(4);
  const hero = world.player;
  const snaps: number[] = [];
  const predictor = createPredictor((metres: number): void => void snaps.push(metres));
  const start: Vec2 = { ...hero.pos };
  predictor.heard(world, 0, 0);
  predictor.show(world, 0);
  for (let i: number = 1; i <= 8; i += 1) {
    predictor.restore(hero);
    hero.pos.x = start.x + i * 0.17;
    world.time += 1 / 30;
    predictor.heard(world, 0, 16);
  }
  predictor.show(world, 16);
  assert.ok(hero.pos.x > start.x && hero.pos.x - start.x <= PREDICT.maxCorrectionSpeed * 0.016 + 1e-6);
  assert.ok(Math.abs(predictor.offset().x) > 1);
  predictor.show(world, 516);
  assert.ok(Math.abs(predictor.offset().x) < 0.01);
  predictor.restore(hero);
  hero.pos.x += 5;
  predictor.heard(world, 0, 532);
  assert.equal(snaps.length, 1);
  assert.ok((snaps[0] ?? 0) >= 4.99);
  assert.deepEqual(predictor.offset(), { x: 0, z: 0 });
});
