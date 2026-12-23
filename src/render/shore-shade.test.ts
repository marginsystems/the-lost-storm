import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderChunk } from 'three';
import type { Vector2 } from 'three';
import { fromShore } from '../../sim/world/shore.ts';
import { shadedLights } from './shore-ground-shader.ts';
import { shadeSlant } from './shore-shade.ts';
import { STAGE } from './stage.ts';

void test('a shadow on the shore falls away from the storm light whichever way the shore faces', (): void => {
  for (const turn of [0, 0.7, 2.1, 4.4]) {
    const facing = { x: Math.sin(turn), z: Math.cos(turn) };
    const slant: Vector2 = shadeSlant(facing);
    const world = fromShore({ at: { x: 0, z: 0 }, facing, returned: false }, { x: slant.x, z: slant.y });
    assert.ok(Math.abs(world.x + STAGE.stormOffsetX / STAGE.stormOffsetY) < 1e-9);
    assert.ok(Math.abs(world.z + STAGE.stormOffsetZ / STAGE.stormOffsetY) < 1e-9);
  }
});

void test('the prop shade dims the storm light where three.js reads it, and only there', (): void => {
  const lines: number = shadedLights().split('directLight.color *= shoreCast;').length - 1;
  assert.equal(lines, 1);
  assert.notEqual(shadedLights(), ShaderChunk.lights_fragment_begin);
});
