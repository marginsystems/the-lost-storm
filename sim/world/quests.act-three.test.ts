import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, withoutGlitches, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, ObjectiveDef, QuestDef, ZoneExit, ZoneProp } from '../content/types.ts';
import { directionOf } from '../math.ts';
import type { SaveData } from '../save.ts';
import { readSave, toSave } from '../save.ts';
import { stepBosses } from './boss.ts';
import { kill } from './combat.ts';
import { allHold, questState } from './conditions.ts';
import { createWorld } from './create.ts';
import { nextTalk } from './dialogue.ts';
import { exitShown } from './exits.ts';
import { joinParty } from './party-join.ts';
import { stepWorld } from './step.ts';
import { setFlags } from './story.ts';
import type { GroundItem, MomentState, MonsterState, PlayerState, World, WorldEvent } from './types.ts';

const CONTENT: Content = loadContent();
const DT: number = 1 / 60;

interface CrossingChoice {
  readonly exit: string;
  readonly other: string;
  readonly landing: string;
  readonly flag: string;
}

const CHOICES: readonly CrossingChoice[] = [
  { exit: 'release', other: 'seal', landing: 'from_open_crossing', flag: 'released' },
  { exit: 'seal', other: 'release', landing: 'from_sheltered_passage', flag: 'sealed' },
];

function exitOf(world: World, id: string): ZoneExit {
  return must(world.zone.exits.find((exit: ZoneExit): boolean => exit.id === id), id);
}

function stand(world: World, x: number, z: number): void {
  world.player.pos = { x, z };
  world.player.path = [];
  world.player.intent = { type: 'idle' };
}

function travel(world: World, id: string): WorldEvent[] {
  const exit: ZoneExit = exitOf(world, id);
  stand(world, exit.x, exit.z);
  return stepWorld(world, [{ type: 'travel', exit: id }], DT);
}

function victory(world: World, id: string): WorldEvent[] {
  const monster: MonsterState = must(world.monsters.find((entry: MonsterState): boolean => entry.alive && entry.def.id === id), id);
  world.events = [];
  kill(world, monster, directionOf(0));
  stepBosses(world);
  return [...world.events, ...stepWorld(world, [], DT)];
}

function partsOfActThree(restraint: number = 0): World {
  const world: World = withoutGlitches(worldIn(CONTENT, 'the_search', 55));
  world.player.level = 50;
  world.player.tally.restraint = restraint;
  setFlags(world, { opening: 'begun', first_choice: 'took_journal', loom_defeated: 'defeated', warden_returned: 'returned', seeker_stand: 'stood' });
  const storm: QuestDef = must(CONTENT.quests.get('the_storm'), 'the Storm');
  world.player.quests[storm.id] = storm.objectives.findIndex((objective: ObjectiveDef): boolean => objective.id === 'seeker');
  assert.equal(exitShown(world, exitOf(world, 'down')), false);
  travel(world, 'down');
  assert.equal(world.zone.id, 'the_search');
  const end: WorldEvent[] = victory(world, 'the_seeker');
  assert.ok(end.some((event: WorldEvent): boolean => event.type === 'act_ended' && event.act === 'act_2'));
  assert.equal(questState(world, 'a_way_out'), 'active');
  assert.equal(exitShown(world, exitOf(world, 'down')), true);
  travel(world, 'down');
  assert.equal(world.zone.id, 'lampbreak_road');
  travel(world, 'down');
  assert.equal(world.zone.id, 'sluice_yard');
  travel(world, 'down');
  assert.equal(world.zone.id, 'sluice_yard');
  victory(world, 'sluice_warden');
  travel(world, 'down');
  assert.equal(world.zone.id, 'holding_vault');
  travel(world, 'down');
  assert.equal(world.zone.id, 'holding_vault');
  assert.equal(world.player.flags['vault_seen'], 'seen');
  assert.equal(questState(world, 'a_way_out'), 'done');
  travel(world, 'down');
  assert.equal(world.zone.id, 'crossing_works');
  travel(world, 'down');
  assert.equal(world.zone.id, 'crossing_works');
  victory(world, 'crossing_marshal');
  travel(world, 'down');
  assert.equal(world.zone.id, 'the_threshold');
  return world;
}

