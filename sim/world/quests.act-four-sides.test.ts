import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, withoutGlitches, worldIn, zoneOf } from '../../test/support.ts';
import { boonLegendaryWeight } from '../boons.ts';
import { botTalk, createBot } from '../bot.ts';
import { characterSheet } from '../character-sheet.ts';
import { loadContent } from '../content/content.ts';
import type { Content, ZoneExit } from '../content/types.ts';
import { directionOf } from '../math.ts';
import type { SaveData } from '../save.ts';
import { readSave, toSave } from '../save.ts';
import { stepBosses } from './boss.ts';
import { kill } from './combat.ts';
import { questState } from './conditions.ts';
import { createWorld } from './create.ts';
import { restoreDuelGear, wearDuelKit } from './duel-gear.ts';
import { giveTickets, makeItem, takeClaims } from './ledger.ts';
import { stepWorld } from './step.ts';
import { setFlags } from './story.ts';
import type { MonsterState, NpcState, World, WorldEvent } from './types.ts';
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

function victory(world: World, id: string): WorldEvent[] {
  const monster: MonsterState = must(world.monsters.find((entry: MonsterState): boolean => entry.alive && entry.def.id === id), id);
  world.events = [];
  kill(world, monster, directionOf(0));
  stepBosses(world);
  return [...world.events, ...stepWorld(world, [], DT)];
}

function heardBark(world: World, x: number, z: number, lineId: string): boolean {
  stand(world, x, z);
  return stepWorld(world, [], DT).some((event: WorldEvent): boolean => event.type === 'bark' && event.line.id === lineId);
}

function turnInAtLanding(world: World, npcId: string): void {
  enterZone(world, zoneOf(CONTENT, 'the_landing'), { type: 'waypoint' });
  const npc: NpcState = must(world.npcs.find((entry: NpcState): boolean => entry.def.id === npcId), npcId);
  const bot = createBot(world);
  assert.equal(botTalk(bot, npc.def.id), true, `talk to ${npcId}`);
}

void test('Wick, Thread, and Reeve side missions unlock from Zones 2-4 and grant their permanent Act IV rewards live and across save load', (): void => {
  const world: World = withoutGlitches(worldIn(CONTENT, 'the_landing', 64));
  world.player.level = 65;
  setFlags(world, { opening: 'begun', first_choice: 'took_journal', threshold_choice: 'released' });
  world.player.heard.push('wick_landing_first', 'thread_landing_first', 'reeve_landing_released');

  const stormBefore: number = world.player.stats.stormResist;
  const frostBefore: number = world.player.stats.frostResist;
  const pointsBefore: number = world.player.skillPoints;
  assert.equal(boonLegendaryWeight(CONTENT, world.player.flags), 1);

  enterZone(world, zoneOf(CONTENT, 'bleeding_street'), { type: 'start' });
  stepWorld(world, [], DT);
  assert.equal(questState(world, 'the_unlit_harbour'), 'active');
  travel(world, 'to_harbour');
  assert.equal(world.zone.id, 'wicks_harbour');
  assert.equal(world.zone.stormTier, 0);
  assert.equal(heardBark(world, 40.5, 24, 'moment_voice_harbour_lamp'), true);
  victory(world, 'harbour_extinguisher');
  travel(world, 'up');
  assert.equal(world.zone.id, 'bleeding_street');
  turnInAtLanding(world, 'wick');
  assert.equal(world.player.flags['act4_wick_harbour'], 'done');
  assert.equal(questState(world, 'the_unlit_harbour'), 'done');
  assert.ok(Math.abs(world.player.stats.stormResist - (stormBefore + 0.1)) < 1e-9);
  assert.ok(Math.abs(world.player.stats.frostResist - (frostBefore + 0.1)) < 1e-9);

  enterZone(world, zoneOf(CONTENT, 'torn_hearth'), { type: 'start' });
  stepWorld(world, [], DT);
  assert.equal(questState(world, 'the_unmended_room'), 'active');
  travel(world, 'to_seam');
  assert.equal(world.zone.id, 'threads_seam');
  assert.equal(world.zone.stormTier, 0);
  assert.equal(heardBark(world, 40.5, 24, 'moment_voice_unmended_room'), true);
  victory(world, 'remnant_stitcher');
  travel(world, 'up');
  assert.equal(world.zone.id, 'torn_hearth');
  turnInAtLanding(world, 'thread');
  assert.equal(world.player.flags['act4_thread_seam'], 'done');
  assert.equal(questState(world, 'the_unmended_room'), 'done');
  assert.equal(world.player.skillPoints, pointsBefore + 2);
  assert.ok(world.player.grantsTaken.includes('act4_thread_seam'));

  enterZone(world, zoneOf(CONTENT, 'first_margin'), { type: 'start' });
  stepWorld(world, [], DT);
  assert.equal(questState(world, 'the_torn_margin'), 'active');
  travel(world, 'to_archive');
  assert.equal(world.zone.id, 'reeves_archive');
  assert.equal(world.zone.stormTier, 1);
  assert.equal(heardBark(world, 40.5, 24, 'moment_voice_first_rule'), true);
  victory(world, 'margin_clerk');
  travel(world, 'up');
  assert.equal(world.zone.id, 'first_margin');
  turnInAtLanding(world, 'reeve');
  assert.equal(world.player.flags['act4_reeve_margin'], 'done');
  assert.equal(questState(world, 'the_torn_margin'), 'done');
  assert.equal(boonLegendaryWeight(CONTENT, world.player.flags), 1.25);

  const sheet = characterSheet(CONTENT, world.player);
  assert.ok(sheet.bonuses.some((bonus): boolean => bonus.text.includes("Wick's Harbour Flame")));
  assert.ok(sheet.bonuses.some((bonus): boolean => bonus.text.includes("Reeve's First Margin") && bonus.text.includes('+25% Legendary drops')));

  world.ledger.waiting = [];
  giveTickets(world, [{ id: 101, seed: 8081 }]);
  makeItem(world, 65, null, null, { kind: 'monster', monster: 'margin_warden', zone: 'first_margin' });
  const [claim] = takeClaims(world);
  assert.equal(claim?.legendary, 1.25);

  const save: SaveData = must(readSave(CONTENT, toSave(world)), 'saved side mission progress');
  const reloaded: World = withoutGlitches(createWorld(CONTENT, { seed: 64, save }));
  assert.ok(Math.abs(reloaded.player.stats.stormResist - (stormBefore + 0.1)) < 1e-9);
  assert.ok(Math.abs(reloaded.player.stats.frostResist - (frostBefore + 0.1)) < 1e-9);
  assert.equal(boonLegendaryWeight(CONTENT, reloaded.player.flags), 1.25);
  assert.ok(reloaded.player.grantsTaken.includes('act4_thread_seam'));

  const plainSave: SaveData = { ...save, flags: { ...save.flags, act4_wick_harbour: 'pending' } };
  const baseline: World = withoutGlitches(createWorld(CONTENT, { seed: 64, save: plainSave }));
  assert.ok(Math.abs(reloaded.player.stats.stormResist - (baseline.player.stats.stormResist + 0.1)) < 1e-9);
  wearDuelKit(baseline);
  wearDuelKit(reloaded);
  assert.equal(reloaded.player.stats.stormResist, baseline.player.stats.stormResist);
  restoreDuelGear(reloaded);
  assert.ok(Math.abs(reloaded.player.stats.stormResist - (stormBefore + 0.1)) < 1e-9);
});
