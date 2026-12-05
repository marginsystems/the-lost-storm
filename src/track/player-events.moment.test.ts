import assert from 'node:assert/strict';
import { test } from 'node:test';
import { content } from '../../test/backend-support.ts';
import { must, worldIn } from '../../test/support.ts';
import { forceStrike, wakeMoment } from '../../sim/world/moments.ts';
import type { MomentState, World, WorldEvent } from '../../sim/world/types.ts';
import type { PlayerEventBody } from '../backend/api.ts';
import { enteredEvent, worldEvents } from './player-events.ts';

const AT: number = 1_800_000_000_000;

void test('an opening play declares that it can report Moment entry', (): void => {
  const world: World = worldIn(content, 'between', 7);
  assert.equal(enteredEvent(world, AT).fields['moment_tracking'], true);
});

void test('an active Moment quest tracks the lightning and the waking of hostile echoes separately', (): void => {
  const world: World = worldIn(content, 'hall_of_time', 7);
  world.player.quests['the_first_taker'] = 0;
  const moment: MomentState = must(forceStrike(world, world.player.pos, 'first_fire'), 'first Moment');
  assert.deepEqual(worldEvents(world.events, world, AT).filter((event: PlayerEventBody): boolean => event.fields['stage'] === 'moment_entered'), []);
  const strike: WorldEvent = { type: 'moment_strike', moment };
  assert.deepEqual(worldEvents([strike], world, AT)[0]?.fields, { quest: 'the_first_taker', stage: 'moment_struck', moment: 'first_fire' });
  assert.deepEqual(worldEvents([{ type: 'moment_woke', moment, turned: [] }], world, AT), []);
  world.events = [];
  wakeMoment(world, moment, true);
  assert.deepEqual(worldEvents(world.events, world, AT).find((event: PlayerEventBody): boolean => event.fields['stage'] === 'moment_entered')?.fields, { quest: 'the_first_taker', stage: 'moment_entered', moment: 'first_fire' });
  world.player.quests['the_first_taker'] = 1;
  assert.deepEqual(worldEvents([strike], world, AT), []);
});
