import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arena, ARENA_CONTENT } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import type { Condition, NpcDef, ObjectiveDef, QuestDef, ZoneDef, ZoneProp } from '../content/types.ts';
import { holds } from './conditions.ts';
import { nextTalk } from './dialogue.ts';
import type { World } from './types.ts';
import { vaultState, zoneVault } from './vault-state.ts';
import { enterZone } from './zones.ts';

const flag = (name: string): Condition => ({ type: 'flag', flag: name, is: 'yes', not: false });
const note: ZoneProp = { prop: 'cache_jug', x: 6, z: 6, y: 0, rotationDegrees: 0, when: [], discovery: { flag: 'note', note: 'Read' } };
const vault: ZoneProp = { ...note, prop: 'cache_gold_bag', x: 14, z: 7, vault: { form: 'kiln', seal: 'second' }, when: [flag('second')], discovery: { flag: 'gold', note: 'Found' } };

function sealedWorld(props: readonly ZoneProp[]): World {
  const template: QuestDef = must([...ARENA_CONTENT.quests.values()][0], 'a quest');
  const objective: ObjectiveDef = must(template.objectives[0], 'an objective');
  const quest: QuestDef = { ...template, id: 'hunt', when: [flag('note')], objectives: [{ ...objective, id: 'one', when: [flag('first')] }, { ...objective, id: 'two', when: [flag('second')] }] };
  const world: World = arena(28, { ...ARENA_CONTENT, quests: new Map<string, QuestDef>([...ARENA_CONTENT.quests, [quest.id, quest]]) });
  const zone: ZoneDef = { ...world.zone, props };
  enterZone(world, zone, { type: 'start' });
  world.player.quests = {};
  return world;
}

function stateOf(world: World): string {
  return vaultState(world, must(zoneVault(world.zone), 'vault'));
}

void test('a vault says where its search stands from the note to the open door', (): void => {
  const world: World = sealedWorld([note, vault]);
  assert.equal(stateOf(world), 'here');
  assert.equal(stateOf(sealedWorld([vault])), 'elsewhere');
  world.player.quests = { hunt: 0 };
  assert.equal(stateOf(world), 'twin');
  world.player.quests = { hunt: 1 };
  assert.equal(stateOf(world), 'ready');
  world.player.flags['second'] = 'yes';
  assert.equal(stateOf(world), 'open');
});

void test('a vault condition reads the state and the form, and fails where no vault stands', (): void => {
  const world: World = sealedWorld([note, vault]);
  assert.equal(holds(world, { type: 'vault', is: 'here', form: 'kiln', not: false }), true);
  assert.equal(holds(world, { type: 'vault', is: null, form: 'folio', not: false }), false);
  assert.equal(holds(world, { type: 'vault', is: 'open', form: null, not: true }), true);
  assert.equal(holds(sealedWorld([note]), { type: 'vault', is: null, form: null, not: false }), false);
});

void test('the locksmith introduces the vault once and then always has a hint that fits', (): void => {
  const world: World = sealedWorld([note, vault]);
  const keeper: NpcDef = must(world.content.npcs.get('vault_keeper'), 'vault_keeper');
  assert.equal(nextTalk(world, keeper)?.id, 'vault_keeper_intro_kiln');
  world.player.heard.push('vault_keeper_intro_kiln');
  const told = (): string | undefined => nextTalk(world, keeper)?.id;
  assert.equal(told(), 'vault_keeper_here');
  world.player.quests = { hunt: 0 };
  assert.equal(told(), 'vault_keeper_twin');
  world.player.quests = { hunt: 1 };
  assert.equal(told(), 'vault_keeper_ready_kiln');
  world.player.flags['second'] = 'yes';
  assert.equal(told(), 'vault_keeper_open');
});
