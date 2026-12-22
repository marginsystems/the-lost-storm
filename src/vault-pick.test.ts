import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arena } from '../test/arena-support.ts';
import { must } from '../test/support.ts';
import type { ZoneNpc, ZoneProp } from '../sim/content/types.ts';
import type { World } from '../sim/world/types.ts';
import { enterZone } from '../sim/world/zones.ts';
import { vaultKeeperAt } from './vault-pick.ts';

const prop: ZoneProp = { prop: 'cache_gold_bag', x: 14, z: 7, y: 0, rotationDegrees: 0, when: [{ type: 'flag', flag: 'lock', is: 'yes', not: false }], vault: { form: 'kiln', seal: 'lock' } };
const keeper: ZoneNpc = { npc: 'vault_keeper', x: 17, z: 7, facingDegrees: 0, when: [], leave: 0, ward: false };

const away = (): null => null;

void test('a press on a sealed vault, on its walls or its lid, reaches the locksmith until it opens', (): void => {
  const world: World = arena(28);
  enterZone(world, { ...world.zone, props: [prop], npcs: [keeper] }, { type: 'start' });
  assert.equal(must(vaultKeeperAt(world, { x: 15, z: 7 }, away), 'keeper').def.id, 'vault_keeper');
  assert.equal(must(vaultKeeperAt(world, { x: 10, z: 3 }, (): { x: number; z: number } => ({ x: 14, z: 7 })), 'keeper').def.id, 'vault_keeper');
  assert.equal(vaultKeeperAt(world, { x: 10, z: 3 }, away), null);
  world.player.flags['lock'] = 'yes';
  assert.equal(vaultKeeperAt(world, { x: 15, z: 7 }, away), null);
});
