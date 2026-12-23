import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera } from 'three';
import { loadContent } from '../sim/content/content.ts';
import type { Content } from '../sim/content/types.ts';
import type { Vec2 } from '../sim/math.ts';
import type { WorldEvent } from '../sim/world/types.ts';
import { must } from '../test/support.ts';
import type { EdgePlace } from './hurt-edge.ts';
import { blowsOn, edgeOf, edgePlace, edgeStrength, HURT_EDGE } from './hurt-edge.ts';
import { CAMERA, createIsoCamera } from './render/iso-camera.ts';

const HERO: number = 7;
const content: Content = loadContent();

function blow(direction: Vec2, dealt: number, changes: Partial<Extract<WorldEvent, { type: 'damage' }>> = {}): WorldEvent {
  return { type: 'damage', targetId: HERO, sourceId: HERO + 2, targetTeam: 'player', amount: dealt, dealt, crit: false, killed: false, pos: { x: 0, z: 0 }, direction, skill: must(content.skills.get('cleave'), 'cleave'), burn: false, shoveGraced: false, ...changes };
}

void test('the edge lights up on the side the blow came from', (): void => {
  const left = edgePlace(-30, 0);
  const right = edgePlace(30, 0);
  const above = edgePlace(0, -12);
  const below = edgePlace(0, 12);
  assert.ok(left.x < 0 && left.y === 50);
  assert.ok(right.x > 100 && right.y === 50);
  assert.ok(above.y < 0 && above.x === 50);
  assert.ok(below.y > 100 && below.x === 50);
});

void test('a blow with no direction lights the bottom of the screen', (): void => {
  assert.deepEqual(edgePlace(0, 0), { x: 50, y: 50 + HURT_EDGE.lean });
});

void test('a blow that takes more life burns brighter, a scratch still shows, and nothing fills the screen', (): void => {
  assert.equal(edgeStrength(0, false), HURT_EDGE.weakest);
  assert.ok(edgeStrength(0.2, false) > edgeStrength(0.04, false) + 0.3);
  assert.equal(edgeStrength(5, false), HURT_EDGE.strongest);
});

void test('softened flashes keep the hint and lose most of its strength', (): void => {
  for (const share of [0, 0.1, 1]) assert.ok(edgeStrength(share, true) <= edgeStrength(share, false) * 0.5 && edgeStrength(share, true) > 0);
});

void test('a blow that pushes the hero to the right of the screen came from the left, and lights the left', (): void => {
  const view: PerspectiveCamera = new PerspectiveCamera(CAMERA.fov, 16 / 9, 0.1, 200);
  const camera = createIsoCamera(view, { width: 1280, height: 720 }, (): boolean => false);
  camera.snap(4, -3);
  const yaw: number = (CAMERA.yawDegrees * Math.PI) / 180;
  const right = { x: Math.cos(yaw), z: -Math.sin(yaw) };
  const pushedRight: EdgePlace = edgeOf({ ...right, taken: 5 }, { x: 4, z: -3 }, camera);
  const pushedLeft: EdgePlace = edgeOf({ x: -right.x, z: -right.z, taken: 5 }, { x: 4, z: -3 }, camera);
  assert.ok(pushedRight.x < 0 && Math.abs(pushedRight.y - 50) < 5);
  assert.ok(pushedLeft.x > 100 && Math.abs(pushedLeft.y - 50) < 5);
});

void test('two blows from opposite sides in one frame light two edges and never cancel out', (): void => {
  const sides = blowsOn([blow({ x: 1, z: 0 }, 4), blow({ x: -1, z: 0 }, 9)], HERO);
  assert.deepEqual(sides, [
    { x: -9, z: 0, taken: 9 },
    { x: 4, z: 0, taken: 4 },
  ]);
});

void test('blows from nearly the same side add up to one stronger edge', (): void => {
  const sides = blowsOn([blow({ x: 1, z: 0 }, 4), blow({ x: 0.9, z: 0.4 }, 4)], HERO);
  assert.equal(sides.length, 1);
  assert.equal(sides[0]?.taken, 8);
});

void test('a crowd lights no more edges than there are layers, the strongest first', (): void => {
  const around: WorldEvent[] = [0, 1, 2, 3, 4].map((turn: number): WorldEvent => blow({ x: Math.sin((turn * Math.PI * 2) / 5), z: Math.cos((turn * Math.PI * 2) / 5) }, turn + 1));
  const sides = blowsOn(around, HERO);
  assert.deepEqual(sides.map((side): number => side.taken), [5, 4, 3]);
});

void test('burns, blows on others and blows that take nothing light no edge', (): void => {
  assert.deepEqual(blowsOn([blow({ x: 1, z: 0 }, 4, { burn: true }), blow({ x: 1, z: 0 }, 4, { targetId: HERO + 1 }), blow({ x: 1, z: 0 }, 0)], HERO), []);
});
