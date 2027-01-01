import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { cloudSheets } from './rain-sky.ts';

void test('the clouds stand behind the mirrored scene, and lie over it only as far as it is given up', (): void => {
  const sheets = cloudSheets({ value: null });
  const { plane, over } = sheets;
  assert.ok(over.renderOrder > plane.renderOrder);
  assert.deepEqual([plane.material.transparent, plane.material.depthTest], [false, true]);
  assert.deepEqual([over.material.transparent, over.material.depthTest], [true, false]);
  assert.deepEqual([plane.visible, over.visible], [false, false]);
  sheets.lay(0.4);
  assert.deepEqual([over.visible, over.material.uniforms['uCover']?.value, plane.material.uniforms['uCover']?.value], [true, 0.4, 1]);
  sheets.lay(0);
  assert.equal(over.visible, false);
});

void test('both sheets share one shader that no lamp can change, so drawing the clouds alone builds nothing new', (): void => {
  const { plane, over } = cloudSheets({ value: null });
  for (const { material } of [plane, over]) assert.equal(material.isRawShaderMaterial, true);
  assert.equal(over.material.fragmentShader, plane.material.fragmentShader);
  assert.equal(over.material.vertexShader, plane.material.vertexShader);
  assert.deepEqual(unsafeGlsl(plane.material.fragmentShader), []);
});
