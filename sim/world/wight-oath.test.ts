import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn, zoneOf } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import { chooseHero } from '../hero.ts';
import { readSave, toSave } from '../save.ts';
import { jumpDialogue, openDialogue } from './dialogue.ts';
import { stepWorld } from './step.ts';
import { setFlags } from './story.ts';
import type { NpcState, World } from './types.ts';
import { canTakeOath, WIGHT } from './wight-oath.ts';
import { enterZone } from './zones.ts';

const content = loadContent();
const oath = { type: 'wight_oath', lamps: ['north', 'west', 'east'] } as const;

function speak(world: World): void {
  const wick: NpcState = must(world.npcs.find((npc: NpcState): boolean => npc.def.id === 'wick'), 'Wick');
  world.player.pos = { ...wick.pos };
  openDialogue(world, wick);
  jumpDialogue(world, must(world.dialogue, 'talk').talk.lines.length - 1);
}

function ready(): World {
  const world: World = worldIn(content, 'still_heart', 1);
  world.player.level = 49;
  setFlags(world, { wick_freed: 'freed', first_to_stop_defeated: 'defeated' });
  for (const pos of [{ x: 41.34, z: 27.3 }, { x: 8.66, z: 22.7 }, { x: 18.82, z: 9.7 }]) {
    world.player.pos = pos;
    stepWorld(world, [], 0.01);
  }
  assert.equal(world.player.quests[WIGHT.quest], 2);
  enterZone(world, zoneOf(content, 'hideout'), { type: 'start' });
  speak(world);
  assert.ok(canTakeOath(world));
  return world;
}

void test('Wick permits retries and requires a deliberate oath to change a living man once', (): void => {
  const world: World = ready();
  stepWorld(world, [{ type: 'advance' }, oath], 0);
  assert.equal(world.player.hero, 'man');
  speak(world);
  stepWorld(world, [{ ...oath, lamps: WIGHT.lamps }], 0);
  assert.ok(canTakeOath(world));
  const events = stepWorld(world, [oath, oath], 0);
  assert.equal(events.filter((event): boolean => event.type === 'character_changed').length, 1);
  assert.equal(world.player.quests[WIGHT.quest], 3);
  assert.equal(world.player.level, 49);
  assert.equal(readSave(content, toSave(world))?.hero, WIGHT.form);
  assert.equal(chooseHero(world, 'man'), false);
});

void test('Wick checks body, level and story again at confirmation', (): void => {
  const world: World = ready();
  world.player.hero = 'woman';
  stepWorld(world, [oath], 0);
  assert.equal(world.player.hero, 'woman');
  world.player.hero = 'man';
  world.player.level = 50;
  stepWorld(world, [oath], 0);
  assert.equal(world.player.hero, 'man');
  const later: World = ready();
  setFlags(later, { thread_freed: 'freed' });
  stepWorld(later, [oath], 0);
  assert.equal(later.player.hero, 'man');
});
