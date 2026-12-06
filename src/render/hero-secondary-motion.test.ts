import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, BufferAttribute, BufferGeometry, MeshStandardMaterial, Skeleton, SkinnedMesh, Vector3 } from 'three';
import { must } from '../../test/support.ts';
import type { HeroSecondaryMotion } from './hero-secondary-motion.ts';
import { createHeroSecondaryMotion } from './hero-secondary-motion.ts';

const STEP: number = 1 / 60;
const ROOT: number = 0;
const TIP: number = 1;
const HAIR: readonly number[] = [0.08, 1.78, -0.11, 0.10, 1.51, -0.14, 0.10, 1.59, -0.10];
const CLOTH: readonly number[] = [0.07, 1.36, 0.12, 0.18, 0.95, -0.12, 0.18, 1.12, -0.12];

function piece(points: readonly number[]): SkinnedMesh {
  const geometry: BufferGeometry = new BufferGeometry();
  const weights: Float32Array = new Float32Array(points.length / 3 * 4);
  for (let index = 0; index < weights.length; index += 4) weights[index] = 1;
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(weights.length), 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(weights, 4));
  geometry.setIndex([0, 1, 2]);
  geometry.addGroup(0, 3, 0);
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, new MeshStandardMaterial());
  mesh.bind(new Skeleton([new Bone()]));
  return mesh;
}

function at(mesh: SkinnedMesh, vertex: number): Vector3 {
  return mesh.getVertexPosition(vertex, new Vector3());
}

void test('hair tips and fabric hems move on both frames while scalp, chest, beards and helmets stay anchored', (): void => {
  for (const frame of ['man', 'woman']) {
    const motion: HeroSecondaryMotion = must(createHeroSecondaryMotion(frame, undefined), frame);
    const hair: SkinnedMesh = piece(HAIR);
    const cloth: SkinnedMesh = piece(CLOTH);
    const helm: SkinnedMesh = piece(HAIR);
    const beard: SkinnedMesh = piece(HAIR);
    const crop: SkinnedMesh = piece([0.08, 1.78, -0.11, 0.08, 1.65, -0.1, 0.08, 1.7, -0.09]);
    const scalp: Vector3 = at(hair, ROOT);
    const chest: Vector3 = at(cloth, ROOT);
    const tip: Vector3 = at(hair, TIP);
    const hem: Vector3 = at(cloth, TIP);
    motion.attach(hair, 'hair');
    motion.attach(cloth, 'chest');
    motion.attach(helm, 'head');
    motion.attach(beard, 'beard');
    motion.attach(crop, 'hair');
    for (let tick = 0; tick < 20; tick += 1) motion.step(STEP, 7.6, 0.15);
    assert.deepEqual(at(hair, ROOT), scalp);
    assert.deepEqual(at(cloth, ROOT), chest);
    assert.ok(at(hair, TIP).distanceTo(tip) > 0.008);
    assert.ok(at(cloth, TIP).distanceTo(hem) > 0.003);
    assert.equal(helm.geometry.morphAttributes.position, undefined);
    assert.equal(beard.geometry.morphAttributes.position, undefined);
    assert.equal(crop.geometry.morphAttributes.position, undefined);
    motion.dispose();
  }
});

void test('a cropped hem moves while the bust, waist skin, and shared seams stay anchored', (): void => {
  const motion: HeroSecondaryMotion = must(createHeroSecondaryMotion('woman', undefined), 'woman motion');
  const cropped: SkinnedMesh = piece([
    0.18, 1.29, -0.12,
    0.18, 1.145, -0.13,
    -0.18, 1.145, -0.13,
    0.15, 1.055, -0.12,
    0.14, 1.095, -0.12,
  ]);
  const skin: MeshStandardMaterial = new MeshStandardMaterial({ name: 'skin' });
  cropped.geometry.setIndex([0, 1, 2, 1, 3, 4]);
  cropped.geometry.addGroup(3, 3, 1);
  cropped.material = [new MeshStandardMaterial(), skin];
  const waist: SkinnedMesh = piece(CLOTH);
  waist.material = skin;
  const sleeve: SkinnedMesh = piece([0.20, 1.32, -0.12, 0.40, 1.39, -0.10, 0.40, 1.35, -0.10]);
  const hem: Vector3 = at(cropped, 2);
  const anchored: readonly Vector3[] = [0, 1, 3, 4].map((vertex: number): Vector3 => at(cropped, vertex));
  for (const mesh of [cropped, waist, sleeve]) motion.attach(mesh, 'chest');
  for (let tick = 0; tick < 20; tick += 1) motion.step(STEP, 7.6, 0.15);
  assert.ok(at(cropped, 2).distanceTo(hem) > 0.003);
  assert.deepEqual([0, 1, 3, 4].map((vertex: number): Vector3 => at(cropped, vertex)), anchored);
  assert.equal(waist.geometry.morphAttributes.position, undefined);
  assert.equal(sleeve.geometry.morphAttributes.position, undefined);
  motion.dispose();
});

void test('secondary motion settles after stopping, caps fast turns and clears for reduced motion', (): void => {
  const motion: HeroSecondaryMotion = must(createHeroSecondaryMotion('woman', undefined), 'woman motion');
  const hair: SkinnedMesh = piece(HAIR);
  const tip: Vector3 = at(hair, TIP);
  motion.attach(hair, 'hair');
  motion.step(STEP, 30, Math.PI);
  const first: number = at(hair, TIP).distanceTo(tip);
  assert.ok(first > 0 && first < 0.004);
  for (let tick = 0; tick < 30; tick += 1) {
    motion.step(1 / 30, 30, tick % 2 === 0 ? Math.PI : -Math.PI);
    assert.ok(at(hair, TIP).distanceTo(tip) < 0.022);
  }
  for (let tick = 0; tick < 90; tick += 1) motion.step(STEP, 0, 0);
  assert.deepEqual(at(hair, TIP), tip);
  motion.step(STEP, 7.6, 0.1);
  assert.notDeepEqual(at(hair, TIP), tip);
  motion.step(0, 7.6, 0.1, true);
  assert.deepEqual(at(hair, TIP), tip);
  motion.dispose();
});

void test('animated head turns drive the preview and the motion wrapper borrows adjustable geometry', (): void => {
  const head: Bone = new Bone();
  const motion: HeroSecondaryMotion = must(createHeroSecondaryMotion('man', head), 'man motion');
  const hair: SkinnedMesh = piece(HAIR);
  const original: BufferGeometry = hair.geometry;
  const positions = original.getAttribute('position');
  motion.attach(hair, 'hair');
  assert.notEqual(hair.geometry, original);
  assert.equal(hair.geometry.getAttribute('position'), positions);
  assert.equal(hair.geometry.index, original.index);
  assert.deepEqual(hair.geometry.groups, original.groups);
  const tip: Vector3 = at(hair, TIP);
  motion.step(STEP, 0, 0);
  head.rotation.y += 0.1;
  motion.step(STEP, 0, 0);
  const turned: Vector3 = at(hair, TIP);
  assert.notDeepEqual(turned, tip);
  positions.setX(TIP, positions.getX(TIP) + 0.005);
  assert.ok(Math.abs(at(hair, TIP).x - turned.x - 0.005) < 0.000001);
  motion.detach(hair);
  assert.equal(hair.geometry, original);
  assert.equal(hair.morphTargetInfluences, undefined);
  assert.equal(original.getAttribute('position'), positions);
});
