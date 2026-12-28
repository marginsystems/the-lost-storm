import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, Group, Quaternion, Vector3, type Object3D } from 'three';
import { must } from '../../test/support.ts';
import { createStrikePose, type StrikePose } from './strike-pose.ts';

interface Duelist {
  readonly pose: StrikePose;
  readonly pelvis: Bone;
  readonly chest: Bone;
  readonly weapon: Bone;
  readonly feet: readonly Bone[];
}

const HEADING: number = -1.3;
const SCALE: number = 1.38;

function joint(parent: Object3D, name: string, x: number, y: number, z: number): Bone {
  const bone: Bone = new Bone();
  bone.name = name;
  bone.position.set(x, y, z);
  parent.add(bone);
  return bone;
}

function fighter(): Duelist {
  const root: Group = new Group();
  root.scale.setScalar(SCALE);
  root.rotation.y = HEADING;
  const pelvis: Bone = joint(root, 'pelvis', 0, 1, 0);
  const chest: Bone = joint(pelvis, 'spine_03', 0, 0.5, 0);
  const head: Bone = joint(chest, 'Head', 0, 0.32, 0);
  const hand: Bone = joint(joint(chest, 'lowerarm_r', -0.28, 0, 0.24), 'hand_r', 0, 0, 0.27);
  const weapon: Bone = joint(hand, 'sword', 0, 0, 1);
  const arm: Bone = joint(chest, 'upperarm_l', 0.28, 0, 0);
  const feet: Bone[] = ['l', 'r'].map((side: string): Bone => {
    const thigh: Bone = joint(pelvis, 'thigh_' + side, side === 'l' ? 0.18 : -0.18, 0, 0);
    const knee: Bone = joint(thigh, 'calf_' + side, 0, -0.5, 0.12);
    return joint(knee, 'foot_' + side, 0, -0.5, -0.12);
  });
  const pose: StrikePose = must(createStrikePose({ hips: pelvis, head, neck: undefined, chest: [chest], upperChest: chest, arms: [arm] }, SCALE, 0), 'blade pose');
  return { pose, chest, weapon, feet, pelvis };
}

function position(bone: Bone): Vector3 {
  return bone.getWorldPosition(new Vector3());
}

void test('successive rising and returning cuts twist in opposite directions, holding both feet and the contact socket', (): void => {
  for (const fps of [30, 60, 120]) {
    const { pose, chest, weapon, feet } = fighter();
    const contact: Vector3 = position(weapon);
    const stance: Vector3[] = feet.map(position);
    const grip: Vector3 = weapon.position.clone();
    for (const [clip, sign] of [['Sword_Combo_A', -1], ['Sword_Combo_B', 1]] as const) {
      pose.start(clip, 0.2, 0.3, false);
      for (let i: number = 1; i <= fps / 5; i++) {
        pose.restore();
        pose.apply(1 / fps, HEADING, undefined, true, true);
        for (const [index, foot] of feet.entries()) assert.ok(position(foot).distanceTo(must(stance[index], 'planted foot')) < 1e-6);
        if (i === fps / 10) assert.ok(chest.rotation.y * sign > 0.15);
        assert.ok(weapon.position.equals(grip));
      }
      assert.ok(position(weapon).distanceTo(contact) < 1e-6);
      pose.restore();
      pose.apply(0.08, HEADING, undefined, true, true);
      assert.ok(chest.rotation.y * sign < -0.1);
      const carried: Vector3 = position(weapon);
      pose.restore();
      pose.start('Sword_Combo_C', 0.24, 0.3, false);
      pose.apply(0, HEADING, undefined, true, true);
      assert.ok(position(weapon).distanceTo(carried) < 1e-6);
      pose.restore();
    }
  }
});

void test('a leaping slam coils before travel, leaves the floor, meets the marker and absorbs the landing', (): void => {
  const { pose, weapon, pelvis, feet } = fighter();
  const contact: Vector3 = position(weapon);
  pose.start('Sword_Slam_Charged', 1.87, 0.9, true);
  pose.apply(1.11, HEADING, -0.09, true, true);
  assert.ok(pelvis.position.y < 0.91);
  for (const foot of feet) assert.ok(Math.abs(position(foot).y) < 1e-6);
  pose.restore();
  pose.apply(0.41, HEADING, 0.5, true, true);
  for (const foot of feet) assert.ok(position(foot).y > 0.3);
  const left: Bone = must(feet[0], 'leading foot');
  const right: Bone = must(feet[1], 'trailing foot');
  const along: Vector3 = new Vector3(Math.sin(HEADING), 0, Math.cos(HEADING));
  assert.ok(position(right).y > position(left).y + 0.05);
  assert.ok(position(left).sub(position(right)).dot(along) > 0.32);
  pose.restore();
  for (const foot of feet) assert.ok(Math.abs(position(foot).y) < 1e-6);
  pose.apply(0.35, HEADING, undefined, true, true);
  assert.ok(position(weapon).distanceTo(contact) < 1e-6);
  pose.restore();
  pose.apply(0.1, HEADING, undefined, true, true);
  assert.ok(pelvis.position.y < 0.94);
  for (const foot of feet) assert.ok(Math.abs(position(foot).y) < 1e-6);
  pose.reset();
  assert.ok(position(weapon).distanceTo(contact) < 1e-6);
});

