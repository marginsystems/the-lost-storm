import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferAttribute, BufferGeometry, Color, Points, Scene, ShaderMaterial } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import type { BurstOptions } from './particles.ts';
import { createParticles } from './particles.ts';

const SPARK: BurstOptions = { x: 0, y: 1, z: 0, count: 4, color: new Color(1, 0.6, 0.1), speed: { min: 1, max: 2 }, lift: { min: 1, max: 2 }, life: { min: 0.3, max: 0.4 }, size: { min: 0.2, max: 0.4 }, gravity: 1, drag: 1, dirX: 0, dirZ: 1, spread: 1, jitter: 0.1 };

void test('multiple particle bursts in one frame coalesce into a single tint upload and discard transparent corners', (): void => {
  const scene: Scene = new Scene();
  const particles = createParticles(scene);
  const points: unknown = scene.children[0];
  assert.ok(points instanceof Points);
  const geometry: unknown = points.geometry;
  const material: unknown = points.material;
  assert.ok(geometry instanceof BufferGeometry && material instanceof ShaderMaterial);
  const tint: unknown = geometry.getAttribute('tint');
  assert.ok(tint instanceof BufferAttribute);
  const before: number = tint.version;
  particles.burst(SPARK);
  particles.burst(SPARK);
  particles.burst(SPARK);
  assert.equal(tint.version, before);
  particles.update(0.016);
  assert.equal(tint.version, before + 1);
  assert.deepEqual(tint.updateRanges, [{ start: 0, count: 36 }]);
  assert.match(material.fragmentShader, /if \(falloff <= 0\.002\) discard;/);
  assert.deepEqual(unsafeGlsl(material.fragmentShader), []);
  particles.dispose();
});
