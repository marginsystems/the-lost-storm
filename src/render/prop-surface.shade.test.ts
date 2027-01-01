import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform } from 'three';
import { ShaderLib } from 'three';
import { patchPropShader } from './prop-surface.ts';
import type { ShaderSource } from './prop-surface.ts';

void test('the shade in the cracks of a prop is blended once before the lamps, so they never carry its three texture reads', (): void => {
  const uniforms: Record<string, IUniform> = {};
  const shader: ShaderSource = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms };
  patchPropShader(shader, { tileMetres: 2, wet: 0.8, ground: 0.5 });
  const fragment: string = shader.fragmentShader;
  const blended: number = fragment.indexOf('propShade = ( propOrm.r - 1.0 ) * aoMapIntensity + 1.0;');
  const lamps: number = fragment.indexOf('pointLights[ i ]');
  const laid: number = fragment.indexOf('reflectedLight.indirectDiffuse *= propShade;');
  assert.ok(blended > 0 && lamps > blended && laid > lamps, `blended at ${blended}, lamps at ${lamps}, laid at ${laid}`);
  assert.equal(fragment.lastIndexOf('propOrm.r'), fragment.indexOf('propOrm.r'));
});
