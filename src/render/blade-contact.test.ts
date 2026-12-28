import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Vector3 } from 'three';
import { must } from '../../test/support.ts';
import { createBladeContact } from './blade-contact.ts';
import { BLADE_PATH, type BladeFrame, type BladePath } from './blade-path.ts';

void test('the trail follows the live blade relative to the actor while earlier steel stays on its arc', (): void => {
  const root: Group = new Group();
  const hand: Group = new Group();
  root.add(hand);
  root.position.set(4, 1, 6);
  root.rotation.y = 1.08;
  root.scale.setScalar(1.2);
  root.updateMatrixWorld(true);
  const tip: Vector3 = new Vector3(0, 1, 0);
  const hilt: Vector3 = new Vector3(0, 0.2, 0);
  const frames: BladeFrame[] = Array.from({ length: BLADE_PATH.segments + 1 }, (_, i: number): BladeFrame => ({ time: i / BLADE_PATH.segments, tip, hilt }));
  const path: BladePath = { frames, from: 0, to: 1 };
  const contact = createBladeContact();
  const blade = { holder: hand, size: 1, tip, hilt };
  contact.begin(path, blade);
  hand.rotation.z = Math.PI / 2;
  const first: BladeFrame = must(contact.follow(root.matrixWorld, 0.5)[BLADE_PATH.segments / 2], 'first contact');
  assert.ok(Math.abs(first.tip.x + 1) < 1e-6);
  assert.ok(Math.abs(first.hilt.x + 0.2) < 1e-6);
  hand.rotation.z = 0;
  const end: BladeFrame = must(contact.follow(root.matrixWorld, 1)[BLADE_PATH.segments], 'recovery');
  assert.ok(Math.abs(end.tip.y - 1) < 1e-6);
  assert.ok(Math.abs(first.tip.x + 1) < 1e-6);
  assert.equal(tip.x, 0);
  contact.begin(path, blade);
  assert.equal(first.tip.x, 0);
});

void test('the last windup pose starts the visible arc even when the live guard differs from the sampled clip', (): void => {
  const grip: Group = new Group();
  const root: Group = new Group();
  root.add(grip);
  const tip: Vector3 = new Vector3(0, 1, 0);
  const hilt: Vector3 = new Vector3(0, 0.2, 0);
  const frames: BladeFrame[] = Array.from({ length: BLADE_PATH.segments + 1 }, (_, i: number): BladeFrame => ({
    time: i / BLADE_PATH.segments,
    tip: { x: 2.5, y: 0, z: -4 },
    hilt: { x: 2, y: 0, z: -4 },
  }));
  const path: BladePath = { frames, from: 0, to: 1 };
  const contact = createBladeContact();
  contact.begin(path, { holder: grip, tip, hilt, size: 1 });
  grip.position.set(-1, 0, 0);
  contact.follow(root.matrixWorld, 0);
  grip.position.set(0.5, 0, 0);
  contact.follow(root.matrixWorld, 0);
  grip.rotation.z = -Math.PI / 2;
  const at: number = 0.412;
  const traced: readonly BladeFrame[] = contact.follow(root.matrixWorld, at);
  const begin: BladeFrame = must(traced[0], 'start of the live swing');
  assert.deepEqual([begin.tip.x, begin.tip.y, begin.tip.z], [0.5, 1, 0]);
  for (const frame of traced.slice(0, Math.ceil(at * BLADE_PATH.segments) + 1)) {
    assert.ok(frame.tip.x >= 0.5 && frame.tip.x <= 1.5);
    assert.equal(frame.tip.z, 0);
    assert.ok(Math.abs(new Vector3().copy(frame.tip).distanceTo(frame.hilt) - 0.8) < 1e-6);
  }
  for (const index of [Math.floor(at * BLADE_PATH.segments), Math.ceil(at * BLADE_PATH.segments)]) {
    const frame: BladeFrame = must(traced[index], 'fractional head');
    assert.ok(Math.abs(frame.tip.x - 1.5) < 1e-6 && Math.abs(frame.tip.y) < 1e-6);
  }
  grip.rotation.z = 0;
  grip.position.z = 0.35;
  const last: BladeFrame = must(contact.follow(root.matrixWorld, 1)[BLADE_PATH.segments], 'end of the swing');
  assert.equal(last.tip.z, 0.35);
  assert.equal(begin.tip.z, 0);
  assert.equal(frames[0]?.tip.z, -4);
  assert.equal(contact.follow(root.matrixWorld, 0)[0]?.tip.z, 0);
  contact.begin(path, { holder: grip, tip, hilt, size: 1 });
  assert.equal(contact.follow(root.matrixWorld, 0.52)[0]?.tip.z, 0.35);
});
