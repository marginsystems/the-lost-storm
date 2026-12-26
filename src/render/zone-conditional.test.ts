import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DoubleSide, MeshStandardMaterial } from 'three';
import { missingLines, threeFunction, threeSource } from '../../test/three-source-support.ts';
import { fadeable } from './zone-conditional.ts';

void test('a prop that can come and go fades, and is drawn once even when both its sides show', (): void => {
  const clay: MeshStandardMaterial = new MeshStandardMaterial({ side: DoubleSide });
  assert.equal(fadeable(clay), clay);
  assert.equal(clay.transparent, true);
  assert.equal(clay.forceSinglePass, true);
  assert.equal(clay.clone().forceSinglePass, true, 'a copy for another place keeps it');
});

void test('three still draws a see-through thing with two sides twice unless it is told not to', (): void => {
  assert.deepEqual(missingLines(threeFunction(threeSource('renderers', 'WebGLRenderer.js'), 'function renderObject('), ['if ( material.transparent === true && material.side === DoubleSide && material.forceSinglePass === false ) {']), []);
});
