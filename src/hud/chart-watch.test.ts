import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Vector2 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World } from '../../sim/world/types.ts';
import { dangerBearing } from './chart-watch.ts';

const world: World = createWorld(loadContent(), { seed: 3, save: null });

void test('the live chart points back at the strongest directed blow in screen coordinates', (): void => {
  const camera = {
    project(x: number, _y: number, z: number, point: Vector2): boolean {
      point.set(z, -x);
      return true;
    },
  };
  const still = { x: 0, z: 0, taken: 10 };
  assert.equal(dangerBearing([still], world, camera), null);
  assert.equal(dangerBearing([still, { x: 0, z: -3, taken: 3 }], world, camera), 0);
  assert.equal(dangerBearing([{ x: -2, z: 0, taken: 2 }], world, camera), -Math.PI / 2);
  assert.equal(dangerBearing([{ x: 2, z: 0, taken: 2 }], world, camera), Math.PI / 2);
});
