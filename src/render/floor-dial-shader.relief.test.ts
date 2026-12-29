import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dialBody, dialHead, dialNormal } from './floor-dial-shader.ts';

void test('dial relief differentiates only the ground coordinates and the unfiltered metal, joint and wear fields', (): void => {
  const source: string = dialHead() + dialBody() + dialNormal();
  assert.ok(source.includes('vec3 dialField = vec3( dialMetal, dialJoint, dialWear );'));
  const inputs: string[] = Array.from(source.matchAll(/(?:dFdx|dFdy|fwidth)\s*\(\s*([^)]+)\)/g), (match: RegExpMatchArray): string => match[1]?.trim() ?? '');
  assert.deepEqual(inputs.toSorted(), ['dialField', 'dialField', 'vGroundXZ', 'vGroundXZ', 'vGroundXZ.x', 'vGroundXZ.y']);
});

void test('both slopes sample the same dial profile half a pixel either side at the original filter width', (): void => {
  assert.ok(dialBody().includes('dialProfile( dialField, dialPixel )'));
  assert.ok(dialHead().includes('dialProfile( field + 0.5 * span, pixel ).height - dialProfile( field - 0.5 * span, pixel ).height'));
  const normal: string = dialNormal();
  assert.ok(normal.includes('dialRiseX = dialRise( dialField, dFdx( dialField ), dialPixel )'));
  assert.ok(normal.includes('dialRiseY = dialRise( dialField, dFdy( dialField ), dialPixel )'));
});
