import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Rgb } from './storm-light.ts';
import { depthOf, lightStep, lightWithin, STORM_LIGHT } from './storm-light.ts';

void test('the light behind the storm takes the hue of the place ahead', (): void => {
  const ember: Rgb = lightWithin('#33281f');
  const night: Rgb = lightWithin('#232d40');
  assert.ok(ember[0] > ember[2], ember.join(' '));
  assert.ok(night[2] > night[0], night.join(' '));
});

void test('the light is bright however dark the place is', (): void => {
  for (const colour of ['#101925', '#121a28', '#33281f', '#4a5262', '#d9dcdf']) assert.ok(Math.max(...lightWithin(colour)) > 200, colour);
});

void test('with no colour, black or an unreadable one the light is the night blue of the storm', (): void => {
  for (const colour of [null, '#000000', 'steelblue']) assert.deepEqual(lightWithin(colour), STORM_LIGHT.night);
});

void test('the air behind the light is a deeper shade of the place ahead', (): void => {
  assert.equal(depthOf('#c86432'), 'rgb(104 52 26)');
  assert.equal(depthOf(null), '');
});

void test('the light moves in steps a spring can finish and is whole only at the end', (): void => {
  assert.equal(lightStep(-1), 0);
  assert.equal(lightStep(0.999), 1 - 1 / STORM_LIGHT.steps);
  assert.equal(lightStep(1), 1);
  assert.equal(new Set(Array.from({ length: 1000 }, (_: unknown, at: number): number => lightStep(at / 1000))).size, STORM_LIGHT.steps);
});
