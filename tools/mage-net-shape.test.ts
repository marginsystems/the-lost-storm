import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CylinderGeometry } from 'three';
import { must } from '../test/support.ts';
import type { ClothPart, Soup } from './mage-cloth-shape.ts';
import { legCentre, legOnly, NET, netLeg, netPixels, strandDistance, strandShare } from './mage-net-shape.ts';

const LEG = { radius: 0.08, apart: 0.11, tall: 0.8, middle: 0.5 } as const;

function legs(radius: number = LEG.radius, tall: number = LEG.tall, middle: number = LEG.middle): Soup {
  const corners: number[] = [];
  for (const side of [-1, 1]) {
    const pipe = new CylinderGeometry(radius, radius, tall, 64, 20, true).translate(side * LEG.apart, middle, 0).toNonIndexed();
    corners.push(...pipe.getAttribute('position').array);
  }
  return { corners: Float64Array.from(corners) };
}

function netOf(side: 'left' | 'right', boot: Soup | null = null): ClothPart {
  return netLeg(legs(), { side, top: 0.8, floor: 0.2, boot, material: 'net' });
}

function heights(net: ClothPart): readonly number[] {
  return net.positions.filter((_: number, at: number): boolean => at % 3 === 1);
}

void test('a leg is found on its own side of the body', (): void => {
  assert.ok(Math.abs(legCentre(legOnly(legs(), 'left'), 0.5).x - LEG.apart) < 1e-3);
  assert.ok(Math.abs(legCentre(legOnly(legs(), 'right'), 0.5).x + LEG.apart) < 1e-3);
  assert.throws((): unknown => legCentre(legOnly(legs(), 'left'), 2));
});

void test('the net lies just over the skin all the way round and faces outwards', (): void => {
  for (const side of ['left', 'right'] as const) {
    const net: ClothPart = netOf(side);
    const middle: number = side === 'left' ? LEG.apart : -LEG.apart;
    for (let at: number = 0; at < net.positions.length; at += 3) {
      const x: number = must(net.positions[at], 'x') - middle;
      const z: number = must(net.positions[at + 2], 'z');
      const over: number = Math.hypot(x, z) - LEG.radius;
      assert.ok(over > NET.lift / 2 && over < (NET.lift + NET.bandLift) * 1.1, `${side} ${over}`);
      assert.ok(must(net.normals[at], 'normal x') * x + must(net.normals[at + 2], 'normal z') * z > 0);
    }
    const corner = (slot: number): readonly number[] => {
      const index: number = must(net.indices[slot], 'index');
      return net.positions.slice(index * 3, index * 3 + 3);
    };
    const [ax = 0, ay = 0, az = 0] = corner(0);
    const [bx = 0, by = 0, bz = 0] = corner(1);
    const [cx = 0, cy = 0, cz = 0] = corner(2);
    const outX: number = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    const outZ: number = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    assert.ok(outX * (ax - middle) + outZ * az > 0, `the ${side} net is inside out`);
  }
});

void test('the net stops at the top of a boot, and a solid band finishes it above', (): void => {
  const boot: Soup = legs(LEG.radius + 0.001, 0.4, 0.2);
  assert.ok(Math.abs(Math.min(...heights(netOf('left', boot))) - 0.4) <= NET.edgeStep * 1.5);
  assert.ok(Math.abs(Math.min(...heights(netOf('left'))) - 0.2) < 1e-6);
  const net: ClothPart = netOf('left');
  assert.ok(Math.abs(Math.max(...heights(net)) - (0.8 + NET.band)) < 1e-6);
  const band: readonly number[] = net.uvs.slice(-2 * 2 * (NET.columns + 1));
  assert.ok(band.every((value: number): boolean => value === 0));
  assert.equal(strandShare(0, 0), 1);
});

void test('the net closes round the leg with a whole number of meshes', (): void => {
  const net: ClothPart = netOf('left');
  const last: number = NET.columns;
  assert.deepEqual(net.positions.slice(0, 3), net.positions.slice(last * 3, last * 3 + 3));
  assert.equal(must(net.uvs[last * 2], 'u'), NET.meshesAround);
  assert.ok(Number.isInteger(NET.meshesAround));
});

void test('the drawn net repeats without a seam and leaves most of the skin open', (): void => {
  for (let step: number = 0; step < 1; step += 0.05) {
    assert.ok(Math.abs(strandDistance(0, step) - strandDistance(1, step)) < 1e-9);
    assert.ok(Math.abs(strandDistance(step, 0) - strandDistance(step, 1)) < 1e-9);
  }
  assert.equal(strandShare(0, 0), 1);
  assert.equal(strandShare(0.5, 0), 0);
  const size: number = 64;
  const pixels: Uint8Array = netPixels(size);
  assert.equal(pixels.length, size * size * 3);
  let open: number = 0;
  for (let at: number = 0; at < pixels.length; at += 3) if (must(pixels[at], 'red') > 180) open += 1;
  const share: number = open / (size * size);
  assert.ok(share > 0.5 && share < 0.85, `${share} of the skin shows`);
});
