import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, withoutGlitches, worldIn, zoneOf } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import { questState } from './conditions.ts';
import { questPins } from './quest-pins.ts';
import { activeQuests } from './quests.ts';
import { stepWorld } from './step.ts';
import type { NpcState, World } from './types.ts';
import { enterZone } from './zones.ts';

const SHIPPED: Content = loadContent();
const HALL: string = 'hall_of_time';
const HIDEOUT: string = 'hideout';
const GUIDE: string = 'warden_guide';
const FRAME_RATES: readonly number[] = [30, 50, 60, 75, 90, 120, 144, 165, 240];
const FIRST_CLICKS: readonly number[] = [0, 0.4, 1.2, 2.6, 5];
const PATIENCE: number = 12;

type FirstLines = 'heard' | 'owed';

function arrived(lines: FirstLines, rate: number): World {
  const world: World = withoutGlitches(worldIn(SHIPPED, HALL, 3));
  world.player.quests = { out_of_the_mist: 1, the_first_taker: 1, to_the_waystation: 0 };
  world.player.flags['first_moment'] = 'cleared';
  world.player.flags['warden_met'] = lines === 'owed' ? 'owed' : 'met';
  enterZone(world, zoneOf(SHIPPED, HIDEOUT), { type: 'exit', exit: 'west' });
  stepWorld(world, [], 1 / rate);
  return world;
}

function guideOf(world: World): NpcState {
  return must(world.npcs.find((npc: NpcState): boolean => npc.def.id === GUIDE), 'the Guide');
}

function wait(world: World, seconds: number, rate: number): void {
  for (let step: number = 0; step < seconds * rate; step += 1) stepWorld(world, [], 1 / rate);
}

function oneTalk(world: World, rate: number): string {
  stepWorld(world, [{ type: 'talk', npcId: guideOf(world).id }], 1 / rate);
  for (let step: number = 0; step < PATIENCE * rate && world.dialogue === null; step += 1) stepWorld(world, [], 1 / rate);
  const talk: string = must(world.dialogue, 'a talk').talk.id;
  for (let line: number = 0; line < PATIENCE && world.dialogue !== null; line += 1) stepWorld(world, [{ type: 'advance' }], 1 / rate);
  return talk;
}

for (const lines of ['heard', 'owed'] as const) {
  void test(`one click on the Guide right after arriving in the Hideout gives his lesson at any frame rate, first lines ${lines}`, (): void => {
    for (const rate of FRAME_RATES) {
      for (const seconds of FIRST_CLICKS) {
        const world: World = arrived(lines, rate);
        wait(world, seconds, rate);
        assert.equal(oneTalk(world, rate), 'warden_guide_lesson', `${rate} frames a second, first click after ${seconds} s`);
        assert.equal(questState(world, 'wardens_lesson'), 'done');
      }
    }
  });
}

void test('arriving in the Hideout is enough to find shelter, and the Guide is the marked goal at once', (): void => {
  const world: World = arrived('heard', FRAME_RATES[0] ?? 30);
  assert.equal(questState(world, 'to_the_waystation'), 'done');
  assert.deepEqual(activeQuests(world).map((quest): string => quest.id), ['wardens_lesson', 'road_storm']);
  assert.deepEqual(questPins(world), [{ kind: 'npc', npcId: guideOf(world).id }]);
});
