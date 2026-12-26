import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LIGHT_SHAPE, SHAFT_FRAGMENT, SHAFT_VERTEX, STANDING_VERTEX } from './loot-light-shaders.ts';

const { moteThin, moteLong, moteShare, moteWhite }: Readonly<Record<'moteThin' | 'moteLong' | 'moteShare' | 'moteWhite', number>> = LIGHT_SHAPE;

void test('the sparks over a drop are slim and keep the colour of the item instead of burning out to white dots', (): void => {
  assert.ok(moteThin > moteLong * 2);
  assert.ok(moteShare < 1.5);
  assert.ok(moteWhite < 0.25);
});

void test('all loot sparks move per beam and keep their individual falloff per pixel', (): void => {
  const payload: string = `varying vec4 vMotes[${LIGHT_SHAPE.motes}];`;
  assert.ok(SHAFT_VERTEX.includes(payload));
  assert.ok(SHAFT_FRAGMENT.includes(payload));
  assert.ok(!STANDING_VERTEX.includes(payload));
  assert.ok(SHAFT_VERTEX.includes('vMotes[i] = vec4(side, rise * aSize.y, size * size, alpha)'));
  assert.ok(SHAFT_FRAGMENT.includes('motes += exp('));
  assert.doesNotMatch(SHAFT_FRAGMENT.slice(SHAFT_FRAGMENT.indexOf('float motes =')), /lightHash|sin\(/);
  assert.ok(LIGHT_SHAPE.motes + 6 <= 15);
});
