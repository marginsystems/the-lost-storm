import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, withoutGlitches, worldIn, zoneOf } from '../../test/support.ts';
import { botTalk, createBot } from '../bot.ts';
import { loadContent } from '../content/content.ts';
import type { BookDef } from '../content/story-types.ts';
import type { Content, SkillDef, ZoneExit } from '../content/types.ts';
import { generateItem } from '../items.ts';
import { directionOf } from '../math.ts';
import { wornPowers } from '../powers.ts';
import { createRng } from '../rng.ts';
import type { SaveData } from '../save.ts';
import { readSave, toSave } from '../save.ts';
import { resolveSkill } from '../stats.ts';
import { stepBosses } from './boss.ts';
import { refreshPlayer } from './character.ts';
import { kill } from './combat.ts';
import { allHold, questState } from './conditions.ts';
import { createWorld } from './create.ts';
import { nextTalk } from './dialogue.ts';
import { stepWorld } from './step.ts';
import { setFlags } from './story.ts';
import type { GroundItem, MonsterState, NpcState, World, WorldEvent } from './types.ts';
import { enterZone } from './zones.ts';

const CONTENT: Content = loadContent();
const DT: number = 1 / 60;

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

function barksAt(world: World, x: number, z: number): string[] {
  stand(world, x, z);
  return stepWorld(world, [], DT)
    .filter((event: WorldEvent): event is Extract<WorldEvent, { readonly type: 'bark' }> => event.type === 'bark')
    .map((event): string => event.line.id);
}

function legendaries(world: World): GroundItem[] {
  return world.ground.filter((ground: GroundItem): boolean => ground.content.kind === 'item' && ground.content.item.rarity === 'stormtouched');
}

for (const choice of ['released', 'sealed'] as const) {
  void test(`Act IV Final Sanctum confronts a ${choice} hero, runs all 3 boss phases, drops a guaranteed Legendary, unlocks the journal page, and ends Act IV`, (): void => {
    const world: World = withoutGlitches(worldIn(CONTENT, 'dam_of_hours', 70));
    world.player.level = 70;
    world.player.tally.restraint = 15;
    setFlags(world, { opening: 'begun', first_choice: 'took_journal', threshold_choice: choice, margin_seen: 'seen' });
    world.player.quests['the_uncounted_shore'] = must(CONTENT.quests.get('the_uncounted_shore'), 'shore').objectives.length;
    world.player.quests['the_first_dam'] = 1;

    travel(world, 'down');
    assert.equal(world.zone.id, 'dam_of_hours');

    const archivist: MonsterState = must(world.monsters.find((entry: MonsterState): boolean => entry.alive && entry.def.id === 'dam_archivist'), 'archivist');
    kill(world, archivist, directionOf(0));
    stepBosses(world);
    stepWorld(world, [], DT);
    assert.equal(world.player.flags['dam_archivist_defeated'], 'defeated');
    assert.equal(questState(world, 'the_first_book'), 'active');

    travel(world, 'down');
    assert.equal(world.zone.id, 'the_first_book');
    assert.equal(world.zone.stormTier, 1);

    const choiceLine: string = `first_author_confront_${choice}`;
    const otherLine: string = choice === 'released' ? 'first_author_confront_sealed' : 'first_author_confront_released';
    const seenChoice: string[] = barksAt(world, 40.5, 62);
    assert.ok(seenChoice.includes(choiceLine));
    assert.equal(seenChoice.includes(otherLine), false);
    assert.ok(barksAt(world, 40.5, 48).includes('first_author_confront_restraint'));

    const boss: MonsterState = must(world.monsters.find((entry: MonsterState): boolean => entry.alive && entry.def.id === 'first_author'), 'first_author');
    world.events = [{ type: 'aggro', monsterId: boss.id }];
    stepBosses(world);
    assert.ok(world.events.some((event: WorldEvent): boolean => event.type === 'bark' && event.line.id === 'first_author_aggro'));

    const cleave: SkillDef = must(CONTENT.skills.get('cleave'), 'cleave');
    boss.life = Math.floor(boss.maxLife * 0.6);
    world.events = [{ type: 'damage', targetTeam: 'monster', targetId: boss.id, sourceId: world.player.id, amount: 10, crit: false, killed: false, pos: boss.pos, direction: directionOf(0), skill: cleave, burn: false, shoveGraced: false }];
    stepBosses(world);
    assert.equal(boss.phase, 1);
    assert.ok(world.events.some((event: WorldEvent): boolean => event.type === 'bark' && event.line.id === 'first_author_memory'));

    boss.life = Math.floor(boss.maxLife * 0.25);
    world.events = [{ type: 'damage', targetTeam: 'monster', targetId: boss.id, sourceId: world.player.id, amount: 10, crit: false, killed: false, pos: boss.pos, direction: directionOf(0), skill: cleave, burn: false, shoveGraced: false }];
    stepBosses(world);
    assert.equal(boss.phase, 2);
    assert.ok(world.events.some((event: WorldEvent): boolean => event.type === 'bark' && event.line.id === 'first_author_do_not'));

    world.events = [];
    kill(world, boss, directionOf(0));
    stepBosses(world);
    const deathEvents: WorldEvent[] = [...world.events, ...stepWorld(world, [], DT)];
    assert.ok(deathEvents.some((event: WorldEvent): boolean => event.type === 'bark' && event.line.id === 'first_author_death'));
    assert.ok(deathEvents.some((event: WorldEvent): boolean => event.type === 'act_ended' && event.act === 'act_4'));
    assert.equal(world.player.flags['first_author_defeated'], 'defeated');
    assert.ok(legendaries(world).length >= 1);

    const journal: BookDef = must(CONTENT.books.get('journal'), 'journal');
    const secondPage = must(journal.pages.find((page): boolean => page.id === 'do_not_answered'), 'do_not_answered');
    assert.equal(allHold(world, secondPage.when), true);

    enterZone(world, zoneOf(CONTENT, 'the_landing'), { type: 'waypoint' });
    world.player.heard.push(`warden_returned_landing_${choice}`, `reeve_landing_${choice}`, 'wick_landing_first', 'thread_landing_first');
    const warden: NpcState = must(world.npcs.find((entry: NpcState): boolean => entry.def.id === 'warden_returned'), 'warden');
    assert.equal(nextTalk(world, warden.def)?.id, 'warden_returned_act4_end');
    const bot = createBot(world);
    assert.equal(botTalk(bot, warden.def.id), true);
    assert.equal(world.player.flags['act4_complete'], 'done');
    assert.equal(questState(world, 'the_first_book'), 'done');
    assert.equal(nextTalk(world, warden.def)?.id, 'warden_returned_act4_restraint');

    for (const [npcId, talkId] of [['reeve', 'reeve_act4_epilogue'], ['wick', 'wick_act4_epilogue'], ['thread', 'thread_act4_epilogue']] as const) {
      const npc: NpcState = must(world.npcs.find((entry: NpcState): boolean => entry.def.id === npcId), npcId);
      assert.equal(nextTalk(world, npc.def)?.id, talkId);
    }

    const save: SaveData = must(readSave(CONTENT, toSave(world)), 'saved Act IV finale');
    const reloaded: World = withoutGlitches(createWorld(CONTENT, { seed: 70, save }));
    assert.equal(reloaded.player.flags['act4_complete'], 'done');
    assert.equal(questState(reloaded, 'the_first_book'), 'done');
    enterZone(reloaded, zoneOf(CONTENT, 'the_first_book'), { type: 'waypoint' });
    assert.equal(reloaded.monsters.some((entry: MonsterState): boolean => entry.def.id === 'first_author'), false);
  });
}

