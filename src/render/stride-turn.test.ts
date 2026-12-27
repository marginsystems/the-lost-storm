import assert from 'node:assert/strict';
import { test } from 'node:test';
import { angleBetween } from '../../sim/world/movement.ts';
import type { ActorPose, SyncOptions } from './actor-pose.ts';
import { strideTurn, type StrideTurn } from './stride-turn.ts';

const OPTIONS: SyncOptions = { rise: 1, floor: 0, seen: true, turnRate: 22, runningLean: false };
const STRIKE: ActorPose = { pos: { x: 0, z: 0 }, motion: 'still', facing: 2, busy: true, held: false, beat: null, gait: 0, knockTime: 0, deadTime: 0 };

void test('a chained strike eases into the new heading but faces the target at contact', (): void => {
  const steering: StrideTurn = strideTurn(1);
  steering.attack(0.16);
  assert.equal(steering.advance(0, STRIKE, OPTIONS, false, 0), 0);
  const first: number = steering.advance(0, STRIKE, OPTIONS, false, 0.04);
  assert.ok(first > 0 && first < 0.5);
  const half: number = steering.advance(first, STRIKE, OPTIONS, false, 0.04);
  assert.ok(Math.abs(half - 1) < 1e-6);
  steering.attack(0.055);
  const next: ActorPose = { ...STRIKE, facing: -0.8 };
  const mid: number = steering.advance(half, next, OPTIONS, false, 0.02);
  assert.ok(mid > next.facing && mid < half);
  assert.equal(steering.advance(mid, next, OPTIONS, false, 0.04), next.facing);
});

void test('a strike taking over a spin uses the forward arc across a half turn when the windup allows it', (): void => {
  const steering: StrideTurn = strideTurn(1);
  steering.attack(0.24, 12);
  const target: ActorPose = { ...STRIKE, facing: -2.4 };
  let yaw: number = 0;
  for (let i: number = 0; i < 16; i++) {
    const next: number = steering.advance(yaw, target, OPTIONS, false, 1 / 60);
    assert.ok(angleBetween(yaw, next) >= -1e-8);
    yaw = next;
  }
  assert.equal(yaw, target.facing);
});

void test('a heading change too late for the spin eases into a stride and never delays the next skill', (): void => {
  for (const fps of [30, 60, 120, 144]) {
    const steering: StrideTurn = strideTurn(1);
    const dt: number = 1 / fps;
    const walking: ActorPose = { ...STRIKE, motion: 'stride', gait: 5, busy: false, facing: -1.2 };
    steering.settle();
    let yaw: number = steering.advance(0, walking, OPTIONS, false, dt);
    assert.ok(yaw < 0 && yaw > -7 * dt);
    for (let i: number = 0; i < Math.ceil(fps * 0.1); i++) {
      const next: number = steering.advance(yaw, walking, OPTIONS, false, dt);
      assert.ok(next <= yaw && next >= walking.facing && next - yaw > -12 * dt);
      yaw = next;
    }
    steering.attack(0.14);
    assert.equal(steering.advance(yaw, STRIKE, OPTIONS, false, 0.14), STRIKE.facing);
  }
});
