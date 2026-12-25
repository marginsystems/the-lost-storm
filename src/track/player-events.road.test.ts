import assert from 'node:assert/strict';
import { test } from 'node:test';
import { content } from '../../test/backend-support.ts';
import { must, worldIn } from '../../test/support.ts';
import { forceStrike } from '../../sim/world/moments.ts';
import type { MomentState, World } from '../../sim/world/types.ts';
import type { PlayerEventBody } from '../backend/api.ts';
import { worldEvents } from './player-events.ts';

const AT: number = 1_800_000_000_000;

void test('a step on the road to the gate reports its start and its end, not every moment in between', (): void => {
  const world: World = worldIn(content, 'hall_of_time', 7);
  world.player.quests['road_storm'] = 0;
  const moment: MomentState = must(forceStrike(world, world.player.pos, 'campfire'), 'a moment');
  assert.deepEqual(worldEvents([{ type: 'moment_strike', moment }, { type: 'moment_woke', moment, turned: [1] }], world, AT), []);
  const steps: PlayerEventBody[] = worldEvents([{ type: 'quest_started', hero: world.player.id, quest: 'road_storm' }, { type: 'quest_completed', hero: world.player.id, quest: 'road_storm' }], world, AT);
  assert.deepEqual(steps.map((event: PlayerEventBody): unknown => event.fields['stage']), ['started', 'completed']);
});
