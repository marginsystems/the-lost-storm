import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BufferAttribute, BufferGeometry, InterleavedBufferAttribute } from 'three';
import type { ShoreRoom } from '../../sim/content/story-types.ts';
import { acrossLines, bankHeight, SHORE_BANK, SHORE_GROUND, SHORE_NOISE, shoreGroundGeometry, shoreNoisePixels } from './shore-ground.ts';

const room: ShoreRoom = { half: 26, depth: 62, margin: 6 };

void test('the ground is flat everywhere the hero can walk', (): void => {
  for (let x: number = -room.half; x <= room.half; x += 2) for (let z: number = SHORE_GROUND.from; z <= room.depth; z += 2) assert.equal(bankHeight(x, z, room), 0);
  assert.equal(bankHeight(400, 400, null), 0);
});

void test('the land past the walls climbs, never so steeply that it hides the hero from the camera, and drops back to the water', (): void => {
  for (const side of [-1, 1]) {
    for (let z: number = SHORE_BANK.seaTo; z <= room.depth; z += 3) {
      assert.ok(bankHeight(side * (room.half + 12), z, room) > 1.5);
      for (let out: number = 1; out < SHORE_GROUND.half - room.half; out += 1) assert.ok(bankHeight(side * (room.half + out), z, room) < out * 0.75);
    }
    assert.equal(bankHeight(side * 60, SHORE_GROUND.from, room), 0);
  }
  assert.ok(bankHeight(0, room.depth + 15, room) > 1.5);
});

void test('the ground covers the whole view past the walkable room, with its normals pointing up', (): void => {
  const geometry: BufferGeometry = shoreGroundGeometry(room);
  const positions: BufferAttribute | InterleavedBufferAttribute = geometry.getAttribute('position');
  const normals: BufferAttribute | InterleavedBufferAttribute = geometry.getAttribute('normal');
  let widest: number = 0;
  let farthest: number = 0;
  for (let index: number = 0; index < positions.count; index += 1) {
    widest = Math.max(widest, positions.getX(index));
    farthest = Math.max(farthest, positions.getZ(index));
    assert.ok(normals.getY(index) > 0.6);
  }
  assert.ok(widest >= room.half + 40);
  assert.ok(farthest >= room.depth + 40);
  geometry.dispose();
});

void test('the lines across the ground rise in order and never repeat, so no strip has zero width', (): void => {
  const lines: number[] = acrossLines(27.5);
  lines.forEach((line: number, index: number): void => {
    if (index > 0) assert.ok(line > (lines[index - 1] ?? Infinity));
  });
});

void test('the noise that breaks up the ground runs across its own edges without a seam and uses its full range', (): void => {
  const pixels: Uint8Array = shoreNoisePixels();
  const size: number = SHORE_NOISE.size;
  const at = (x: number, y: number): number => pixels[(y * size + x) * 4] ?? 0;
  let inside: number = 0;
  let seam: number = 0;
  let most: number = 0;
  let least: number = 255;
  for (let y: number = 0; y < size; y += 1) {
    seam = Math.max(seam, Math.abs(at(0, y) - at(size - 1, y)));
    for (let x: number = 1; x < size; x += 1) {
      inside = Math.max(inside, Math.abs(at(x, y) - at(x - 1, y)));
      most = Math.max(most, at(x, y));
      least = Math.min(least, at(x, y));
    }
  }
  assert.ok(seam <= inside);
  assert.equal(most, 255);
  assert.equal(least, 0);
});
