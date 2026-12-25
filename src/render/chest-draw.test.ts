import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Object3D, Quaternion, Vector3 } from 'three';
import { angleBetween } from '../../sim/world/movement.ts';
import { must } from '../../test/support.ts';
import { CHEST_DRAW, type ChestDraw, type ChestPull, coilOf, createChestDraw, shoulderTurn } from './chest-draw.ts';

const FACINGS: readonly number[] = [0, 1.2, 2.8, -2.1];
const ARCH: number = 0.3;
const COIL: number = 0.35;
const STILL: ChestPull = { arch: 0, coil: 0, dip: 0 };

interface Body {
  readonly root: Group;
  readonly spine: readonly Object3D[];
  readonly head: Object3D;
  readonly arms: readonly [Object3D, Object3D];
  readonly draw: ChestDraw;
}

function joint(parent: Object3D, x: number, y: number): Object3D {
  const bone: Object3D = new Object3D();
  bone.position.set(x, y, 0);
  parent.add(bone);
  return bone;
}

function body(facing: number, clipTwist: number): Body {
  const root: Group = new Group();
  root.rotation.y = facing;
  const low: Object3D = joint(root, 0, 1);
  const high: Object3D = joint(low, 0, 0.3);
  high.rotation.y = clipTwist;
  const head: Object3D = joint(high, 0, 0.3);
  const arms: readonly [Object3D, Object3D] = [joint(high, 0.2, 0.2), joint(high, -0.2, 0.2)];
  const spine: readonly Object3D[] = [low, high];
  return { root, spine, head, arms, draw: createChestDraw({ chest: spine, head, arms }) };
}

function shoulders({ root, arms: [left, right] }: Body, facing: number): number {
  root.updateMatrixWorld(true);
  return shoulderTurn(left.getWorldPosition(new Vector3()), right.getWorldPosition(new Vector3()), facing);
}

function aheadOf(bone: Object3D): Vector3 {
  return new Vector3(0, 0, 1).applyQuaternion(bone.getWorldQuaternion(new Quaternion()));
}

function facingOf(bone: Object3D): number {
  const { x, z }: Vector3 = aheadOf(bone);
  return Math.atan2(x, z);
}

void test('the shoulders are drawn further the way the clip turns them, to either side and whichever way the body faces', (): void => {
  for (const facing of FACINGS) {
    for (const clipTwist of [-0.25, 0.25]) {
      const one: Body = body(facing, clipTwist);
      assert.ok(Math.abs(shoulders(one, facing) - clipTwist) < 1e-6);
      one.draw.apply(facing, { ...STILL, coil: COIL });
      assert.ok(Math.abs(shoulders(one, facing) - clipTwist * (1 + CHEST_DRAW.follow)) < 1e-6, `${facing} ${clipTwist}`);
    }
  }
});

void test('a clip that turns the shoulders far is not wound past the limit, and one that does not turn them is left alone', (): void => {
  assert.equal(coilOf(2, COIL), COIL);
  assert.equal(coilOf(-2, COIL), -COIL);
  const one: Body = body(0.7, 0);
  one.draw.apply(0.7, { ...STILL, coil: COIL });
  assert.ok(Math.abs(shoulders(one, 0.7)) < 1e-6);
});

void test('the chest bends back from the hero and the head goes on looking ahead', (): void => {
  for (const facing of FACINGS) {
    const one: Body = body(facing, -0.25);
    one.root.updateMatrixWorld(true);
    const before: Vector3 = one.head.getWorldPosition(new Vector3());
    const looked: number = facingOf(one.head);
    one.draw.apply(facing, { arch: ARCH, coil: COIL, dip: 0 });
    one.root.updateMatrixWorld(true);
    const moved: Vector3 = one.head.getWorldPosition(new Vector3()).sub(before);
    assert.ok(moved.x * Math.sin(facing) + moved.z * Math.cos(facing) < -0.03, `${facing}`);
    assert.ok(aheadOf(must(one.spine.at(-1), 'chest')).y > ARCH * 0.8);
    assert.ok(aheadOf(one.head).y < ARCH * 0.3);
    assert.ok(Math.abs(angleBetween(looked, facingOf(one.head))) < 0.05);
  }
});

void test('a pull the other way throws the chest forward', (): void => {
  const one: Body = body(0, 0);
  one.draw.apply(0, { arch: -ARCH, coil: 0, dip: 0 });
  one.root.updateMatrixWorld(true);
  assert.ok(aheadOf(must(one.spine.at(-1), 'chest')).y < -ARCH * 0.8);
});

void test('every joint is back in its clip pose once it is let go, and letting go twice changes nothing', (): void => {
  const one: Body = body(0.4, 0.3);
  const bones: readonly Object3D[] = [...one.spine, one.head];
  const clip: readonly Quaternion[] = bones.map(({ quaternion }: Object3D): Quaternion => quaternion.clone());
  one.draw.apply(0.4, { arch: ARCH, coil: COIL, dip: 0.2 });
  assert.ok(bones.every(({ quaternion }: Object3D, index: number): boolean => quaternion.angleTo(must(clip[index], 'clip pose')) > 0.01));
  one.draw.restore();
  one.draw.restore();
  assert.deepEqual(bones.map(({ quaternion }: Object3D): number[] => quaternion.toArray()), clip.map((quaternion: Quaternion): number[] => quaternion.toArray()));
});

void test('a beast with a head and no chest to bend only dips its head', (): void => {
  const root: Group = new Group();
  const head: Object3D = joint(root, 0, 1);
  createChestDraw({ chest: [], head, arms: [] }).apply(0, { arch: ARCH, coil: COIL, dip: 0.2 });
  assert.ok(Math.abs(head.rotation.x - 0.2) < 1e-9);
  assert.equal(head.rotation.y, 0);
});
