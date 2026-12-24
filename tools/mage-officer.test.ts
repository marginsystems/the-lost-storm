import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { roomy } from './mage-officer.ts';

function roomAt(x: number, y: number, z: number = 0.12): Vector3 {
  const at: Vector3 = new Vector3(x, y, z);
  return roomy(at).clone().sub(at);
}

void test('the shirt has room between the edges of the jacket, and only forward', (): void => {
  const middle: Vector3 = roomAt(0, 1.15);
  assert.deepEqual([middle.x, middle.y], [0, 0]);
  assert.ok(middle.z > 0.006 && middle.z < 0.012, `${middle.z}`);
  for (const [where, room] of Object.entries({ underTheJacket: roomAt(0.06, 1.15), underTheOtherSide: roomAt(-0.06, 1.15), atTheBelt: roomAt(0, 1.08), atTheThroat: roomAt(0, 1.22), behind: roomAt(0, 1.15, -0.1) })) assert.equal(room.length(), 0, where);
});

void test('the room fades towards the jacket and towards both ends without a step', (): void => {
  for (let step: number = 0; step < 60; step += 1) {
    const [here, next]: readonly [number, number] = [roomAt(step / 1000, 1.15).z, roomAt((step + 1) / 1000, 1.15).z];
    assert.ok(next <= here && here - next < 0.0008, `${step} mm from the middle`);
  }
  for (let y: number = 1.08; y < 1.22; y += 0.001) assert.ok(Math.abs(roomAt(0, y + 0.001).z - roomAt(0, y).z) < 0.0008, `at ${y}`);
});
