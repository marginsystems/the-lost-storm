import assert from 'node:assert/strict';
import { test } from 'node:test';
import { worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import { questState } from './conditions.ts';
import { setFlags } from './story.ts';
import type { World } from './types.ts';

const CONTENT: Content = loadContent();

function stuckAtTheWarden(): World {
  const world: World = worldIn(CONTENT, 'hideout', 3);
  setFlags(world, { keeper_defeated: 'defeated' });
  world.player.quests['the_bottom'] = 2;
  world.events = [];
  return world;
}

void test('an Act I quest left unfinished closes once Act I has ended', (): void => {
  const world: World = stuckAtTheWarden();
  assert.equal(questState(world, 'the_bottom'), 'active');
  setFlags(world, { reeve_freed: 'freed' });
  assert.equal(questState(world, 'the_bottom'), 'done');
});

void test('a closed quest writes the story its skipped steps would have written', (): void => {
  const world: World = stuckAtTheWarden();
  setFlags(world, { reeve_freed: 'freed' });
  assert.equal(world.player.flags['warden_stand'], 'held');
  assert.equal(world.player.flags['warden_fell'], 'fell');
  assert.equal(world.player.flags['fall_passed'], 'passed');
});

void test('a closed quest is quiet: it raises no completion banner', (): void => {
  const world: World = stuckAtTheWarden();
  setFlags(world, { reeve_freed: 'freed' });
  assert.equal(world.events.some((event): boolean => event.type === 'quest_completed' && event.quest === 'the_bottom'), false);
});

void test('a quest whose closing story has not happened stays open', (): void => {
  const world: World = stuckAtTheWarden();
  setFlags(world, { seeker_defeated: 'defeated' });
  assert.equal(questState(world, 'the_bottom'), 'active');
});

void test('a quest that was never started is not closed into being', (): void => {
  const world: World = worldIn(CONTENT, 'hideout', 3);
  setFlags(world, { reeve_freed: 'freed' });
  assert.equal(questState(world, 'the_bottom'), 'locked');
});
