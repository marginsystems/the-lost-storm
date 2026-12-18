import assert from 'node:assert/strict';
import { test } from 'node:test';
import { armed, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import { killXp, refreshPlayer } from './character.ts';
import { monsterXpScale } from './monster-xp.ts';
import type { World } from './types.ts';

const content: Content = loadContent();
const HERO: number = 60;
const BASE: number = 20;

function heroAt(level: number): World {
  const world: World = armed(worldIn(content, 'hall_of_time', 1));
  world.player.level = level;
  world.player.xp = 0;
  refreshPlayer(world);
  return world;
}

function reachAbove(): number {
  const reach: number | null = content.player.xp.gap.aboveLevels;
  assert.ok(reach !== null);
  return reach;
}

void test('a kill far above the hero pays no more than a kill at the reach above', (): void => {
  const world: World = heroAt(HERO);
  const top: number = HERO + reachAbove();
  assert.equal(killXp(world, BASE, HERO + 7, 1), Math.round(BASE * monsterXpScale(content.world.scaling, top)));
  assert.equal(killXp(world, BASE, HERO + 7, 1), killXp(world, BASE, top, 1));
});

void test('a kill within the reach still pays more the higher the foe', (): void => {
  const world: World = heroAt(HERO);
  assert.ok(killXp(world, BASE, HERO + 1, 1) > killXp(world, BASE, HERO, 1));
  assert.equal(killXp(world, BASE, HERO + 1, 1), Math.round(BASE * monsterXpScale(content.world.scaling, HERO + 1)));
});

void test('each hero in a party is paid against their own level', (): void => {
  const world: World = heroAt(HERO);
  assert.ok(killXp(world, BASE, HERO + 7, 1, HERO + 5) > killXp(world, BASE, HERO + 7, 1, HERO));
});
