import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import type { ShoreGroundParts, ShoreGroundShader } from './shore-ground-shader.ts';
import { patchShoreGround, shoreGroundParts } from './shore-ground-shader.ts';

void test('every tuning value lands in the shader as a number', (): void => {
  const parts: ShoreGroundParts = shoreGroundParts();
  for (const part of Object.values(parts)) assert.doesNotMatch(String(part), /\$|undefined|NaN/);
});

void test('the ground finds every place in the three.js material it writes to', (): void => {
  const parts: ShoreGroundParts = shoreGroundParts();
  const shader: ShoreGroundShader = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
  patchShoreGround(shader, parts);
  assert.ok(shader.vertexShader.includes(parts.vertexHead) && shader.vertexShader.includes(parts.vertexBody));
  for (const part of [parts.head, parts.surface, parts.rough, parts.normal, parts.glow]) assert.ok(shader.fragmentShader.includes(part));
  for (const chunk of ['map_fragment', 'roughnessmap_fragment', 'normal_fragment_maps', 'emissivemap_fragment']) assert.ok(!shader.fragmentShader.includes(`#include <${chunk}>`), chunk);
});

void test('a phone reads few textures a pixel, and the surf pays for its own reads only at the water', (): void => {
  const parts: ShoreGroundParts = shoreGroundParts();
  const phone: string = `${parts.surface}${parts.glow}`.replace(/#ifdef SHORE_FINE[\s\S]*?(#else|#endif)/g, '');
  assert.equal(phone.split('textureLod(').length - 1, 3);
  const reads: number = phone.split('texture2D(').length - 1;
  assert.ok(reads <= 14, `${reads} reads`);
});

void test('every blend in the shore\'s shaders runs from its low edge to its high one, since GLSL leaves the other order undefined', (): void => {
  const text: string = Object.values(shoreGroundParts()).join('\n');
  const edges: readonly RegExpMatchArray[] = [...text.matchAll(/smoothstep\( *(-? ?[\d.]+), *(-? ?[\d.]+),/g)];
  assert.ok(edges.length > 10, `${edges.length} blends read`);
  for (const [blend, low, high] of edges) assert.ok(Number(low?.replace(' ', '')) < Number(high?.replace(' ', '')), blend);
});
