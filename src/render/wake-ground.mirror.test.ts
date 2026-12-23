import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WAKE_GROUND_HEAD, WAKE_GROUND_LOOK } from './wake-ground-shader.ts';

type Courses = Readonly<Record<'course' | 'spring' | 'dim' | 'bright', number>>;

void test('the arch is mirrored as coursed stone with a stepped outline, not as a black shape', (): void => {
  const { course, spring, dim, bright }: Courses = WAKE_GROUND_LOOK.arch;
  assert.ok(spring / course > 6 && spring / course < 10);
  assert.ok(dim > 0.4 && bright > dim);
  assert.match(WAKE_GROUND_HEAD, /mix\( wakeSky\([^;]*wakeMasonry\( archAt \), arch \)/);
  assert.ok(WAKE_GROUND_HEAD.indexOf('vec3 wakeMasonry') < WAKE_GROUND_HEAD.indexOf('vec3 wakeGround'));
});
