import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Vector3 } from 'three';
import { must } from '../../test/support.ts';
import { createBladeContact } from './blade-contact.ts';
import { BLADE_PATH, type BladeFrame, type BladePath } from './blade-path.ts';
import type { Blade } from './blade-sampler.ts';

function sample(_: unknown, i: number): BladeFrame {
  const time: number = i / BLADE_PATH.segments;
  return { time, tip: new Vector3(time, 1.2, 0), hilt: new Vector3(time, 0.3, 0) };
}

void test('the moving edge follows the posed sword in root space without dragging earlier samples along', (): void => {
  const rig = new Group();
  const holder = new Group();
  rig.add(holder);
  rig.scale.setScalar(1.38);
  rig.position.set(0.9, -0.4, 2);
  const blade: Blade = { holder, tip: new Vector3(0, 1.2, 0), hilt: new Vector3(0, 0.3, 0), size: 1 };
  const path: BladePath = { frames: Array.from({ length: BLADE_PATH.segments + 1 }, sample), from: 0, to: 1 };
  const fit = createBladeContact();
  fit.begin(path, blade);
  let saved: Vector3 | null = null;
  for (const head of [0, 0.31, 0.312, 0.529, 0.77, 1]) {
    rig.rotation.y = head * 2.8;
    holder.rotation.z = head * 0.5;
    holder.position.set(head, head * 0.12, 0.07);
    rig.updateMatrixWorld();
    const frames = fit.follow(rig.matrixWorld, head);
    const at: number = head * BLADE_PATH.segments;
    const current = must(frames[Math.floor(at)], 'strip');
    const next = must(frames[Math.ceil(at)], 'next strip');
    for (const key of ['tip', 'hilt'] as const) {
      const actual = new Vector3().lerpVectors(current[key], next[key], at % 1).applyMatrix4(rig.matrixWorld);
      assert.ok(actual.distanceTo(blade[key].clone().applyMatrix4(holder.matrixWorld)) < 1e-6);
    }
    const first = must(frames[5], 'early sample').tip;
    if (head === 0) continue;
    if (saved === null) saved = new Vector3().copy(first);
    else assert.ok(saved.distanceTo(first) < 1e-6);
    assert.equal(must(path.frames[5], 'cached').tip.z, 0);
  }
  fit.begin(path, blade);
  assert.equal(must(fit.follow(rig.matrixWorld, 0.1)[10], 'fresh').tip.z, 0);
});

void test('a half turn between rendered frames sweeps the tip around the moving hilt', (): void => {
  const root: Group = new Group();
  const holder: Group = new Group();
  root.add(holder);
  const blade: Blade = { holder, tip: new Vector3(0, 1.25, 0), hilt: new Vector3(0, 0.25, 0), size: 1 };
  const path: BladePath = { frames: Array.from({ length: BLADE_PATH.segments + 1 }, sample), from: 0, to: 1 };
  for (const angle of [Math.PI, Math.PI - 0.03, -Math.PI + 0.04]) {
    const arc = createBladeContact();
    arc.begin(path, blade);
    holder.position.x = 0;
    holder.rotation.z = 0;
    holder.scale.setScalar(1);
    arc.follow(root.matrixWorld, 0);
    holder.position.x = 1;
    holder.rotation.z = angle;
    holder.scale.setScalar(1.2);
    const frames = arc.follow(root.matrixWorld, 1);
    const prior: Vector3 = new Vector3(0, 1, 0);
    for (const [index, frame] of frames.entries()) {
      const axis: Vector3 = new Vector3().subVectors(frame.tip, frame.hilt);
      assert.ok(Math.abs(axis.length() - (1 + 0.2 * index / BLADE_PATH.segments)) < 1e-6);
      if (index > 0) assert.ok(Math.abs(prior.angleTo(axis) - Math.abs(angle) / BLADE_PATH.segments) < 1e-6);
      prior.copy(axis);
    }
    const end = must(frames.at(-1), 'last edge');
    assert.ok(blade.tip.clone().applyMatrix4(holder.matrixWorld).distanceTo(end.tip) < 1e-6);
  }
});