function finished(events: readonly WorldEvent[]): number {
  return events.filter((event: WorldEvent): boolean => event.type === 'act_ended' && event.act === 'act_3').length;
}

function legendaries(world: World): GroundItem[] {
  return world.ground.filter((ground: GroundItem): boolean => ground.content.kind === 'item' && ground.content.item.rarity === 'stormtouched');
}

for (const choice of CHOICES) {
  void test(`Act III follows the Calm and the ${choice.exit} route stays chosen on a return or reload`, (): void => {
    const world: World = partsOfActThree();
    assert.equal(exitShown(world, exitOf(world, choice.exit)), false);
    assert.equal(finished(travel(world, choice.exit)), 0);
    assert.equal(world.zone.id, 'the_threshold');
    assert.equal(world.player.flags['threshold_choice'], undefined);
    assert.equal(finished(victory(world, 'threshold_custodian')), 0);
    assert.equal(exitShown(world, exitOf(world, choice.exit)), true);
    assert.equal(exitShown(world, exitOf(world, choice.other)), true);
    assert.equal(finished(travel(world, choice.exit)), 1);
    assert.equal(world.zone.id, 'the_landing');
    assert.equal(world.player.flags['threshold_choice'], choice.flag);
    assert.equal(questState(world, 'the_shared_threshold'), 'done');
    assert.equal(world.monsters.length, 0);
    assert.equal(world.zone.props.filter((entry: ZoneProp): boolean => entry.prop.startsWith('held_') && allHold(world, entry.when)).length, 3);
    const save: SaveData = must(readSave(CONTENT, toSave(world)), 'a saved crossing');
    const reloaded: World = withoutGlitches(createWorld(CONTENT, { seed: 12, save }));
    assert.equal(reloaded.player.flags['threshold_choice'], choice.flag);
    assert.equal(questState(reloaded, 'the_shared_threshold'), 'done');
    travel(reloaded, choice.landing);
    assert.equal(reloaded.zone.id, 'the_threshold');
    assert.equal(exitShown(reloaded, exitOf(reloaded, choice.other)), false);
    travel(reloaded, choice.other);
    assert.equal(reloaded.zone.id, 'the_threshold');
    assert.equal(finished(travel(reloaded, choice.exit)), 0);
    assert.equal(reloaded.player.flags['threshold_choice'], choice.flag);
  });
}

void test('a completed Act II save can start Act III without replaying the Seeker', (): void => {
  const before: World = withoutGlitches(worldIn(CONTENT, 'the_search', 12));
  const legacy: SaveData = toSave(before);
  const save: SaveData = must(readSave(CONTENT, { ...legacy, flags: { ...legacy.flags, seeker_defeated: 'defeated' } }), 'the old save');
  const world: World = withoutGlitches(createWorld(CONTENT, { seed: 12, save }));
  assert.equal(questState(world, 'a_way_out'), 'active');
  assert.equal(exitShown(world, exitOf(world, 'down')), true);
  assert.equal(finished(travel(world, 'down')), 0);
  assert.equal(world.zone.id, 'lampbreak_road');
});

void test('Lampbreak Road opens with a peaceful moment the hero can leave untouched', (): void => {
  for (const seed of [1, 4, 8]) {
    const world: World = worldIn(CONTENT, 'lampbreak_road', seed);
    const moment: MomentState = must(world.moments[0], 'a moment in the courtyard');
    assert.equal(moment.combat, false);
    assert.notEqual(moment.def.chest, null);
  }
});

void test('the Landing offers a single Legendary at fifteen restraint and gives none at fourteen', (): void => {
  for (const restraint of [14, 15]) {
    const world: World = partsOfActThree(restraint);
    victory(world, 'threshold_custodian');
    travel(world, 'release');
    assert.equal(questState(world, 'left_for_others'), restraint === 15 ? 'active' : 'locked');
    stand(world, 34.5, 22);
    stepWorld(world, [], DT);
    assert.equal(legendaries(world).length, restraint === 15 ? 1 : 0);
    travel(world, 'from_open_crossing');
    travel(world, 'release');
    stand(world, 34.5, 22);
    stepWorld(world, [], DT);
    assert.equal(legendaries(world).length, restraint === 15 ? 1 : 0);
  }
});

