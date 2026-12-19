import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arena } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import type { ZoneDef, ZoneProp } from '../content/types.ts';
import { isWalkable } from '../nav/grid.ts';
import { cacheAt, openCache } from './caches.ts';
import type { World } from './types.ts';
import { enterZone } from './zones.ts';

void test('a seal opens only its own solid vault and the passage persists on return', (): void => {
  const world: World = arena(28);
  const seal: ZoneProp = { x: 8, z: 7, y: 0, rotationDegrees: 0, prop: 'cache_jug', when: [], discovery: { flag: 'lock', note: 'Open' } };
  const vault: ZoneProp = { ...seal, x: 14, z: 7, vault: { form: 'kiln', seal: 'lock' }, when: [{ type: 'flag', flag: 'lock', is: 'yes', not: false }], discovery: { flag: 'treasure', note: 'Gold' } };
  const zone: ZoneDef = { ...world.zone, props: [seal, vault, { ...vault, x: 20, vault: { form: 'folio', seal: 'other' }, when: [{ type: 'flag', flag: 'other', is: 'yes', not: false }] }] };
  enterZone(world, zone, { type: 'start' });
  assert.equal(isWalkable(world.grid, 14, 7), false);
  assert.equal(cacheAt(world, 1), null);
  openCache(world, must(cacheAt(world, 0), 'seal'));
  assert.equal(isWalkable(world.grid, 14, 7), true);
  assert.equal(isWalkable(world.grid, 20, 7), false);
  assert.ok(cacheAt(world, 1));
  enterZone(world, zone, { type: 'start' });
  assert.equal(isWalkable(world.grid, 14, 7), true);
  assert.equal(isWalkable(world.grid, 20, 7), false);
});
