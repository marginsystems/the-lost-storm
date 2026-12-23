import assert from 'node:assert/strict';
import { test } from 'node:test';
import { missingLines, threeFunction, threeSource } from '../../test/three-source-support.ts';

const DRESSED: readonly string[] = ['visible', 'wireframe', 'side', 'alphaMap', 'alphaTest', 'map', 'clipShadows', 'clippingPlanes', 'clipIntersection', 'displacementMap', 'displacementScale', 'displacementBias'];

void test('three writes every field the warm-up dresses a shadow material with onto that same material before each draw, a mesh\'s own one included, so dressing it earlier changes no picture', (): void => {
  const depth: string = threeFunction(threeSource('renderers', 'webgl', 'WebGLShadowMap.js'), 'function getDepthMaterial(');
  assert.deepEqual(missingLines(depth, ['result = customMaterial;', ...DRESSED.map((field: string): string => `\t\tresult.${field} = `)]), []);
  assert.ok(depth.indexOf('result = customMaterial;') < depth.indexOf('result.visible = '));
});
