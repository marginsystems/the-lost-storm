import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Group } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import type { FlameTongues, Tongue } from './flame-tongues.ts';
import { createFlameTongues, flameTongueKeeper, looseHeight, looseLevel, looseWear, looseWidth, TONGUE_FRAGMENT, TONGUE_VERTEX, TONGUES } from './flame-tongues.ts';

const STEP: number = 1 / 60;
const FLAME: Color = new Color(0xff7a1a);
const TONGUE: Tongue = { x: 1, y: 0.2, z: 2, seed: 0.3, width: 0.6, height: 1, leanX: 0, leanZ: 0, level: 1, wear: 0, heat: 0.5 };

function steady(value: number): () => number {
  return (): number => value;
}

function varyings(text: string): string[] {
  return [...text.matchAll(/varying \w+ \w+;/g)].map((match: RegExpMatchArray): string => match[0]);
}

function fire(density: number = 1): { readonly parent: Group; readonly tongues: FlameTongues } {
  const parent: Group = new Group();
  return { parent, tongues: createFlameTongues(parent, steady(density), steady(0.5)) };
}

void test('all flames share one mesh, hidden until something burns', (): void => {
  const { parent, tongues } = fire();
  assert.equal(parent.children.length, 1);
  assert.equal(tongues.mesh.visible, false);
  tongues.spray(0, 0, 0, FLAME, 8, { life: { min: 0.4, max: 0.4 } });
  tongues.hold(TONGUE, FLAME);
  tongues.update(STEP, 3);
  assert.equal(parent.children.length, 1);
  assert.equal(tongues.mesh.visible, true);
  assert.equal(tongues.mesh.geometry.instanceCount, 1 + 8 * TONGUES.perSpray);
  assert.equal(tongues.mesh.material.uniforms['uTime']?.value, 3);
});

void test('a held flame lasts one frame unless it is held again, and a loose one burns out on its own', (): void => {
  const { tongues } = fire();
  tongues.hold(TONGUE, FLAME);
  tongues.update(STEP, 0);
  assert.equal(tongues.mesh.geometry.instanceCount, 1);
  tongues.update(STEP, 0);
  assert.equal(tongues.mesh.visible, false);
  tongues.spray(0, 0, 0, FLAME, 6, { life: { min: 0.3, max: 0.3 } });
  assert.equal(tongues.loose, 3);
  for (let frame: number = 0; frame < 17; frame += 1) tongues.update(STEP, 0);
  assert.equal(tongues.loose, 3);
  for (let frame: number = 0; frame < 3; frame += 1) tongues.update(STEP, 0);
  assert.equal(tongues.loose, 0);
  assert.equal(tongues.mesh.visible, false);
});

void test('a crowd of flames never grows past the room it was given', (): void => {
  const { tongues } = fire();
  for (let round: number = 0; round < 20; round += 1) tongues.spray(0, 0, 0, FLAME, 80, {});
  for (let round: number = 0; round < TONGUES.held.desktop + 40; round += 1) tongues.hold(TONGUE, FLAME);
  assert.equal(tongues.loose, TONGUES.loose.desktop);
  assert.equal(tongues.held, TONGUES.held.desktop);
  tongues.update(STEP, 0);
  assert.equal(tongues.mesh.geometry.instanceCount, TONGUES.loose.desktop + TONGUES.held.desktop);
});

void test('the effects setting thins loose flames down to none', (): void => {
  const { tongues } = fire(0);
  tongues.spray(0, 0, 0, FLAME, 40, {});
  assert.equal(tongues.loose, 0);
});

void test('a loose flame leaps up, thins, breaks apart and ends at nothing', (): void => {
  assert.equal(looseLevel(0), 0);
  assert.equal(looseLevel(TONGUES.grownBy), 1);
  assert.equal(looseLevel(1), 0);
  assert.ok(looseHeight(1) > looseHeight(TONGUES.grownBy));
  assert.ok(looseWidth(1) < looseWidth(TONGUES.grownBy));
  assert.equal(looseWear(TONGUES.wearFrom), 0);
  assert.equal(looseWear(1), 1);
});

void test('clearing puts every flame out at once', (): void => {
  const { tongues } = fire();
  tongues.spray(0, 0, 0, FLAME, 8, {});
  tongues.update(STEP, 0);
  tongues.clear();
  assert.equal(tongues.loose, 0);
  assert.equal(tongues.mesh.visible, false);
});

void test('the keeper compiles the very program the first flame needs', (): void => {
  const { tongues } = fire();
  const keeper = flameTongueKeeper();
  for (const field of ['vertexShader', 'fragmentShader', 'transparent', 'blending', 'blendSrc', 'blendDst', 'side', 'depthWrite', 'depthTest', 'forceSinglePass'] as const) assert.equal(keeper.material[field], tongues.mesh.material[field], field);
  assert.deepEqual(keeper.material.defines, tongues.mesh.material.defines);
  assert.deepEqual(Object.keys(keeper.material.uniforms), Object.keys(tongues.mesh.material.uniforms));
  assert.equal(keeper.geometry.instanceCount, 1);
});

void test('the flame shader is balanced, passes every value it reads and holds only floats', (): void => {
  const source: string = `${TONGUE_VERTEX}\n${TONGUE_FRAGMENT}`;
  assert.deepEqual(unsafeGlsl(source), []);
  assert.equal(source.split('(').length, source.split(')').length);
  assert.equal(source.split('{').length, source.split('}').length);
  assert.deepEqual(varyings(TONGUE_FRAGMENT), varyings(TONGUE_VERTEX));
  assert.doesNotMatch(source.replaceAll(/int i = 0|\[[0-2]\]/g, ''), /(?<![\w.])\d+(?![\w.])/);
  assert.doesNotMatch(source, /undefined|NaN/);
});
