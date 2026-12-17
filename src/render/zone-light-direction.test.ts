import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BakeLight, ZoneBakeScene } from './zone-bake-scene.ts';
import type { LightDirections } from './zone-light-direction.ts';
import { lightDirections, lightReach, zoneDirectionPath } from './zone-light-direction.ts';

function lamp(x: number, y: number, z: number): BakeLight {
  return { x, y, z, color: [1, 0.8, 0.6], intensity: 20, distance: 10, decay: 1.7 };
}

function scene(lights: readonly BakeLight[]): ZoneBakeScene {
  return {
    zone: 'square',
    x: 0,
    z: 0,
    width: 8,
    depth: 8,
    texel: 1,
    pixelsX: 8,
    pixelsZ: 8,
    placements: [],
    lights,
    floor: { columns: 2, rows: 2, cellSize: 4, corners: Array.from({ length: 16 }, (): number => 0) },
  };
}

function texel(directions: LightDirections, column: number, row: number): readonly number[] {
  const at: number = (row * directions.width + column) * 4;
  return Array.from(directions.rgba.subarray(at, at + 4));
}

function aim(directions: LightDirections, column: number, row: number): readonly number[] {
  return texel(directions, column, row).slice(0, 3).map((byte: number): number => (byte / 255) * 2 - 1);
}

void test('the direction map lies beside the zone lightmap', (): void => {
  assert.equal(zoneDirectionPath('the_landing'), 'textures/light-bakes/the_landing-direction.webp');
});

void test('a lamp straight above a texel points that texel up, wholly from one side', (): void => {
  const directions: LightDirections = lightDirections(scene([lamp(3.5, 2, 3.5)]));
  const [x, y, z] = aim(directions, 3, 3);
  assert.ok(Math.abs(x ?? 1) < 0.01 && Math.abs(z ?? 1) < 0.01 && (y ?? 0) > 0.99);
  assert.equal(texel(directions, 3, 3)[3], 255);
});

void test('a lamp off to the east leans the texel east and up', (): void => {
  const directions: LightDirections = lightDirections(scene([lamp(7.5, 1, 0.5)]));
  const [x, y, z] = aim(directions, 0, 0);
  assert.ok((x ?? 0) > 0.9);
  assert.ok((y ?? 0) > 0);
  assert.ok(Math.abs(z ?? 1) < 0.02);
});

void test('two equal lamps either side cancel their pull, leaving little to lean on', (): void => {
  const directions: LightDirections = lightDirections(scene([lamp(0.5, 0.5, 3.5), lamp(6.5, 0.5, 3.5)]));
  assert.ok((texel(directions, 3, 3)[3] ?? 255) < 60);
  assert.ok((texel(directions, 0, 3)[3] ?? 0) > 200);
});

void test('a texel past every lamp is left without direction', (): void => {
  const directions: LightDirections = lightDirections(scene([{ ...lamp(0.5, 0.5, 0.5), distance: 2 }]));
  assert.equal(texel(directions, 7, 7)[3], 0);
});

void test('reach follows three.js: inverse power falloff cut smoothly to nothing at the light distance', (): void => {
  const light: BakeLight = lamp(0, 0, 0);
  assert.ok(lightReach(light, 1) > lightReach(light, 2));
  assert.equal(lightReach(light, light.distance), 0);
  assert.equal(lightReach({ ...light, distance: 0 }, 2), 1 / 2 ** light.decay);
});
