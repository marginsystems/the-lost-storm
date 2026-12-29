import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderMaterial, Vector3 } from 'three';
import { ROAD_CONTENT } from '../../test/road-support.ts';
import { must, zoneOf } from '../../test/support.ts';
import { glsl } from './glsl.ts';
import { isMesh } from './rest-looks.ts';
import { createSunBreak } from './sun-break.ts';

void test('a tapered shaft keeps the same light coordinate across either diagonal of every slice', (): void => {
  const sun = must(createSunBreak(zoneOf(ROAD_CONTENT, 'hall_of_time')), 'Hall shafts');
  const cloud = must(sun.group.children[0], 'cloud');
  assert.ok(isMesh(cloud));
  assert.ok(cloud.material instanceof ShaderMaterial);
  const weights = cloud.geometry.getAttribute('veil');
  const points = cloud.geometry.getAttribute('position');
  const span = (at: number): number => new Vector3().fromBufferAttribute(points, at).distanceTo(new Vector3().fromBufferAttribute(points, at + 1));
  const taper: number = weights.getX(3);
  assert.ok(taper > 0 && taper < 1);
  assert.ok(cloud.material.fragmentShader.includes(`vVeil.x / mix(1., ${glsl(Number(taper.toFixed(5)))}, y)`));
  for (let at: number = 0; at < weights.count; at += 4) {
    const ratio: number = span(at + 2) / span(at);
    assert.ok(Math.abs(ratio - taper) < 1e-5);
    const height: number = 1 / (1 + ratio);
    for (const side of [0, 1]) {
      const lower: number = weights.getX(at + side);
      const upper: number = weights.getX(at + 3 - side);
      assert.equal(Math.abs(lower), 1);
      assert.ok(Math.abs(lower * (1 - height) + upper * height) < 1e-5);
    }
  }
  sun.dispose();
});
