import { test } from 'node:test';
import assert from 'node:assert/strict';
import { missingLines, threeFunction, threeSource } from '../../test/three-source-support.ts';
import type { CheckedRenderer } from './shader-checks.ts';
import { checkShaders } from './shader-checks.ts';

const CHECK: string = 'if ( renderer.debug.checkShaderErrors ) {';

void test('the released game does not look for shader errors, and a development build does', (): void => {
  const renderer: CheckedRenderer = { debug: { checkShaderErrors: true } };
  checkShaders(renderer, false);
  assert.equal(renderer.debug.checkShaderErrors, false);
  checkShaders(renderer, true);
  assert.equal(renderer.debug.checkShaderErrors, true);
});

void test('three still reads the logs on a first use only while it looks for errors, and looks unless it is told not to', (): void => {
  const firstUse: string = threeFunction(threeSource('renderers', 'webgl', 'WebGLProgram.js'), 'function onFirstUse');
  const from: number = firstUse.indexOf(CHECK);
  const to: number = firstUse.indexOf('\n\t\t}\n', from);
  assert.ok(from > 0 && to > from);
  const looking: string = firstUse.slice(from, to);
  assert.deepEqual(missingLines(looking, ['gl.getProgramInfoLog( program )', 'gl.getShaderInfoLog( glVertexShader )', 'gl.getShaderInfoLog( glFragmentShader )', 'gl.getProgramParameter( program, gl.LINK_STATUS )']), []);
  const always: string = firstUse.slice(0, from) + firstUse.slice(to);
  assert.doesNotMatch(always, /InfoLog|LINK_STATUS|getShaderParameter/);
  assert.deepEqual(missingLines(always, ['cachedUniforms = new WebGLUniforms( gl, program );', 'cachedAttributes = fetchAttributeLocations( gl, program );']), []);
  assert.deepEqual(missingLines(threeSource('renderers', 'WebGLRenderer.js'), ['this.debug = {', 'checkShaderErrors: true,']), []);
});
