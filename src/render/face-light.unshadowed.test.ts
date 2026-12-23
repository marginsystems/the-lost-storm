import assert from 'node:assert/strict';
import { test } from 'node:test';
import { threeSource } from '../../test/three-source-support.ts';
import { faceLitLights } from './face-light.ts';

const LIGHTS: string = threeSource('renderers', 'shaders', 'ShaderChunk', 'lights_fragment_begin.glsl.js');
const DECLARED: string = threeSource('renderers', 'shaders', 'ShaderChunk', 'lights_pars_begin.glsl.js');

void test('a mesh that receives no shadow keeps its smooth light, so its flat faces never show', (): void => {
  assert.match(faceLitLights(LIGHTS), /directLight\.color \*= receiveShadow \? smoothstep\( [^;]*faceLightNormal[^;]* \) : 1\.0;/);
});

void test('three.js still tells every lit shader whether the mesh receives shadows', (): void => {
  assert.match(DECLARED, /uniform bool receiveShadow;/);
});
