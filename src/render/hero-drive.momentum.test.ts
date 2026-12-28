import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, Group, type Quaternion } from 'three';
import { createHeroDrive } from './hero-drive.ts';

const WINDUP: number = 0.14;
const FRAME: number = 1 / 30;
const EPSILON: number = 1e-6;

void test('the torso lets spin momentum pass into a new cut before it loads the opposite shoulder', (): void => {
  const upperChest = new Bone();
  new Group().add(upperChest);
  const drive = createHeroDrive({ upperChest, head: undefined });
  const rest: Quaternion = upperChest.quaternion.clone();
  drive.start('attack', WINDUP, 0.2, true);
  drive.step(FRAME, 0, 0, false, true);
  assert.ok(upperChest.quaternion.angleTo(rest) < 0.003);
  drive.restore();
  drive.step(WINDUP / 2 - FRAME, 0, 0, false, true);
  assert.ok(upperChest.quaternion.angleTo(rest) > 0.05);
  drive.restore();
  drive.step(WINDUP / 2, 0, 0, false, true);
  assert.ok(upperChest.quaternion.angleTo(rest) < EPSILON);
});
