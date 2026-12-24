import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferAttribute, SphereGeometry } from 'three';
import type { BufferGeometry } from 'three';
import { must } from '../../test/support.ts';
import { fullShape, LEAN_SHAPE, leanShape } from './lean-shape.ts';
import { casterSimplifierReady } from './shadow-caster.ts';

function ball(): BufferGeometry {
  return new SphereGeometry(1, 96, 64);
}

function triangles(geometry: BufferGeometry): number {
  return must(geometry.index, 'index').count / LEAN_SHAPE.verticesPerTriangle;
}

const EARLY: BufferGeometry = ball();
const DRAWN_EARLY: BufferGeometry = leanShape(EARLY);

void test('until the simplifier is ready a shape is drawn whole', (): void => {
  assert.ok(DRAWN_EARLY === EARLY);
});

void test('a lean shape draws far fewer triangles from the same vertices, and leaves the full shape as it was', async (): Promise<void> => {
  assert.equal(await casterSimplifierReady(), true);
  const full: BufferGeometry = ball();
  const before: number = triangles(full);
  const lean: BufferGeometry = leanShape(full);
  assert.ok(triangles(lean) < before * 0.7, `${triangles(lean)} of ${before}`);
  assert.equal(triangles(full), before);
  assert.equal(lean.attributes['position'], full.attributes['position']);
  assert.equal(lean.attributes['normal'], full.attributes['normal']);
});

void test('no point of a lean ball strays from the ball by more than the allowed error', async (): Promise<void> => {
  await casterSimplifierReady();
  const lean: BufferGeometry = leanShape(ball());
  const position = must(lean.attributes['position'], 'position');
  const index: BufferAttribute = must(lean.index, 'index');
  for (let at: number = 0; at < index.count; at += LEAN_SHAPE.verticesPerTriangle) {
    const corners: readonly number[] = [0, 1, 2].map((corner: number): number => index.getX(at + corner));
    const middle: readonly number[] = [0, 1, 2].map((axis: number): number => corners.reduce((sum: number, vertex: number): number => sum + position.getComponent(vertex, axis), 0) / corners.length);
    assert.ok(Math.hypot(...middle) > 1 - LEAN_SHAPE.keepError * 4, `a face sits at ${Math.hypot(...middle)}`);
  }
});

void test('the same shape is thinned once, two shapes with one triangle list share the thin list, and the full shape is found again', async (): Promise<void> => {
  await casterSimplifierReady();
  const full: BufferGeometry = ball();
  const lean: BufferGeometry = leanShape(full);
  assert.equal(leanShape(full), lean);
  assert.equal(fullShape(lean), full);
  assert.equal(fullShape(full), full);
  const twin: BufferGeometry = ball();
  twin.setIndex(full.index);
  assert.equal(leanShape(twin).index, lean.index);
});

void test('each body part keeps its own run of triangles, so a part hidden under clothes stays hidden', async (): Promise<void> => {
  await casterSimplifierReady();
  const full: BufferGeometry = ball();
  const half: number = triangles(full) / 2 * LEAN_SHAPE.verticesPerTriangle;
  const count: number = must(full.index, 'index').count;
  full.clearGroups();
  full.addGroup(0, half, 0);
  full.addGroup(half, count - half, 1);
  const lean: BufferGeometry = leanShape(full);
  assert.deepEqual(lean.groups.map((group): number | undefined => group.materialIndex), [0, 1]);
  const [first, second] = lean.groups;
  assert.equal(must(first, 'first').start, 0);
  assert.equal(must(second, 'second').start, must(first, 'first').count);
  assert.equal(must(first, 'first').count + must(second, 'second').count, must(lean.index, 'index').count);
  const firstHalf: Set<number> = new Set<number>(Array.from(must(full.index, 'index').array).slice(0, half));
  for (let at: number = 0; at < must(first, 'first').count; at += 1) assert.ok(firstHalf.has(must(lean.index, 'index').getX(at)));
});

void test('a small shape and a shape that morphs are left whole', async (): Promise<void> => {
  await casterSimplifierReady();
  const small: BufferGeometry = new SphereGeometry(1, 8, 6);
  assert.equal(leanShape(small), small);
  const morphing: BufferGeometry = ball();
  morphing.morphAttributes['position'] = [new BufferAttribute(new Float32Array(must(morphing.attributes['position'], 'position').count * 3), 3)];
  assert.equal(leanShape(morphing), morphing);
});

void test('freeing the full shape frees the lean one with it', async (): Promise<void> => {
  await casterSimplifierReady();
  const full: BufferGeometry = ball();
  const lean: BufferGeometry = leanShape(full);
  let freed: number = 0;
  lean.addEventListener('dispose', (): void => void (freed += 1));
  full.dispose();
  assert.equal(freed, 1);
});
