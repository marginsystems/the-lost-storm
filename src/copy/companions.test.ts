import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { joinParty } from '../../sim/world/party-join.ts';
import type { PlayerState, World } from '../../sim/world/types.ts';
import { worldIn } from '../../test/support.ts';
import { companions } from './companions.ts';
import type { Companions } from './companions.ts';

void test('companions glide between snapshots and snap on teleport without corrupting deltas', (): void => {
  const world: World = worldIn(loadContent(), 'under_hall', 5);
  const guest: PlayerState = joinParty(world, null, { x: 1, z: 1 });
  const view: Companions = companions(world);
  view.sample(0);
  guest.pos = { x: 2, z: 1 };
  view.sample(40);
  view.show(60);
  assert.equal(guest.pos.x, 1.5);
  view.restore();
  assert.equal(guest.pos.x, 2);
  guest.pos = { x: 10, z: 1 };
  view.sample(80);
  view.show(80);
  assert.equal(guest.pos.x, 10);
});
