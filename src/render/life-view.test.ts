import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { InstancedMesh, Material } from 'three';
import { must } from '../../test/support.ts';
import { LIFE } from './life-data.ts';
import type { LifeGroup } from './life-kinds.ts';
import { LIFE_MOTION } from './life-motion.ts';
import type { LifeView } from './life-view.ts';
import { createLifeView } from './life-view.ts';

const FRAME: number = 1 / 60;
const BEETLES: LifeGroup = { kind: 'beetle', x: 0, y: 0, z: 0, count: 3, spread: 1, habit: 'perch' };
const MOTHS: LifeGroup = { kind: 'moth', x: 0, y: 1, z: 0, count: 2, spread: 1, habit: 'perch' };
const CROW: LifeGroup = { kind: 'crow', x: 0, y: 4, z: 0, count: 1, spread: 1, habit: 'perch' };

function level(): number {
  return 0;
}

void test('creatures asleep out of view are not drawn, and come back when the hero is near', (): void => {
  const life: LifeView = createLifeView(LIFE, [BEETLES], 1);
  const herd: Object3D = must(life.group.children[0], 'the beetles');
  life.update(0, FRAME, { x: LIFE_MOTION.sleepBeyond * 2, z: 0 }, level, []);
  assert.equal(herd.visible, false);
  life.update(FRAME, FRAME, { x: 5, z: 0 }, level, []);
  assert.equal(herd.visible, true);
  life.dispose();
});

void test('a bird is drawn wherever the hero stands', (): void => {
  const life: LifeView = createLifeView(LIFE, [CROW], 1);
  life.update(0, FRAME, { x: LIFE_MOTION.sleepBeyond * 2, z: 0 }, level, []);
  assert.equal(must(life.group.children[0], 'the crow').visible, true);
  life.dispose();
});

void test('moth wings are drawn once a frame, not once for each side', (): void => {
  const life: LifeView = createLifeView(LIFE, [MOTHS], 1);
  const wings: Object3D = must(life.group.children[0], 'the moths');
  assert.ok(wings instanceof InstancedMesh);
  const material: unknown = wings.material;
  assert.ok(material instanceof Material);
  assert.equal(material.transparent, true);
  assert.equal(material.forceSinglePass, true);
  life.dispose();
});
