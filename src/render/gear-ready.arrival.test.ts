import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Mesh, MeshStandardMaterial } from 'three';
import { freshMeshes } from './gear-ready.ts';

void test('a new visitor prepares every mesh without computing material keys for an empty comparison', (): void => {
  const coat: MeshStandardMaterial = new MeshStandardMaterial();
  let reads: number = 0;
  coat.customProgramCacheKey = (): string => {
    reads += 1;
    return 'coat';
  };
  const shirt: Mesh = new Mesh(undefined, coat);
  const sleeve: Mesh = new Mesh(undefined, coat);
  const visitor: Group = new Group().add(shirt.add(sleeve));
  assert.deepEqual(freshMeshes(visitor, new Group()), [shirt, sleeve]);
  const firstReads: number = reads;
  assert.deepEqual(freshMeshes(visitor, new Mesh(undefined, coat)), []);
  assert.equal(firstReads, 0);
  assert.ok(reads > firstReads);
});
