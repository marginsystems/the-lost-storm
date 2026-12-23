import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BufferAttribute, BufferGeometry, InterleavedBufferAttribute } from 'three';
import { CustomBlending } from 'three';
import type { ShoreRoom } from '../../sim/content/story-types.ts';
import type { GroundParts } from './shore-ground.ts';
import { landOrder, SHORE_GROUND, ShoreGroundMaterial, shoreGroundGeometry, splitGround } from './shore-ground.ts';
import { SHORE_SEA_LOOK, SHORE_SOLID_FROM } from './shore-sea-shader.ts';
import { VOID_VIEW } from './void-view.ts';

const room: ShoreRoom = { half: 26, depth: 62, margin: 6 };

function lowestZ(geometry: BufferGeometry): number {
  const positions: BufferAttribute | InterleavedBufferAttribute = geometry.getAttribute('position');
  return Math.min(...Array.from(geometry.getIndex()?.array ?? [], (corner: number): number => positions.getZ(corner)));
}

void test('solid land never holds a point where the sea still thins into the mist, so nothing is missing behind it', (): void => {
  const whole: BufferGeometry = shoreGroundGeometry(room);
  const { land, edge }: GroundParts = splitGround(whole, SHORE_SOLID_FROM);
  assert.ok(SHORE_SOLID_FROM - SHORE_SEA_LOOK.mist.sway / 2 >= SHORE_SEA_LOOK.mist.to);
  assert.ok(lowestZ(land) >= SHORE_SOLID_FROM);
  assert.equal(lowestZ(edge), SHORE_GROUND.from);
  assert.equal((land.getIndex()?.count ?? 0) + (edge.getIndex()?.count ?? 0), whole.getIndex()?.count);
});

void test('solid land is drawn before the mist floor, which then stays unshaded under it, and thin land after it', (): void => {
  const floor: number = VOID_VIEW.groundOrder;
  assert.ok(landOrder(1) < floor);
  for (const share of [0, 0.5, 0.999]) assert.ok(landOrder(share) > floor, `${share}`);
  const material: ShoreGroundMaterial = new ShoreGroundMaterial({});
  assert.equal(material.transparent, false);
  assert.equal(material.blending, CustomBlending);
});

void test('the detail of the ground is a switch that compiles once a change, and none without one', (): void => {
  const material: ShoreGroundMaterial = new ShoreGroundMaterial({});
  const fine = (): boolean => material.fine;
  assert.equal(fine(), false);
  const start: number = material.version;
  material.setFine(false);
  assert.equal(material.version, start);
  material.setFine(true);
  assert.equal(fine(), true);
  assert.equal(material.version, start + 1);
  assert.ok('STANDARD' in (material.defines ?? {}));
  material.setFine(false);
  assert.equal(fine(), false);
});
