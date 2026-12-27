import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, InterleavedBufferAttribute } from 'three';
import type { Contact } from './hit-matter.ts';
import { createHitBurst, HIT_BURST } from './hit-burst.ts';

const HEAVY: Contact = { x: 2, z: 3, dirX: 0, dirZ: 1, material: 'armour', weight: 1, crit: true, tint: 0xffffff };

void test('hitBurst tracks active instanceCount and skips uploads and mote allocation while saturated', (): void => {
  let rolls: number = 0;
  const hits = createHitBurst(new Group(), (): number => {
    rolls += 1;
    return 0.5;
  });
  const from = hits.mesh.geometry.getAttribute('iFrom');
  assert.ok(from instanceof InterleavedBufferAttribute);
  const buffer = from.data;
  assert.equal(hits.mesh.geometry.instanceCount, 0);

  hits.strike(HEAVY, 1);
  const afterFirst: number = hits.mesh.geometry.instanceCount;
  assert.ok(afterFirst > 0 && afterFirst < HIT_BURST.capacity);

  for (let i: number = 0; i < 60; i += 1) hits.strike(HEAVY, 1);
  assert.equal(hits.mesh.geometry.instanceCount, HIT_BURST.capacity);

  buffer.clearUpdateRanges();
  const versionFull: number = buffer.version;
  const rollsFull: number = rolls;
  hits.strike(HEAVY, 1);
  hits.scatter(2, 3, []);
  assert.equal(buffer.version, versionFull);
  assert.equal(buffer.updateRanges.length, 0);
  assert.equal(rolls, rollsFull);

  hits.update(2);
  assert.equal(hits.mesh.visible, false);
  assert.equal(hits.mesh.geometry.instanceCount, 0);

  hits.strike(HEAVY, 1);
  assert.ok(hits.mesh.geometry.instanceCount > 0 && hits.mesh.geometry.instanceCount < HIT_BURST.capacity);
  assert.equal(buffer.version, versionFull + 1);
});
