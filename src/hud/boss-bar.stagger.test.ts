import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arena, ARENA_CENTRE, place } from '../../test/arena-support.ts';
import { stepMonster } from '../../sim/world/monsters.ts';
import { stunMonster } from '../../sim/world/stun.ts';
import { staggerGauge } from './boss-bar.ts';

void test('the bar fills, counts down the actual break, then distinguishes recovery and resistance', (): void => {
  const world = arena(1);
  const boss = place(world, 'unfinished_colossus', ARENA_CENTRE);
  stunMonster(world, boss, 1);
  assert.equal(staggerGauge(world, boss).percent, 35);
  stunMonster(world, boss, 1);
  stunMonster(world, boss, 1);
  assert.equal(staggerGauge(world, boss).percent, 100);
  stepMonster(world, boss, 1.5);
  assert.equal(staggerGauge(world, boss).caption, 'Staggered');
  assert.equal(staggerGauge(world, boss).percent, 50);
  stepMonster(world, boss, 1.5);
  assert.equal(staggerGauge(world, boss).caption, 'Recovering');
  stepMonster(world, boss, 4);
  assert.equal(staggerGauge(world, boss).caption, 'Resistant');
  stepMonster(world, boss, 8);
  assert.equal(staggerGauge(world, boss).caption, 'Stagger');
  assert.equal(staggerGauge(world, boss).percent, 0);
});
