import assert from 'node:assert/strict';
import { test } from 'node:test';
import { glsl } from './glsl.ts';

void test('a whole number gets a decimal point, so the shader reads it as a float', (): void => {
  assert.equal(glsl(1), '1.0');
  assert.equal(glsl(0), '0.0');
  assert.equal(glsl(-3), '-3.0');
});

void test('a fraction is written as it is', (): void => {
  assert.equal(glsl(0.25), '0.25');
  assert.equal(glsl(-1.5), '-1.5');
});
