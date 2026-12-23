import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRigGlow } from './ghost-material.ts';
import { INNER_CLOCK, INNER_DECLARE, INNER_LIGHT, INNER_SHADE, INNER_VERTEX, INNER_VERTEX_DECLARE, innerUniforms, stepInnerClock } from './inner-light.ts';
import { glowAtRest } from './rest-looks.ts';

void test('a body with no inner light adds nothing to the picture', (): void => {
  const uniforms = innerUniforms(undefined);
  assert.equal(uniforms.uInnerColor.value.getHex(), 0);
});

void test('every value the shader reads is declared and handed over', (): void => {
  const handed: readonly string[] = [...Object.keys(innerUniforms(undefined)), 'uInnerLevel'];
  const declared: readonly string[] = [...`${INNER_DECLARE}\n${INNER_VERTEX_DECLARE}`.matchAll(/uniform \w+ (\w+);/g)].map((found: RegExpMatchArray): string => found[1] ?? '');
  assert.deepEqual(declared.toSorted(), handed.toSorted());
  for (const name of new Set([...`${INNER_SHADE}\n${INNER_VERTEX}`.matchAll(/uInner\w+/g)].map((found: RegExpMatchArray): string => found[0]))) assert.ok(declared.includes(name), name);
});

void test('awake bodies breathe on one clock, so a crowd keeps sharing its materials', (): void => {
  const glow = createRigGlow();
  assert.equal(glow.inner.value, INNER_LIGHT.steady);
  assert.ok(glowAtRest(glow));
  glow.inner.value = INNER_LIGHT.asleep;
  assert.ok(!glowAtRest(glow));
  for (let frame: number = 0; frame < 1000; frame += 1) stepInnerClock(1 / 60);
  assert.ok(INNER_CLOCK.value >= 0 && INNER_CLOCK.value < Math.PI * 2);
});