void test('a party cannot grant a newcomer a choice or overwrite someone’s completed crossing', (): void => {
  const world: World = partsOfActThree();
  victory(world, 'threshold_custodian');
  const newcomer: PlayerState = joinParty(world, null, { x: 29, z: 50 });
  assert.ok(travel(world, 'release').some((event: WorldEvent): boolean => event.type === 'exit_locked'));
  assert.equal(world.zone.id, 'the_threshold');
  assert.equal(newcomer.flags['threshold_choice'], undefined);
  newcomer.flags['threshold_custodian_defeated'] = 'defeated';
  newcomer.flags['threshold_choice'] = 'sealed';
  assert.ok(travel(world, 'release').some((event: WorldEvent): boolean => event.type === 'exit_locked'));
  assert.equal(world.zone.id, 'the_threshold');
  assert.equal(newcomer.flags['threshold_choice'], 'sealed');
  assert.equal(world.player.flags['threshold_choice'], undefined);
  assert.equal(finished(travel(world, 'seal')), 1);
  assert.equal(world.player.flags['threshold_choice'], 'sealed');
  assert.equal(newcomer.flags['threshold_choice'], 'sealed');
});

void test('defeating the Custodian brings Reeve to the Threshold to explain the two shutters, and the Landing gathers the same four companions with choice-aware dialogue', (): void => {
  for (const choice of CHOICES) {
    const world: World = partsOfActThree();
    assert.equal(world.npcs.some((npc): boolean => npc.def.id === 'reeve'), false);
    const defeated: WorldEvent[] = victory(world, 'threshold_custodian');
    const reeveAtGate = world.npcs.find((npc): boolean => npc.def.id === 'reeve');
    assert.ok(reeveAtGate !== undefined);
    assert.equal(nextTalk(world, reeveAtGate.def)?.id, 'reeve_threshold_choice');
    stand(world, reeveAtGate.pos.x, reeveAtGate.pos.z + 2);
    const nearGate: WorldEvent[] = [...defeated, ...stepWorld(world, [], DT)];
    assert.ok(nearGate.some((event: WorldEvent): boolean => event.type === 'bark' && event.line.id === 'reeve_threshold_call'));
    assert.ok(world.player.heard.includes('threshold_reeve_call'));
    world.player.heard.push('reeve_threshold_choice');
    assert.equal(nextTalk(world, reeveAtGate.def)?.id, 'reeve_threshold_wait');

    travel(world, choice.exit);
    assert.equal(world.zone.id, 'the_landing');
    assert.deepEqual(
      world.npcs.map((npc): string => npc.def.id).toSorted(),
      ['reeve', 'thread', 'warden_returned', 'wick'],
    );

    const reeve = must(world.npcs.find((npc): boolean => npc.def.id === 'reeve'), 'reeve at landing');
    const warden = must(world.npcs.find((npc): boolean => npc.def.id === 'warden_returned'), 'warden at landing');
    const wick = must(world.npcs.find((npc): boolean => npc.def.id === 'wick'), 'wick at landing');
    const thread = must(world.npcs.find((npc): boolean => npc.def.id === 'thread'), 'thread at landing');

    const reeveFirst: string = `reeve_landing_${choice.flag}`;
    const wardenFirst: string = `warden_returned_landing_${choice.flag}`;
    assert.equal(nextTalk(world, reeve.def)?.id, reeveFirst);
    assert.equal(nextTalk(world, warden.def)?.id, wardenFirst);
    assert.equal(nextTalk(world, wick.def)?.id, 'wick_landing_first');
    assert.equal(nextTalk(world, thread.def)?.id, 'thread_landing_first');

    world.player.heard.push(reeveFirst, wardenFirst, 'wick_landing_first', 'thread_landing_first');
    assert.equal(nextTalk(world, warden.def)?.id, 'warden_returned_home');
    world.player.heard.push('warden_returned_home');
    assert.equal(nextTalk(world, reeve.def)?.id, 'reeve_landing_talk');
    assert.equal(nextTalk(world, warden.def)?.id, 'warden_returned_landing_talk');
    assert.equal(nextTalk(world, wick.def)?.id, 'wick_landing_talk');
    assert.equal(nextTalk(world, thread.def)?.id, 'thread_landing_talk');
  }
});
