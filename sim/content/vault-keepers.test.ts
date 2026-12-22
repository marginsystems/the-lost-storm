import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arena, ARENA_CONTENT } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import { distance } from '../math.ts';
import { isWalkable } from '../nav/grid.ts';
import { zoneGrid } from '../nav/marker-bodies.ts';
import { VAULT_RADIUS } from './regalia.ts';
import type { Content, ZoneDef, ZoneNpc, ZoneProp } from './types.ts';
import { KEEPER, withVaultKeepers } from './vault-keepers.ts';

const seal: ZoneProp = { prop: 'cache_jug', x: 6, z: 6, y: 0, rotationDegrees: 0, when: [], discovery: { flag: 'lock', note: 'Open' } };
const vault: ZoneProp = { ...seal, prop: 'cache_gold_bag', x: 14, z: 14, vault: { form: 'kiln', seal: 'lock' }, when: [{ type: 'flag', flag: 'lock', is: 'yes', not: false }], discovery: { flag: 'gold', note: 'Found' } };

function settled(props: readonly ZoneProp[]): { readonly content: Content; readonly zone: ZoneDef } {
  const zone: ZoneDef = { ...arena(28).zone, npcs: [], props };
  const content: Content = withVaultKeepers({ ...ARENA_CONTENT, zones: new Map<string, ZoneDef>([[zone.id, zone]]) });
  return { content, zone: must(content.zones.get(zone.id), 'zone') };
}

void test('a vault gets its keeper on open ground beside it, clear of the vessels', (): void => {
  const open: ZoneNpc = must(settled([seal, vault]).zone.npcs[0], 'keeper');
  const vessel: ZoneProp = { ...seal, x: open.x, z: open.z };
  const { content, zone } = settled([seal, vault, vessel]);
  const keeper: ZoneNpc = must(zone.npcs[0], 'keeper');
  assert.equal(keeper.npc, 'vault_keeper');
  assert.equal(keeper.ward, false);
  assert.ok(distance(keeper, vault) > VAULT_RADIUS + 1);
  assert.ok(distance(keeper, vessel) >= KEEPER.vesselGap);
  assert.ok(isWalkable(zoneGrid(content, zone), keeper.x, keeper.z));
});

void test('a zone without a vault gets no keeper', (): void => {
  assert.deepEqual(settled([seal]).zone.npcs, []);
});
