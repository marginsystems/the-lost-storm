import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderMaterial } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { closed, corePulse, createPhoenix, downstroke, PHOENIX, PHOENIX_FRAGMENT, PHOENIX_VERTEX, wingBeat } from './phoenix.ts';
import { firebirdMesh } from './firebird.ts';

void test('phoenix shaders pass unsafeGlsl checks', (): void => {
  assert.deepEqual(unsafeGlsl(PHOENIX_VERTEX), []);
  assert.deepEqual(unsafeGlsl(PHOENIX_FRAGMENT), []);
});

void test('the phoenix is its own, larger bird with every morph attribute', (): void => {
  const phoenix = createPhoenix();
  const geometry = phoenix.mesh.geometry;
  const count: number = geometry.getAttribute('position').count;
  assert.equal(count % 3, 0);
  assert.ok(count > firebirdMesh().geometry.getAttribute('position').count, 'the phoenix carries more feathers than the Flashover bird');
  for (const name of ['aFolded', 'aClosed', 'aCentre', 'aCentreFolded', 'aCentreClosed', 'aScatter', 'aFlow', 'aTone', 'normal']) assert.ok(geometry.hasAttribute(name), name);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  assert.ok(box !== null && box.max.x > 2 && box.min.z < -2.5, 'wide wings and a long tail');
  const scatter = geometry.getAttribute('aScatter');
  for (let index: number = 0; index < scatter.count; index += 1) {
    assert.ok(scatter.getW(index) >= 0 && scatter.getW(index) <= PHOENIX.maxDelay);
    assert.equal(scatter.getW(index), scatter.getW(index - (index % 3)), 'a shard moves as one triangle');
  }
});

void test('only the tail ribbons carry the full ribbon weight that lights an eye', (): void => {
  const flow = createPhoenix().mesh.geometry.getAttribute('aFlow');
  const weights: Set<number> = new Set<number>();
  for (let index: number = 0; index < flow.count; index += 1) weights.add(Math.round(flow.getZ(index) * 100) / 100);
  const eyed: number[] = [...weights].filter((weight: number): boolean => weight >= PHOENIX.eyeRibbon);
  assert.deepEqual(eyed, [1]);
  assert.ok([...weights].some((weight: number): boolean => weight > 0 && weight < PHOENIX.eyeRibbon), 'the crest sways but has no eye');
});

void test('wings fold down on the downstroke and tuck along the back when closed, and the body never moves', (): void => {
  assert.deepEqual(downstroke('body', [0.1, 0.2, 0.3]), [0.1, 0.2, 0.3]);
  assert.deepEqual(closed('body', [0.1, 0.2, 0.3]), [0.1, 0.2, 0.3]);
  const tip: readonly [number, number, number] = [1.6, 0.6, 0];
  assert.ok(downstroke('wing', tip)[1] < tip[1]);
  const tucked = closed('wing', tip);
  assert.ok(tucked[0] < 0.5 && tucked[2] < -0.8);
  const tail = closed('tail', [0.4, 0.05, -2.5]);
  assert.ok(tail[2] > -1.5);
});

void test('pose drives the uniforms and the core flares as the embers converge', (): void => {
  const phoenix = createPhoenix();
  phoenix.pose({ clock: 0.3, form: 0.5, unfold: 0.25, ember: 0.8, bottom: -1, top: 1, radius: 0.4 });
  const material = phoenix.mesh.material;
  assert.ok(material instanceof ShaderMaterial);
  assert.equal(material.uniforms['uForm']?.value, 0.5);
  assert.equal(material.uniforms['uUnfold']?.value, 0.25);
  assert.equal(material.uniforms['uAlpha']?.value, 0.8);
  assert.equal(material.uniforms['uBeat']?.value, wingBeat(0.3));
  assert.ok(corePulse(0, 0.5) > corePulse(0, 1));
  assert.ok(corePulse(1, 1) > corePulse(0, 1));
  phoenix.dispose();
});
