import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filledShader, glsl } from './glsl.ts';

void test('a whole number gets a decimal point, so the shader reads it as a float', (): void => {
  assert.equal(glsl(1), '1.0');
  assert.equal(glsl(0), '0.0');
  assert.equal(glsl(-3), '-3.0');
});

void test('a fraction is written as it is', (): void => {
  assert.equal(glsl(0.25), '0.25');
  assert.equal(glsl(-1.5), '-1.5');
});

void test('a shader takes its numbers from its look by part and name, as many times as it names them', (): void => {
  assert.equal(filledShader('a * $wave.height$ + $wave.height$ - $foam.edge$', { wave: { height: 2 }, foam: { edge: 0.5 } }), 'a * 2.0 + 2.0 - 0.5');
});
