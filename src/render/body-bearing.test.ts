import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, Group, Quaternion, Vector3 } from 'three';
import type { ActorPose } from './actor-pose.ts';
import type { BodyBearing } from './body-bearing.ts';
import { bearingShare, BODY_BEARING, createBodyBearing } from './body-bearing.ts';

const FRAME: number = 1 / 60;

interface Dummy {
  readonly root: Group;
  readonly pelvis: Bone;
  readonly chest: Bone;
  readonly head: Bone;
  readonly arms: readonly Bone[];
}

function joint(parent: Group | Bone, x: number, y: number): Bone {
  const bone: Bone = new Bone();
  bone.position.set(x, y, 0);
  parent.add(bone);
  return bone;
}

function dummy(): Dummy {
  const root: Group = new Group();
  const pelvis: Bone = joint(root, 0, 1);
  pelvis.rotation.set(0.3, 1.1, -0.2);
  const chest: Bone = joint(pelvis, 0, 0.3);
  return { root, pelvis, chest, head: joint(chest, 0, 0.3), arms: [joint(chest, 0.2, 0.2), joint(chest, -0.2, 0.2)] };
}

function rolling(from: number): () => number {
  let at: number = from;
  return (): number => {
    at = (at + 0.381966) % 1;
    return at;
  };
}

function borneBy({ root, chest, head, arms }: Dummy, from: number, full: boolean = false): BodyBearing {
  return createBodyBearing(root, { chest: [chest], head, arms }, (): boolean => full, rolling(from));
}

function stand(own: BodyBearing, frames: number, share: number = 1, moving: boolean = true): void {
  for (let frame: number = 0; frame < frames; frame += 1) {
    own.restore();
    own.step(FRAME, share, moving);
  }
}

function pose(over: Partial<ActorPose> = {}): ActorPose {
  return { pos: { x: 0, z: 0 }, facing: 0, motion: 'still', gait: 0, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0, ...over };
}

void test('two copies of one enemy hold their chest, head and arms differently, over the same hips', (): void => {
  const one: Dummy = dummy();
  const two: Dummy = dummy();
  stand(borneBy(one, 0.1), 90);
  stand(borneBy(two, 0.7), 90);
  assert.ok(one.chest.quaternion.angleTo(two.chest.quaternion) > 0.05);
  assert.ok(one.head.quaternion.angleTo(two.head.quaternion) > 0.05);
  assert.ok(one.pelvis.quaternion.equals(two.pelvis.quaternion));
});

void test('the pose the clip left is put back before the next frame, to the last digit', (): void => {
  const body: Dummy = dummy();
  const clip: readonly Quaternion[] = [body.chest, body.head, ...body.arms].map((bone: Bone): Quaternion => bone.quaternion.clone());
  const own: BodyBearing = borneBy(body, 0.3);
  stand(own, 40);
  assert.ok(!body.chest.quaternion.equals(clip[0] ?? new Quaternion()));
  own.restore();
  for (const [index, bone] of [body.chest, body.head, ...body.arms].entries()) assert.deepEqual(bone.quaternion.toArray(), clip[index]?.toArray());
});

void test('a waiting body is never quite still, and never jumps', (): void => {
  const body: Dummy = dummy();
  const own: BodyBearing = borneBy(body, 0.2);
  stand(own, 60);
  const first: Quaternion = body.head.quaternion.clone();
  const last: Quaternion = first.clone();
  let furthest: number = 0;
  let fastest: number = 0;
  for (let frame: number = 0; frame < 720; frame += 1) {
    stand(own, 1);
    furthest = Math.max(furthest, body.head.quaternion.angleTo(first));
    fastest = Math.max(fastest, body.head.quaternion.angleTo(last));
    last.copy(body.head.quaternion);
  }
  assert.ok(furthest > 0.08, String(furthest));
  assert.ok(fastest < 0.09, String(fastest));
});

void test('with less motion asked for, the posture stays and the swaying stops', (): void => {
  const body: Dummy = dummy();
  const own: BodyBearing = borneBy(body, 0.2);
  stand(own, 120, 1, false);
  const held: Quaternion = body.chest.quaternion.clone();
  stand(own, 120, 1, false);
  assert.ok(body.chest.quaternion.angleTo(held) < 0.001);
  assert.ok(held.angleTo(new Quaternion()) > 0.01);
});

void test('hands on a weapon stay on it', (): void => {
  const body: Dummy = dummy();
  stand(borneBy(body, 0.2, true), 60, 1, false);
  const breath: number = BODY_BEARING.breath + 0.002;
  for (const arm of body.arms) assert.ok(arm.quaternion.angleTo(new Quaternion()) <= breath);
});

void test('both arms hang away from the body, never through it', (): void => {
  const outward: number = BODY_BEARING.arms.roll[0] + BODY_BEARING.arms.roll[1];
  assert.ok(outward > 0);
  const body: Dummy = dummy();
  body.pelvis.rotation.set(0, 0, 0);
  const most: () => number = (): number => 0.999;
  stand(createBodyBearing(body.root, { chest: [], head: undefined, arms: body.arms }, (): boolean => false, most), 60, 1, false);
  const [left, right]: readonly Vector3[] = body.arms.map((arm: Bone): Vector3 => new Vector3(0, -1, 0).applyQuaternion(arm.quaternion));
  assert.ok((left?.x ?? 0) > 0 && (right?.x ?? 0) < 0);
});

void test('the dead, the rising, the stopped and those who move as one keep the pose they were given', (): void => {
  assert.equal(bearingShare(pose(), false), BODY_BEARING.standing);
  assert.equal(bearingShare(pose(), true), 0);
  assert.equal(bearingShare(pose({ deadTime: 0.1 }), false), 0);
  assert.equal(bearingShare(pose({ motion: 'rising' }), false), 0);
  assert.equal(bearingShare(pose({ held: true }), false), 0);
  assert.equal(bearingShare(pose({ beat: 0.4 }), false), 0);
  assert.equal(bearingShare(pose({ busy: true }), false), BODY_BEARING.acting);
  assert.equal(bearingShare(pose({ motion: 'stride' }), false), BODY_BEARING.striding);
});
