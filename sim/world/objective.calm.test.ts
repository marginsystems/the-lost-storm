import assert from 'node:assert/strict';
import { test } from 'node:test';
import { standAt } from '../../test/moment-support.ts';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { MomentDef } from '../content/moment-types.ts';
import type { Content, ObjectiveDef, QuestDef } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { openChest } from './moment-chest.ts';
import { clearMoments, forceStrike, MOMENTS, nearestFight, wakeMoment } from './moments.ts';
import type { ObjectiveTarget } from './objective.ts';
import { nextAction, questTarget, writtenLine } from './objective.ts';
import { currentObjective } from './quests.ts';
import { setFlags } from './story.ts';
import type { MomentState, World } from './types.ts';

const CONTENT: Content = loadContent();
const HERE: Vec2 = { x: 24, z: 30 };
const CALM: MomentDef = { ...must(CONTENT.moments.defs.get('campfire'), 'campfire'), id: 'calm', turnChance: 0 };
const BARE: MomentDef = { ...CALM, id: 'bare', chest: null };
const HOSTILE: MomentDef = { ...CALM, id: 'hostile', turnChance: 1 };
const STAGED: Content = { ...CONTENT, moments: { ...CONTENT.moments, defs: new Map<string, MomentDef>([...CONTENT.moments.defs, ...[CALM, BARE, HOSTILE].map((def: MomentDef): [string, MomentDef] => [def.id, def])]) } };

function hall(quest: string): World {
  const world: World = worldIn(STAGED, 'hall_of_time', 3);
  setFlags(world, { first_moment: 'cleared', camp: 'reached', fire_lesson: 'given' });
  for (const def of STAGED.quests.values()) world.player.quests[def.id] = def.id === quest ? 0 : def.objectives.length;
  world.player.level = 4;
  clearMoments(world);
  standAt(world, HERE);
  return world;
}

function strike(world: World, def: MomentDef, away: number, awake: boolean): MomentState {
  const moment: MomentState = must(forceStrike(world, { x: HERE.x + away, z: HERE.z }, def.id), def.id);
  if (awake) wakeMoment(world, moment, false);
  else moment.phase = 'dormant';
  return moment;
}

function line(world: World, id: string): string {
  const quest: QuestDef = must(STAGED.quests.get(id), id);
  const objective: ObjectiveDef = must(currentObjective(world, quest), 'objective');
  return nextAction(questTarget(world, quest), writtenLine(world, objective));
}

function written(id: string): string {
  const objective: ObjectiveDef = must(must(STAGED.quests.get(id), id).objectives[0], 'objective');
  return objective.waiting === '' ? objective.text : objective.waiting;
}

void test('at a calm strike the goal is its chest, and once that opens there is nothing left to do there', (): void => {
  for (const id of ['road_storm', 'the_gate']) {
    const world: World = hall(id);
    const moment: MomentState = strike(world, CALM, 2, true);
    assert.equal(moment.chest, 'closed');
    const target: ObjectiveTarget = must(questTarget(world, must(STAGED.quests.get(id), id)), 'target');
    assert.deepEqual(target.pos, moment.pos);
    assert.equal(line(world, id), 'Open the chest', id);
    openChest(world, moment);
    assert.equal(nearestFight(world), null);
    assert.equal(line(world, id), written(id), id);
  }
});

void test('a calm strike with no chest is not a goal', (): void => {
  const world: World = hall('road_storm');
  strike(world, BARE, 2, true);
  assert.equal(nearestFight(world), null);
  assert.equal(line(world, 'road_storm'), written('road_storm'));
});

void test('a strike that turned hostile still asks for the fight', (): void => {
  const world: World = hall('road_storm');
  strike(world, HOSTILE, 2, true);
  assert.equal(line(world, 'road_storm'), 'Defeat the echoes');
  const waiting: World = hall('the_gate');
  strike(waiting, HOSTILE, 2, true);
  assert.equal(line(waiting, 'the_gate'), written('the_gate'));
});

void test('a strike that can still be fought goes before a calm one beside the hero, unless it is far away', (): void => {
  for (const awake of [true, false]) {
    const world: World = hall('road_storm');
    const calm: MomentState = strike(world, CALM, 2, awake);
    assert.equal(nearestFight(world), calm);
    const far: MomentState = strike(world, HOSTILE, MOMENTS.calmDetour + 3, false);
    assert.equal(nearestFight(world), calm);
    far.pos = { x: HERE.x + MOMENTS.calmDetour, z: HERE.z };
    assert.equal(nearestFight(world), far);
    assert.match(line(world, 'road_storm'), /wake the echoes/);
  }
});
