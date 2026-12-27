import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { BufferAttribute, BufferGeometry, Color, Points, Scene } from 'three';
import type { BurstOptions } from './particles.ts';
import { createParticles, PARTICLES } from './particles.ts';

function isBuffer(value: unknown): value is BufferAttribute {
  return value instanceof BufferAttribute;
}

function attributeOf(scene: Scene, name: string): BufferAttribute {
  const points: unknown = scene.children.find((child: Object3D): boolean => child instanceof Points);
  assert.ok(points instanceof Points);
  const geometry: unknown = points.geometry;
  assert.ok(geometry instanceof BufferGeometry);
  const attribute: unknown = geometry.getAttribute(name);
  assert.ok(isBuffer(attribute));
  return attribute;
}

const SPARK: BurstOptions = { x: 1, y: 1, z: 1, count: 6, color: new Color(1, 0.5, 0), speed: { min: 1, max: 2 }, lift: { min: 1, max: 2 }, life: { min: 0.2, max: 0.3 }, size: { min: 0.2, max: 0.4 }, gravity: 1, drag: 1, dirX: 0, dirZ: 1, spread: 1, jitter: 0.2 };

void test('moving spark uploads span the live slots even across skipped draws and a pool wrap', (): void => {
  const scene: Scene = new Scene();
  const particles = createParticles(scene);
  const positions: BufferAttribute = attributeOf(scene, 'position');
  const range = (first: number, count: number): void => {
    for (const name of ['position', 'size', 'alpha']) {
      const attribute: BufferAttribute = attributeOf(scene, name);
      assert.deepEqual(attribute.updateRanges, [{ start: first * attribute.itemSize, count: count * attribute.itemSize }]);
    }
  };
  particles.burst({ ...SPARK, life: { min: 0.05, max: 0.05 } });
  particles.update(0.01);
  range(0, 6);
  particles.burst(SPARK);
  particles.update(0.01);
  range(0, 12);
  assert.deepEqual(attributeOf(scene, 'tint').updateRanges, [{ start: 18, count: 18 }]);
  const points: unknown = scene.children[0];
  assert.ok(points instanceof Points);
  const geometry: unknown = points.geometry;
  assert.ok(geometry instanceof BufferGeometry);
  assert.deepEqual(geometry.getIndex()?.updateRanges, [{ start: 0, count: 12 }]);
  particles.update(0.1);
  range(6, 6);
  assert.deepEqual(geometry.getIndex()?.updateRanges, [{ start: 0, count: 6 }]);
  const before: number = positions.version;
  particles.update(1);
  assert.equal(positions.version, before);
  for (let left: number = positions.count - 14; left > 0; left -= PARTICLES.burstCap) particles.burst({ ...SPARK, count: Math.min(left, PARTICLES.burstCap) });
  particles.clear();
  particles.burst(SPARK);
  particles.update(0.01);
  range(0, positions.count);
  assert.ok(positions.getY(positions.count - 1) > 0 && positions.getY(0) > 0);
  particles.clear();
  particles.burst(SPARK);
  particles.update(0.01);
  range(4, 6);
  assert.deepEqual(attributeOf(scene, 'tint').updateRanges, [{ start: 12, count: 18 }]);
});
