import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { HERO_AURA, HERO_AURA_FRAGMENT, HERO_AURA_VERTEX } from './hero-aura.ts';

void test('the wisp shaders pass the GLSL safety checks', (): void => {
  assert.deepEqual(unsafeGlsl(HERO_AURA_VERTEX), []);
  assert.deepEqual(unsafeGlsl(HERO_AURA_FRAGMENT), []);
});

void test('a mote is a thin wisp with its head at the top and a tail that narrows, never a round bead', (): void => {
  const { slim, tailSlim, headAt }: Readonly<Record<'slim' | 'tailSlim' | 'headAt', number>> = HERO_AURA;
  assert.ok(slim >= 4);
  assert.ok(tailSlim < 0.5);
  assert.ok(headAt < 0.5);
  assert.doesNotMatch(HERO_AURA_FRAGMENT, /length\(gl_PointCoord/);
});

void test('the lean keeps the whole wisp inside its sprite, so no tail is cut off', (): void => {
  assert.ok(HERO_AURA.lean + 0.5 / HERO_AURA.slim < 0.5);
});
