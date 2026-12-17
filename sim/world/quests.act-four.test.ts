import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, withoutGlitches, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, ZoneExit } from '../content/types.ts';
import { directionOf } from '../math.ts';
import type { SaveData } from '../save.ts';
import { readSave, toSave } from '../save.ts';
import { stepBosses } from './boss.ts';
import { kill } from './combat.ts';
import { questState } from './conditions.ts';
import { createWorld } from './create.ts';
import { exitShown } from './exits.ts';
import { stepWorld } from './step.ts';
import { setFlags } from './story.ts';
import type { MomentState, MonsterState, World, WorldEvent } from './types.ts';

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
  const events: WorldEvent[] = stepWorld(world, [], DT);
  return events.some((event: WorldEvent): boolean => event.type === 'bark' && event.line.id === lineId);
}

for (const choice of ['released', 'sealed'] as const) {
  void test(`Act IV Zones 1-5 progress cleanly from a ${choice} Landing through the Dam of Hours`, (): void => {
    const world: World = withoutGlitches(worldIn(CONTENT, 'the_landing', 61));
    world.player.level = 61;
    setFlags(world, { opening: 'begun', first_choice: 'took_journal', threshold_choice: choice });
    assert.equal(questState(world, 'the_uncounted_shore'), 'active');
    assert.equal(questState(world, 'the_first_dam'), 'locked');
    assert.equal(exitShown(world, exitOf(world, 'onward')), true);

    travel(world, 'onward');
    assert.equal(world.zone.id, 'open_crossing');
    assert.equal(world.zone.stormTier, 0);
    assert.equal(heardBark(world, 48, 58, 'moment_voice_crossing_pier'), true);
    const crossingMoment: MomentState = must(world.moments[0], 'open crossing moment');
    assert.equal(crossingMoment.combat, false);

    travel(world, 'down');
    assert.equal(world.zone.id, 'bleeding_street');
    assert.equal(world.zone.stormTier, 0);
    assert.equal(heardBark(world, 52.5, 75, 'moment_voice_street_taken'), true);
    travel(world, 'down');
    assert.equal(world.zone.id, 'bleeding_street');
    victory(world, 'the_usurper');
    assert.equal(world.player.flags['the_usurper_defeated'], 'defeated');

    travel(world, 'down');
    assert.equal(world.zone.id, 'torn_hearth');
    assert.equal(world.zone.stormTier, 0);
    assert.equal(heardBark(world, 52.5, 66, 'moment_voice_hearth_saved'), true);
    const hearthMoment: MomentState = must(world.moments[0], 'torn hearth moment');
    assert.equal(hearthMoment.combat, false);
    travel(world, 'down');
    assert.equal(world.zone.id, 'torn_hearth');
    victory(world, 'seam_auditor');
    assert.equal(world.player.flags['seam_auditor_defeated'], 'defeated');

    travel(world, 'down');
    assert.equal(world.zone.id, 'first_margin');
    assert.equal(world.zone.stormTier, 1);
    travel(world, 'down');
    assert.equal(world.zone.id, 'first_margin');
    assert.equal(heardBark(world, 52.5, 26, 'moment_voice_margin_echo'), true);
    stand(world, 52.5, 22.5);
    stepWorld(world, [], DT);
    assert.equal(world.player.flags['margin_seen'], 'seen');
    assert.equal(questState(world, 'the_uncounted_shore'), 'done');
    assert.equal(questState(world, 'the_first_dam'), 'active');

    travel(world, 'down');
    assert.equal(world.zone.id, 'dam_of_hours');
    assert.equal(world.zone.stormTier, 1);
    assert.equal(heardBark(world, 52.5, 96, 'moment_voice_dam_press'), true);
    victory(world, 'dam_archivist');
    assert.equal(world.player.flags['dam_archivist_defeated'], 'defeated');
    assert.equal(questState(world, 'the_first_dam'), 'done');

    const save: SaveData = must(readSave(CONTENT, toSave(world)), 'saved Act IV progress');
    const reloaded: World = withoutGlitches(createWorld(CONTENT, { seed: 61, save }));
    assert.equal(reloaded.zone.id, 'dam_of_hours');
    assert.equal(reloaded.player.flags['threshold_choice'], choice);
    assert.equal(reloaded.player.flags['dam_archivist_defeated'], 'defeated');
    assert.equal(questState(reloaded, 'the_uncounted_shore'), 'done');
    assert.equal(questState(reloaded, 'the_first_dam'), 'done');
    assert.equal(reloaded.monsters.some((monster: MonsterState): boolean => monster.def.id === 'dam_archivist'), false);
  });
}

void test('a legacy post-Act-III save at the Landing immediately unlocks the Shore quest and north exit', (): void => {
  const before: World = withoutGlitches(worldIn(CONTENT, 'the_landing', 12));
  const legacy: SaveData = toSave(before);
  const save: SaveData = must(readSave(CONTENT, { ...legacy, flags: { ...legacy.flags, threshold_choice: 'sealed' } }), 'legacy landing save');
  const world: World = withoutGlitches(createWorld(CONTENT, { seed: 12, save }));
  assert.equal(questState(world, 'the_uncounted_shore'), 'active');
  assert.equal(exitShown(world, exitOf(world, 'onward')), true);
  travel(world, 'onward');
  assert.equal(world.zone.id, 'open_crossing');
});
