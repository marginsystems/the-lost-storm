import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Quaternion, Vector3 } from 'three';
import { Bone, Group, PropertyBinding } from 'three';
import { must } from '../../test/support.ts';
import type { MageSecondaryMotion } from './mage-secondary-motion.ts';
import { createMageSecondaryMotion } from './mage-secondary-motion.ts';

const STEP: number = 1 / 60;
const RUN: number = 5.1;

interface Fixture {
  readonly motion: MageSecondaryMotion;
  readonly scalp: Bone;
  readonly hairRoot: Bone;
  readonly hairMiddle: Bone;
  readonly hairTip: Bone;
  readonly panelRoot: Bone;
  readonly panelTip: Bone;
  readonly torso: readonly Bone[];
}

function fixture(): Fixture {
  const armature: Group = new Group();
  const add = (name: string, x: number, y: number, z: number): Bone => {
    const bone: Bone = new Bone();
    bone.name = PropertyBinding.sanitizeNodeName(name);
    bone.position.set(x, y, z);
    armature.add(bone);
    return bone;
  };
  const scalp: Bone = add('DEF-hair.root', 0, 1.44, -0.07);
  const hair: Bone[] = Array.from({ length: 6 }, (_: unknown, index: number): Bone =>
    add(`DEF-hair_strand.a.00${index + 1}`, 0.09, 1.4 - index * 0.08, -0.13));
  const panel: Bone[] = Array.from({ length: 5 }, (_: unknown, index: number): Bone =>
    add(`DEF-skirt_back_chain_a.l.00${index + 1}`, -0.12, 0.86 - index * 0.14, -0.1));
  const torso: Bone[] = ['DEF-breast.L', 'DEF-breast.L.001', 'DEF-breast.R', 'DEF-breast.R.001']
    .map((name: string, index: number): Bone => add(name, index < 2 ? 0.04 : -0.04, 1.17, 0.06));
  return {
    motion: must(createMageSecondaryMotion(armature), 'Mage motion'),
    scalp,
    hairRoot: must(hair[0], 'hair root'),
    hairMiddle: must(hair[2], 'hair middle'),
    hairTip: must(hair.at(-1), 'hair tip'),
    panelRoot: must(panel[0], 'panel root'),
    panelTip: must(panel.at(-1), 'panel tip'),
    torso,
  };
}

function pose(bone: Bone): readonly [Vector3, Quaternion] {
  return [bone.position.clone(), bone.quaternion.clone()];
}

void test('Mage motion starts off and restores each authored pose while following rigid sibling groups', (): void => {
  const { motion, scalp, hairRoot, hairMiddle, hairTip, panelRoot, panelTip } = fixture();
  const pins: readonly Bone[] = [scalp, hairRoot, panelRoot];
  const pinned: readonly (readonly [Vector3, Quaternion])[] = pins.map(pose);
  const hairBefore: readonly [Vector3, Quaternion] = pose(hairTip);
  const panelBefore: readonly [Vector3, Quaternion] = pose(panelTip);
  const separation: number = hairMiddle.position.distanceTo(hairTip.position);
  motion.step(STEP, RUN, 0.2);
  assert.deepEqual(pose(hairTip), hairBefore);
  assert.deepEqual(pose(panelTip), panelBefore);
  motion.setEnabled(true);
  for (let frame = 0; frame < 30; frame += 1) motion.step(STEP, RUN, 0.2);

  assert.deepEqual(pins.map(pose), pinned);
  assert.ok(hairTip.position.distanceTo(hairBefore[0]) > 0.01);
  assert.ok(panelTip.position.distanceTo(panelBefore[0]) > 0.01);
  assert.ok(Math.abs(hairMiddle.position.distanceTo(hairTip.position) - separation) < 1e-12);
  assert.ok(hairTip.quaternion.angleTo(hairBefore[1]) <= 3 * Math.PI / 180 + 1e-8);
  assert.ok(panelTip.quaternion.angleTo(panelBefore[1]) <= 2 * Math.PI / 180 + 1e-8);
  motion.restore();
  assert.deepEqual(pose(hairTip), hairBefore);
  assert.deepEqual(pose(panelTip), panelBefore);

  hairTip.position.x += 0.1;
  hairTip.rotateX(0.1);
  const nextNativePose: readonly [Vector3, Quaternion] = pose(hairTip);
  motion.step(STEP, RUN, -0.2);
  assert.notDeepEqual(pose(hairTip), nextNativePose);
  motion.setEnabled(false);
  assert.deepEqual(pose(hairTip), nextNativePose);
  motion.step(STEP, RUN, 0.2);
  assert.deepEqual(pose(hairTip), nextNativePose);
});

void test('Mage motion uses matching subdivisions at 30, 60 and 120 fps and clears on reduced motion or pause', (): void => {
  const results: Vector3[] = [];
  for (const fps of [30, 60, 120]) {
    const { motion, hairTip } = fixture();
    const original: readonly [Vector3, Quaternion] = pose(hairTip);
    motion.setEnabled(true);
    for (let frame = 0; frame < fps / 2; frame += 1) motion.step(1 / fps, RUN, 3 / fps);
    results.push(hairTip.position.clone());
    motion.step(1 / fps, RUN, 0.1, true);
    assert.deepEqual(pose(hairTip), original);
    motion.step(1 / fps, 0, 0);
    assert.deepEqual(pose(hairTip), original);
    motion.step(1 / fps, RUN, 0.1);
    assert.notDeepEqual(pose(hairTip), original);
    motion.step(2, RUN, 0.1);
    assert.deepEqual(pose(hairTip), original);
    motion.step(1 / fps, RUN, 0.1);
    motion.step(1 / fps, RUN, null);
    assert.deepEqual(pose(hairTip), original);
  }
  const first: Vector3 = must(results[0], 'first sample');
  for (const point of results) assert.ok(point.distanceTo(first) < 1e-10);
});

void test('torso follow-through is a shared bounded translation and leaves idle untouched', (): void => {
  const { motion, panelRoot, torso } = fixture();
  const original: readonly (readonly [Vector3, Quaternion])[] = torso.map(pose);
  motion.setEnabled(true);
  motion.step(STEP, 0, 0);
  panelRoot.position.y += 0.02;
  motion.step(STEP, 0, 0);
  assert.deepEqual(torso.map(pose), original);

  let moved: boolean = false;
  for (let frame = 0; frame < 14; frame += 1) {
    panelRoot.position.y += 0.02;
    motion.step(STEP, RUN, 0);
    const delta: number = must(torso[0], 'first torso bone').position.y - must(original[0], 'first torso pose')[0].y;
    moved ||= Math.abs(delta) > 0.0001;
    assert.ok(Math.abs(delta) <= 0.0012 + 1e-12);
    for (const [index, bone] of torso.entries()) {
      const [position, rotation] = must(original[index], 'authored pose');
      assert.equal(bone.position.x, position.x);
      assert.equal(bone.position.z, position.z);
      assert.ok(Math.abs(bone.position.y - position.y - delta) < 1e-12);
      assert.ok(bone.quaternion.equals(rotation));
    }
  }
  assert.ok(moved);
  motion.step(STEP, 0, 0);
  assert.deepEqual(torso.map(pose), original);
});
