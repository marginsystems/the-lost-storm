import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { InnerLight } from '../../sim/content/rig-types.ts';
import { loadContent } from '../../sim/content/content.ts';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { must } from '../../test/support.ts';
import { INNER_DECLARE, INNER_SHADE, innerUniforms } from './inner-light.ts';

const PLAIN: InnerLight = { color: '#0fc4b4', paint: [-1, 0.5, 0.5], strength: 1, core: 0.2, coreGain: 2, from: 0.1, full: 0.2, low: 0, high: 3 };

void test('only a body that asks for facets has its light cut like a crystal', (): void => {
  assert.equal(innerUniforms(undefined).uInnerCore.value.z, 0);
  assert.equal(innerUniforms(PLAIN).uInnerCore.value.z, 0);
  assert.equal(innerUniforms({ ...PLAIN, facets: 18 }).uInnerCore.value.z, 18);
  assert.ok(INNER_SHADE.includes('if (uInnerCore.z > 0.0'));
});

void test('the crystals on the brute are cut, and the embers in the flesh of the others are not', (): void => {
  const rigs = loadContent().rigs;
  assert.ok((must(must(rigs.get('unfinished_heavy'), 'heavy').private?.innerLight, 'crystal light').facets ?? 0) > 0);
  assert.equal(must(must(rigs.get('unfinished_taker'), 'taker').private?.innerLight, 'ember light').facets, undefined);
});

void test('the crystal shader is balanced, holds only floats and never raises an unclamped number', (): void => {
  const source: string = `${INNER_DECLARE}\n${INNER_SHADE}`;
  assert.deepEqual(unsafeGlsl(source), []);
  assert.equal(source.split('(').length, source.split(')').length);
  assert.equal(source.split('{').length, source.split('}').length);
  assert.doesNotMatch(source, /(?<![\w.])\d+(?![\w.])/);
});
