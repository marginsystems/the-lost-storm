import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { MOVING_SHAFT_LIGHT, SHAFT_LIGHT, SHAFT_SIGHT } from './causeway-shader.ts';
import { patchLandscape } from './landscape.ts';
import type { ShaderSource } from './prop-surface.ts';

const SEEN = 'gapRay = gapOpen';
const DIRECT = 'reflectedLight.directDiffuse += gapLight';
const WEATHERED = 'reflectedLight.directDiffuse += uRelief * uShaft';
const INDIRECT = 'reflectedLight.indirectDiffuse += gapLight';
const LIFTED = 'reflectedLight.indirectDiffuse *= landLift;';
const SHADOWED = 'gapRay *= 0.065 + 0.935 * shaftVisibility;';
const LAMPS = '#include <lights_fragment_begin>';

function patched(prop: boolean): string {
  const shader: ShaderSource = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  patchLandscape(shader, prop);
  return shader.fragmentShader;
}

function inOrder(text: string, parts: readonly string[]): void {
  const places: number[] = parts.map((part: string): number => text.indexOf(part));
  assert.ok(places.every((at: number, i: number): boolean => at > (places[i - 1] ?? -1)), `${parts.join(' < ')}: ${places.join(', ')}`);
}

void test('the weathering is in before the lamps start, and the shafts of sun wait until the shadow of the sun is known', (): void => {
  for (const prop of [true, false]) {
    const text: string = patched(prop);
    inOrder(text, ['vec3 landNormal =', SEEN, '#include <lights_physical_fragment>', WEATHERED, LAMPS, '#include <lights_fragment_end>', LIFTED, SHADOWED, DIRECT, INDIRECT]);
    for (const part of [SEEN, WEATHERED, DIRECT, LIFTED, INDIRECT]) assert.equal(text.split(part).length, 2, part);
  }
});

void test('only three numbers of the weathering and the sun are carried past the lamps', (): void => {
  for (const prop of [true, false]) {
    const text: string = patched(prop);
    const after: string = text.slice(text.indexOf('#include <lights_fragment_end>'));
    const read: Set<string> = new Set(after.match(/\b(?:land|gap)[A-Z]\w*/g) ?? []);
    read.delete('gapLight');
    assert.deepEqual([...read].toSorted(), ['gapRay', 'gapSoft', 'landLift']);
  }
});

void test('a moving body works out its sun and is lit by it in one place', (): void => {
  inOrder(MOVING_SHAFT_LIGHT, [SEEN, SHADOWED, DIRECT, INDIRECT]);
  for (const source of [SHAFT_SIGHT, SHAFT_LIGHT]) assert.deepEqual(unsafeGlsl(source), []);
});