void test('The Uncounted Signet charm drops at level 60+ and accelerates Dodge Roll recovery and speed', (): void => {
  const signet = must(generateItem(CONTENT, createRng(9), 700, 70, 'uncounted_signet', 'stormtouched'), 'uncounted_signet');
  assert.equal(signet.base, 'uncounted_signet');
  assert.equal(signet.rarity, 'stormtouched');
  const world: World = withoutGlitches(worldIn(CONTENT, 'the_first_book', 9));
  world.player.level = 70;
  setFlags(world, { roll_taught: 'yes' });
  stepWorld(world, [], DT);
  const baseSpeed: number = world.player.stats.moveSpeed;
  const baseStorm: number = world.player.stats.stormResist;
  world.player.equipped.charm = signet;
  refreshPlayer(world);
  assert.ok(world.player.stats.stormResist > baseStorm);
  const roll: SkillDef = must(CONTENT.skills.get('dodge_roll'), 'dodge_roll');
  assert.ok(Math.abs(resolveSkill(CONTENT, roll, [], wornPowers(CONTENT, world.player.equipped)).cooldown - roll.cooldown * 0.8) < 1e-9);
  const rollSlot: number = world.player.bar.findIndex((skill: string | null): boolean => skill === 'dodge_roll');
  assert.ok(rollSlot >= 0, 'dodge_roll on bar');
  stepWorld(world, [{ type: 'skill', slot: rollSlot, aim: { x: world.player.pos.x + 5, z: world.player.pos.z }, targetId: null }], DT);
  for (let tick: number = 0; tick < 30; tick += 1) stepWorld(world, [], DT);
  assert.ok(world.player.stats.moveSpeed > baseSpeed);
  for (let tick: number = 0; tick < 200; tick += 1) stepWorld(world, [], DT);
  assert.ok(Math.abs(world.player.stats.moveSpeed - baseSpeed) < 1e-6);
});
