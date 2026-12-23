import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { Group, Vector3 } from 'three';
import type { Object3D } from 'three';
import { BODY_LEAN, createBodyShadow, leanBodyShadows } from './body-shadow.ts';
import type { BodyShadow } from './body-shadow.ts';
import { CONTACT_SHADOW } from './contact-shadow.ts';

const STORM: Readonly<Record<'x' | 'z', number>> = { x: -16, z: 10 };
const SCALE: number = 1.2;

function shadowOf(x: number, z: number): Object3D {
  const world: Group = new Group();
  const root: Group = new Group();
  root.position.set(x, 0, z);
  world.add(root);
  const shadow: BodyShadow = createBodyShadow(root);
  shadow.follow(world, 0, SCALE);
  const spot: Object3D | undefined = world.children.find((child: Object3D): boolean => child !== root);
  if (spot === undefined) throw new Error('no shadow');
  spot.updateMatrixWorld(true);
  return spot;
}

beforeEach((): void => leanBodyShadows(null));
afterEach((): void => leanBodyShadows(null));

void test('with real shadows on, the spot under a body stays round and centred', (): void => {
  const spot: Object3D = shadowOf(3, 4);
  assert.deepEqual([spot.position.x, spot.position.z], [3, 4]);
  assert.equal(spot.scale.x, spot.scale.z);
  assert.equal(spot.rotation.y, 0);
});

void test('without real shadows the spot stretches away from the storm light', (): void => {
  leanBodyShadows(STORM);
  const spot: Object3D = shadowOf(3, 4);
  assert.ok(spot.position.x > 3 && spot.position.z < 4);
  const tip: Vector3 = new Vector3(0, 0, CONTACT_SHADOW.radius).applyMatrix4(spot.matrixWorld).sub(new Vector3(3, 0, 4));
  const along: number = (tip.x * -STORM.x + tip.z * -STORM.z) / (Math.hypot(tip.x, tip.z) * Math.hypot(STORM.x, STORM.z));
  assert.ok(along > 0.999, `${along}`);
  assert.ok(spot.scale.z > spot.scale.x * 1.5);
});

void test('a leaning spot still lies under the feet', (): void => {
  const { long, away }: Readonly<Record<'long' | 'away', number>> = BODY_LEAN;
  assert.ok(away < CONTACT_SHADOW.radius * long * 0.5);
});

void test('a light straight above leans nothing', (): void => {
  leanBodyShadows({ x: 0, z: 0 });
  const spot: Object3D = shadowOf(1, 1);
  assert.deepEqual([spot.position.x, spot.position.z], [1, 1]);
});
