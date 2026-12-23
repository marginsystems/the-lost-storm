import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D, Quaternion } from 'three';
import { Bone, Group, Vector3 } from 'three';
import type { BodyRecoil } from './body-recoil.ts';
import { blowStrength, createBodyRecoil, RECOIL } from './body-recoil.ts';

const DT: number = 1 / 60;
const HELD: number = DT * 0.05;

interface Figure {
  readonly root: Group;
  readonly head: Bone;
  readonly hips: Bone;
  readonly recoil: BodyRecoil;
}

function bone(parent: Object3D, x: number, y: number): Bone {
  const child: Bone = new Bone();
  child.position.set(x, y, 0);
  parent.add(child);
  return child;
}

function figure(yaw: number): Figure {
  const root: Group = new Group();
  root.rotation.y = yaw;
  const hips: Bone = bone(root, 0, 1);
  const low: Bone = bone(hips, 0, 0.2);
  const high: Bone = bone(low, 0, 0.2);
  const arm: Bone = bone(high, 0.2, 0);
  const head: Bone = bone(high, 0, 0.3);
  return { root, head, hips, recoil: createBodyRecoil({ chest: [low, high], head, arms: [arm] }) };
}

function headAt(body: Figure): Vector3 {
  body.root.updateMatrixWorld(true);
  return body.head.getWorldPosition(new Vector3());
}

function frame(body: Figure, dt: number): void {
  body.recoil.step(dt);
  body.recoil.apply();
}

void test('the body bends away from the blow on the frame it lands, whichever way it faces', (): void => {
  for (const yaw of [0, 1.1, Math.PI, -2]) {
    for (const [x, z] of [[1, 0], [0, 1], [-0.6, 0.8]] as const) {
      const body: Figure = figure(yaw);
      const before: Vector3 = headAt(body);
      body.recoil.strike({ x, z, strength: 1 });
      frame(body, HELD);
      const moved: Vector3 = headAt(body).sub(before);
      const along: number = moved.x * x + moved.z * z;
      const across: number = Math.abs(moved.x * z - moved.z * x);
      assert.ok(along > 0.1, `moved ${along} along the blow at yaw ${yaw}`);
      assert.ok(across < along * 0.3, `drifted ${across} across the blow`);
    }
  }
});

void test('the bent pose holds through the hit-stop, then springs back and leaves the clip pose untouched', (): void => {
  const body: Figure = figure(0.4);
  const rest: Vector3 = headAt(body);
  body.recoil.strike({ x: 1, z: 0, strength: 1 });
  frame(body, HELD);
  const struck: number = headAt(body).x - rest.x;
  for (let held: number = 0; held < 4; held += 1) frame(body, HELD);
  assert.ok(headAt(body).x - rest.x >= struck);
  let furthestBack: number = 0;
  for (let count: number = 0; count < 90; count += 1) {
    frame(body, DT);
    furthestBack = Math.min(furthestBack, headAt(body).x - rest.x);
  }
  assert.ok(furthestBack < 0, 'it swings past upright once');
  assert.ok(headAt(body).distanceTo(rest) < 1e-6);
  assert.equal(body.recoil.pitch(0), 0);
});

void test('restoring gives back the exact pose the clip wrote', (): void => {
  const body: Figure = figure(0);
  const clip: Quaternion = body.head.quaternion.clone();
  body.recoil.strike({ x: 0, z: 1, strength: 1 });
  frame(body, HELD);
  assert.ok(!body.head.quaternion.equals(clip));
  body.recoil.restore();
  assert.ok(body.head.quaternion.equals(clip));
});

void test('a second blow never pulls a bent body back toward the hero', (): void => {
  const body: Figure = figure(0);
  body.recoil.strike({ x: 1, z: 0, strength: 1.2 });
  for (let count: number = 0; count < 3; count += 1) frame(body, DT);
  const bent: number = headAt(body).x;
  body.recoil.strike({ x: 1, z: 0, strength: 0.5 });
  frame(body, HELD);
  assert.ok(headAt(body).x >= bent - 0.01);
});

void test('a body taken back from the pool stands straight', (): void => {
  const body: Figure = figure(0);
  const rest: Vector3 = headAt(body);
  body.recoil.strike({ x: 1, z: 0, strength: 1 });
  frame(body, HELD);
  body.recoil.reset();
  frame(body, DT);
  assert.ok(headAt(body).distanceTo(rest) < 1e-9);
});

void test('a harder blow bends further, a scratch still shows, and nothing passes the limit', (): void => {
  const scratch: number = blowStrength(1, 1000, false, 0);
  const solid: number = blowStrength(150, 1000, false, 2);
  assert.ok(scratch >= RECOIL.least);
  assert.ok(solid > scratch);
  assert.ok(blowStrength(150, 1000, true, 2) > solid);
  assert.equal(blowStrength(9999, 10, true, 50), RECOIL.most);
});
