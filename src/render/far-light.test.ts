import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import { FAR_LIGHT } from './far-light.ts';
import type { ShaderSource } from './prop-surface.ts';
import { patchPropShader } from './prop-surface.ts';

const PLAIN = ['directLight.color /= sqrt(', 'glintNow /= sqrt('] as const;

void test('lightning far off lights a rock like the storm light: neither held down like a fire nearby nor dulled like its glint', (): void => {
  const shader: ShaderSource = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  patchPropShader(shader, { tileMetres: 2, wet: 0.5, ground: 0 });
  const { fragmentShader } = shader;
  for (const held of PLAIN) {
    const times: number = fragmentShader.split(held).length - 1;
    assert.ok(times > 0);
    assert.equal(fragmentShader.split(`if ( ${FAR_LIGHT.near} ) ${held}`).length - 1, times);
  }
  assert.ok(fragmentShader.includes(`directLight.color *= receiveShadow && ${FAR_LIGHT.far} ? smoothstep(`));
});
