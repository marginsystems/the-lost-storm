import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHORE_SEA_LOOK, shoreSeaParts } from './shore-sea-shader.ts';

void test('the stones on the bottom show through the shallows, and the deep water mirrors the sky in full', (): void => {
  const { clear, clearTo, film, shallow, deepTo }: Readonly<Record<'clear' | 'clearTo' | 'film' | 'shallow' | 'deepTo', number>> = SHORE_SEA_LOOK.water;
  assert.ok(clear < 0.5 && clearTo > 3);
  assert.ok(film > shallow && shallow > 0.4);
  assert.ok(clearTo < deepTo);
  assert.ok(shoreSeaParts().surface.includes(`mix( ${clear}, 1.0, smoothstep( 0.0, ${clearTo}.0, seaOut ) )`));
});

void test('ripples reach full strength just behind the waterline, before the swell builds', (): void => {
  const { nearChop, chopTo, depthFrom, depthTo }: Readonly<Record<'nearChop' | 'chopTo' | 'depthFrom' | 'depthTo', number>> = SHORE_SEA_LOOK.swell;
  assert.ok(nearChop < 1);
  assert.ok(chopTo > depthFrom && chopTo < depthTo / 2);
});
