import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3, Color, Vector3 } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { createPlaceVeil } from './place-veil.ts';
import type { PlaceVeil } from './place-veil.ts';
import { PLACE_WELL, WELL_VERTEX, wellFragment } from './place-well.ts';

const NOISE: readonly string[] = ['float fbm(vec2 p) { return fract(p.x); }'];

void test('the shaft is drawn by a shader with no unsafe power or reversed edge, and with one loop over its steps', (): void => {
  const source: string = wellFragment(NOISE);
  assert.deepEqual(unsafeGlsl(source), []);
  assert.deepEqual(unsafeGlsl(WELL_VERTEX), []);
  assert.equal(source.match(/for \(/g)?.length, 1);
  assert.ok(source.includes(`index < ${String(PLACE_WELL.steps)};`));
  for (const name of ['uTime', 'uStrength', 'uFlow', 'uEdge', 'uCore', 'uStone']) assert.ok(source.includes(` ${name};`), name);
});

void test('the shaft is as wide and as long as the opening the model leaves for it', (): void => {
  const box: Box3 = new Box3(new Vector3(-1, 0.02, -1.06), new Vector3(1, 0.46, 1.3));
  const well: PlaceVeil = createPlaceVeil({ node: 'veil', shape: 'well', flow: 'sink', edge: '#4c6cf0', core: '#c6d4ff' }, box, new Color(0xffffff));
  assert.deepEqual(well.uniforms.uLow.value.toArray(), [-1, 0.02, -1.06]);
  assert.ok(Math.abs(well.uniforms.uSpan.value.z - 2.36) < 1e-9);
  assert.ok(Math.abs(well.uniforms.uStone.value.r - PLACE_WELL.stone) < 1e-6);
});

void test('the steps go down at a slope a person can walk', (): void => {
  const run: number = 2.36 / PLACE_WELL.steps;
  assert.ok(PLACE_WELL.drop > 0.15 && PLACE_WELL.drop < 0.3);
  assert.ok(PLACE_WELL.drop / run < 1);
  assert.ok(PLACE_WELL.doorHigh < PLACE_WELL.drop * PLACE_WELL.steps);
});
