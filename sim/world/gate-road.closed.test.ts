import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withRoadGifts } from '../../test/quest-support.ts';
import { must, withoutGlitches, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, QuestDef } from '../content/types.ts';
import { xpToNextLevel } from '../progression.ts';
import type { SaveData } from '../save.ts';
import { parseSaveText, toSave } from '../save.ts';
import { grantXp } from './character.ts';
import { questState } from './conditions.ts';
import { createWorld } from './create.ts';
import { stepQuests } from './quests.ts';
import type { GroundItem, ItemInstance, World, WorldEvent } from './types.ts';

const CONTENT: Content = withRoadGifts(loadContent());
const BEFORE: readonly string[] = ['out_of_the_mist', 'the_first_taker', 'to_the_waystation', 'wardens_lesson'];

function saved(level: number, quests: Readonly<Record<string, number>>): SaveData {
  const world: World = worldIn(CONTENT, 'hideout', 3);
  world.player.level = level;
  world.player.flags['opening'] = 'begun';
  world.player.flags['fire_lesson'] = 'given';
  world.player.quests = { ...Object.fromEntries(BEFORE.map((id: string): [string, number] => [id, must(CONTENT.quests.get(id), id).objectives.length])), ...quests };
  return must(parseSaveText(CONTENT, JSON.stringify(toSave(world))), 'save');
}

function loaded(level: number, quests: Readonly<Record<string, number>> = { the_gate: 0 }): World {
  return withoutGlitches(createWorld(CONTENT, { seed: 4, save: saved(level, quests) }));
}

function lying(world: World): ItemInstance[] {
  return world.ground.flatMap((ground: GroundItem): ItemInstance[] => (ground.content.kind === 'item' ? [ground.content.item] : []));
}

function raise(world: World, level: number): readonly WorldEvent[] {
  world.events = [];
  while (world.player.level < level) grantXp(world, xpToNextLevel(CONTENT.player.xp, world.player.level));
  stepQuests(world);
  return world.events;
}

function steps(events: readonly WorldEvent[]): string[] {
  return events.flatMap((event: WorldEvent): string[] => (event.type === 'quest_started' || event.type === 'quest_advanced' || event.type === 'quest_completed' ? [`${event.type} ${event.quest}`] : []));
}

void test('a step the hero outgrows ends like a finished one, with its item', (): void => {
  const world: World = loaded(5);
  assert.equal(questState(world, 'road_long'), 'active');
  assert.deepEqual(lying(world), []);
  const events: readonly WorldEvent[] = raise(world, 6);
  assert.deepEqual(steps(events), ['quest_advanced road_long', 'quest_completed road_long', 'quest_started road_half']);
  const [item, ...more]: readonly ItemInstance[] = lying(world);
  assert.deepEqual(more, []);
  assert.notEqual(must(item, 'the item').rarity, 'common');
  assert.equal(must(item, 'the item').level, 6);
  stepQuests(world);
  assert.equal(lying(world).length, 1);
});

void test('a hero who outgrows several steps at once is given only the one that had started', (): void => {
  const world: World = loaded(2);
  assert.deepEqual(steps(raise(world, 7)), ['quest_advanced road_storm', 'quest_completed road_storm', 'quest_started road_sight']);
  assert.equal(lying(world).length, 1);
});

void test('steps an older save skips give nothing', (): void => {
  for (const level of [7, 8, 20, 70]) assert.deepEqual(lying(loaded(level)), [], `level ${level}`);
  assert.deepEqual(lying(loaded(20, { the_gate: 1 })), []);
});

void test('a started step whose level has already passed when the save loads still gives its item, once', (): void => {
  const world: World = loaded(6, { road_storm: 3, road_long: 5 });
  assert.equal(questState(world, 'road_long'), 'done');
  assert.equal(questState(world, 'road_half'), 'active');
  assert.equal(lying(world).length, 1);
  const again: World = createWorld(CONTENT, { seed: 5, save: must(parseSaveText(CONTENT, JSON.stringify(toSave(world))), 'save') });
  assert.deepEqual(lying(again), lying(world));
});

void test('every quest that closes early and gives something is a counted step', (): void => {
  const giving: readonly QuestDef[] = [...CONTENT.quests.values()].filter((quest: QuestDef): boolean => (quest.closes ?? []).length > 0 && quest.objectives.some((objective): boolean => objective.gift !== null));
  assert.deepEqual(giving.map((quest: QuestDef): string => quest.id), ['road_storm', 'road_long', 'road_half', 'road_sight']);
});
