import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import type { ShoreGroundParts, ShoreGroundShader } from './shore-ground-shader.ts';
import { patchShoreGround, shoreGroundParts } from './shore-ground-shader.ts';

function onPhone(text: string): string {
  return text.replace(/#ifdef SHORE_FINE[\s\S]*?(#else|#endif)/g, '');
}

function branchOf(text: string, opening: string): string {
  const from: number = text.indexOf(opening);
  assert.ok(from >= 0, opening);
  return text.slice(from, text.indexOf('\n}', from));
}

function count(text: string, call: string): number {
  return text.split(call).length - 1;
}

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

void test('a phone reads few textures a pixel: one shade everywhere, two more only at the water, one more only in a pool', (): void => {
  const parts: ShoreGroundParts = shoreGroundParts();
  const surface: string = onPhone(parts.surface);
  const glow: string = onPhone(parts.glow);
  const water: string = branchOf(surface, 'if ( seaFilm > -');
  const pool: string = branchOf(glow, 'if ( stillPool >');
  assert.equal(count(water, 'textureLod('), 2);
  assert.equal(count(pool, 'textureLod('), 1);
  assert.equal(count(`${surface}${glow}`, 'textureLod('), 1 + 2 + 1);
  const reads: number = count(`${surface}${glow}`, 'texture2D(');
  assert.ok(reads <= 14, `${reads} reads`);
});

void test('every blend in the shore\'s shaders runs from its low edge to its high one, since GLSL leaves the other order undefined', (): void => {
  const text: string = Object.values(shoreGroundParts()).join('\n');
  const edges: readonly RegExpMatchArray[] = [...text.matchAll(/smoothstep\( *(-? ?[\d.]+), *(-? ?[\d.]+),/g)];
  assert.ok(edges.length > 10, `${edges.length} blends read`);
  for (const [blend, low, high] of edges) assert.ok(Number(low?.replace(' ', '')) < Number(high?.replace(' ', '')), blend);
});
