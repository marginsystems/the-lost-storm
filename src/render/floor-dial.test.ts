import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import { createFloorDial, dialGeometry, dialHands, dialUp, FLOOR_DIAL, floorDialOf, patchDialShader } from './floor-dial.ts';
import { GROUND_ORDER } from './ground.ts';
import { patchGroundShader } from './wet-ground.ts';

const CONTENT: Content = loadContent();

function zoneOf(id: string): ZoneDef {
  const zone: ZoneDef | undefined = CONTENT.zones.get(id);
  if (zone === undefined) throw new Error(id);
  return zone;
}

void test('twelve o’clock points up the screen when a dial turns with the camera', () => {
  const up = dialUp(45);
  assert.ok(up.x < -0.7 && up.y < -0.7);
  assert.ok(dialUp(0).y < -0.99);
});

void test('the hands turn clockwise from twelve', () => {
  const hands = dialHands(3, 30);
  assert.ok(Math.abs(hands.x - 1) < 1e-9 && Math.abs(hands.y) < 1e-9);
  assert.ok(Math.abs(hands.z) < 1e-9 && Math.abs(hands.w + 1) < 1e-9);
});

void test('only a zone with a dial gets one', () => {
  assert.equal(createFloorDial(CONTENT, zoneOf('hideout')), null);
  assert.equal(floorDialOf('hall_of_time')?.id, 'hall_of_time');
});

void test('the dial lies flat just over the floor layers and faces up', () => {
  const dial = floorDialOf('hall_of_time');
  assert.ok(dial !== null);
  const geometry = dialGeometry(dial, zoneOf('hall_of_time').floorHeight + FLOOR_DIAL.lift);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  assert.ok(box !== null && box.max.y === box.min.y && box.min.y > zoneOf('hall_of_time').floorHeight);
  assert.ok(Math.abs(box.max.x - box.min.x - dial.radius * 2) < 1e-4);
  const at = geometry.getAttribute('position');
  const order = [0, 1, 2].map((index: number): number => geometry.getIndex()?.getX(index) ?? 0);
  const [a = 0, b = 0, c = 0] = order;
  const turn: number = (at.getZ(b) - at.getZ(a)) * (at.getX(c) - at.getX(a)) - (at.getX(b) - at.getX(a)) * (at.getZ(c) - at.getZ(a));
  assert.ok(turn > 0);
  assert.ok(FLOOR_DIAL.order > GROUND_ORDER.overlay);
});

void test('the dial is cut into the wet floor shader, colour before light and relief after the stone', () => {
  const shader = { vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
  patchGroundShader(shader, 0.5);
  patchDialShader(shader);
  const source: string = shader.fragmentShader;
  const order: number[] = ['float dialNumeral(', 'vec2 dialFrom', 'metalnessFactor = mix(', 'vec2 dialSlope', '#include <emissivemap_fragment>', '#include <lights_physical_fragment>'].map((part: string): number => source.indexOf(part));
  assert.ok(order.every((at: number): boolean => at > 0));
  assert.deepEqual(order, order.toSorted((a: number, b: number): number => a - b));
});
