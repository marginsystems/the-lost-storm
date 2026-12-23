import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { GlimpsePiece } from '../../sim/content/story-types.ts';
import { WAKE_ARCH } from '../opening/wake-reveal.ts';
import { GROUND_FRAGMENT } from './void-shaders.ts';
import { WAKE_GROUND_COVER, WAKE_GROUND_HEAD, WAKE_GROUND_LOOK } from './wake-ground-shader.ts';

const ARCH_MODEL_HALF: number = 3;

void test('every number of the waking ground reaches its shader', (): void => {
  assert.doesNotMatch(WAKE_GROUND_HEAD, /\$/);
  assert.doesNotMatch(WAKE_GROUND_COVER, /\$/);
  assert.equal([...GROUND_FRAGMENT].filter((sign: string): boolean => sign === '(').length, [...GROUND_FRAGMENT].filter((sign: string): boolean => sign === ')').length);
});

void test('the waking ground is drawn only while the arch stands, and only where the ground is bare', (): void => {
  assert.ok(GROUND_FRAGMENT.indexOf('float voidFbm(') < GROUND_FRAGMENT.indexOf('vec3 wakeGround('));
  assert.ok(GROUND_FRAGMENT.includes('if (uWakeLightAt.z > 0.0 && uWakeMetres.x > 0.0) {'));
  assert.ok(GROUND_FRAGMENT.includes('if (bare > 0.0) color = mix(color, wakeGround(fromArch, vWorld), bare);'));
});

void test('the arch in the pool is as wide as the arch that stands there', (): void => {
  const arch: GlimpsePiece | undefined = loadContent().zones.get('between')?.void?.glimpses[0]?.pieces[0];
  assert.ok(arch !== undefined);
  const outer: number = ARCH_MODEL_HALF * arch.scale * WAKE_ARCH.scale;
  assert.ok(Math.abs(WAKE_GROUND_LOOK.arch.pillar + WAKE_GROUND_LOOK.arch.half - outer) < 0.05, `the arch reaches ${outer} m to each side`);
});
