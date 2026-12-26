import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arena } from '../../test/arena-support.ts';
import { distance } from '../math.ts';
import type { Vec2 } from '../math.ts';
import { stepWorld } from '../world/step.ts';
import type { Command, World } from '../world/types.ts';
import { createPredictor, PREDICT, type Predictor } from './predict.ts';

function walk(delay: number, batch: number): void {
  const world: World = arena(1);
  const hero = world.player;
  hero.facing = Math.PI / 2;
  const start: Vec2 = { ...hero.pos };
  const stride: Command = { type: 'move', dest: { x: start.x + 12, z: start.z }, held: true };
  const orders = new Map<number, Command>([[0, stride], [6, stride], [12, stride], [18, stride], [24, stride], [30, stride], [36, { type: 'stop' }]]);
  const prediction: Predictor = createPredictor();
  prediction.heard(world, 0, 0);
  let sent: number = 0;
  let ack: number = 0;
  let next: number = -delay;
  let peak: number = 0;
  let shown: Vec2 = start;
  let jump: number = 0;
  for (let tick: number = 0; tick < 90; tick += 1) {
    const at: number = tick * PREDICT.stepMs;
    const command: Command | undefined = orders.get(tick);
    if (command !== undefined) prediction.sent(world, ++sent, command, at);
    prediction.restore(hero);
    if (tick % batch === 0) {
      while (next <= tick - delay) {
        const applied: Command | undefined = orders.get(next);
        if (applied !== undefined) ack += 1;
        stepWorld(world, applied === undefined ? [] : [applied], PREDICT.stepMs / 1000);
        prediction.heard(world, ack, at);
        next += 1;
      }
    }
    prediction.show(world, at);
    if (tick === 2) assert.ok(hero.pos.x > start.x);
    jump = Math.max(jump, distance(shown, hero.pos));
    shown = { ...hero.pos };
    peak = Math.max(peak, Math.hypot(prediction.offset().x, prediction.offset().z));
  }
  prediction.restore(hero);
  assert.equal(prediction.pending(), 0);
  assert.ok(distance(shown, hero.pos) < 0.01);
  assert.ok(peak < 0.4, `peak correction ${peak} m`);
  assert.ok(jump < 0.22, `largest step ${jump} m`);
}

void test('a repeated walk and stop at 300 ms stay smooth as each acknowledgement retires', (): void => walk(9, 1));
void test('three server ticks delivered together preserve the walking timeline', (): void => walk(9, 3));

void test('a late walk cannot extend the lead or keep walking across a stalled connection', (): void => {
  const world: World = arena(2);
  const hero = world.player;
  hero.facing = Math.PI / 2;
  const start: Vec2 = { ...hero.pos };
  const prediction: Predictor = createPredictor();
  prediction.heard(world, 0, 0);
  prediction.sent(world, 1, { type: 'stop' }, 0);
  prediction.heard(world, 1, 300);
  prediction.sent(world, 2, { type: 'move', dest: { x: start.x + 8, z: start.z }, held: true }, 310);
  prediction.restore(hero);
  prediction.heard(world, 1, 590);
  prediction.show(world, 590);
  const lead: number = hero.pos.x - prediction.offset().x - start.x;
  assert.ok(lead > 0 && lead < 0.2, `initial walk ${lead} m`);
  prediction.show(world, 800);
  const coast: number = hero.pos.x - prediction.offset().x;
  prediction.show(world, 1200);
  assert.ok(Math.abs(hero.pos.x - prediction.offset().x - coast) < 1e-6);
  prediction.restore(hero);
  assert.deepEqual(hero.pos, start);
  prediction.heard(world, null, 1210);
  assert.equal(prediction.latency(), null);
  assert.equal(prediction.pending(), 0);
});

void test('a root reconciles from the displayed walk without moving the server footing', (): void => {
  const world: World = arena(3);
  const hero = world.player;
  hero.facing = Math.PI / 2;
  const start: Vec2 = { ...hero.pos };
  const prediction: Predictor = createPredictor();
  prediction.heard(world, 0, 0);
  prediction.sent(world, 1, { type: 'move', dest: { x: start.x + 8, z: start.z }, held: true }, 0);
  prediction.show(world, 240);
  const shown: number = hero.pos.x;
  prediction.restore(hero);
  hero.root = 2;
  prediction.heard(world, 1, 250);
  prediction.show(world, 250);
  assert.ok(hero.pos.x > start.x && hero.pos.x < shown);
  assert.ok(shown - hero.pos.x < 0.1);
  prediction.show(world, 950);
  assert.ok(distance(hero.pos, start) < 0.01);
  prediction.restore(hero);
  assert.deepEqual(hero.pos, start);
});