void test('the charging swordsman kicks off, tucks and reaches through the descent without shifting contact', (): void => {
  const { pose, pelvis, feet, weapon } = fighter();
  const front: Bone = must(feet[0], 'front');
  const rear: Bone = must(feet[1], 'rear');
  const contact: Vector3 = position(weapon);
  const along = new Vector3(Math.sin(HEADING), 0, Math.cos(HEADING));
  const spread = (): number => position(front).sub(position(rear)).dot(along);
  pose.start('Sword_Slam_Charged', 1.87, 0.9, true);
  pose.apply(1.324, HEADING, 0.22, true, true);
  const launch: number = spread();
  const lift: number = pelvis.position.y;
  pose.restore();
  pose.apply(0.175, HEADING, 0.47, true, true);
  const tuck: number = spread();
  assert.ok(tuck > launch + 0.55);
  assert.ok(pelvis.position.y > lift + 0.12);
  pose.restore();
  pose.apply(0.175, HEADING, 0.72, true, true);
  assert.ok(spread() < tuck - 0.55);
  pose.restore();
  pose.apply(0.196, HEADING, undefined, true, true);
  assert.ok(position(weapon).distanceTo(contact) < 1e-6);
  for (const foot of feet) assert.ok(Math.abs(position(foot).y) < 1e-6);
});

void test('a long enemy sweep draws under the guard and leaves the authored release unchanged', (): void => {
  for (const hz of [30, 60, 120]) {
    const long = fighter();
    const quick = fighter();
    long.pose.start('Sword_Sweep', 1.2, 0.6, true);
    quick.pose.start('Sword_Sweep', 0.4, 0.6, true);
    for (let frame: number = 1; frame <= hz; frame++) {
      for (const [body, time] of [[long, 1.2], [quick, 0.4]] as const) {
        body.pose.restore();
        body.pose.apply(time / hz, HEADING, undefined, true, true);
      }
      if (frame / hz >= 0.2 && frame / hz <= 0.3) assert.ok(position(long.weapon).y < position(quick.weapon).y - 0.45);
      if (frame / hz >= 0.6) assert.ok(position(long.weapon).distanceTo(position(quick.weapon)) < 1e-6);
    }
    long.pose.reset();
    quick.pose.reset();
    assert.ok(position(long.weapon).distanceTo(position(quick.weapon)) < 1e-6);
  }
});

void test('the sweeping guard turns toward a sidestep, commits before impact and releases its twist', (): void => {
  for (const hz of [30, 60, 120]) {
    const { pose, chest, feet } = fighter();
    const planted = feet.map(position);
    pose.start('Sword_Sweep', 1.2, 0.6, true);
    for (let i: number = 1; i <= hz * 1.2; ++i) {
      pose.restore();
      pose.apply(1 / hz, HEADING, undefined, true, true, true, i / hz > 1.12 ? 0.5 : -0.5);
    }
    assert.ok(chest.rotation.y < -0.39 && chest.rotation.y > -0.43);
    for (const [i, foot] of feet.entries()) assert.ok(position(foot).distanceTo(must(planted[i], 'planted foot')) < 1e-6);
    pose.restore();
    pose.apply(0.35, HEADING, undefined, true, true, true, -0.5);
    assert.ok(chest.quaternion.equals(new Quaternion()));
    pose.reset();
  }
});

void test('reduced motion, interruptions and a reused body all release the authored skeleton', (): void => {
  const { pose, chest, weapon } = fighter();
  const rest: Vector3 = position(weapon);
  for (const [enabled, playing] of [[false, true], [true, false]] as const) {
    pose.start('Sword_Sweep', 1.2, 0.6, true);
    pose.apply(0.54, HEADING, undefined, true, true);
    assert.ok(position(weapon).distanceTo(rest) > 0.2);
    pose.restore();
    pose.apply(0.1, HEADING, undefined, enabled, playing);
    pose.apply(0.1, HEADING, undefined, true, true);
    assert.ok(chest.quaternion.equals(new Quaternion()));
    assert.ok(position(weapon).distanceTo(rest) < 1e-6);
  }
});
