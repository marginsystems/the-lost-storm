import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, TalkDef } from '../content/types.ts';
import { closeDialogue, openDialogue } from './dialogue.ts';
import type { NpcState, World, WorldEvent } from './types.ts';

const content: Content = loadContent();
const VISITS: number = 80;

interface Hero {
  readonly hero: string;
  readonly level: number;
  readonly gold: number;
}

const EVERYDAY: Hero = { hero: 'man', level: 10, gold: 500 };

function linesOf(npc: NpcState, talkId: string): readonly string[] {
  return must(npc.def.talks.find((talk: TalkDef): boolean => talk.id === talkId), talkId).lines;
}

function lookoutSays(hero: Hero, seed: number): { readonly npc: NpcState; readonly said: readonly string[] } {
  const world: World = worldIn(content, content.world.town, seed);
  const npc: NpcState = must(world.npcs.find((found: NpcState): boolean => found.def.id === 'warden_lookout'), 'warden_lookout');
  world.player.hero = hero.hero;
  world.player.level = hero.level;
  world.player.gold = hero.gold;
  world.player.inventory.fill(null);
  world.player.pos = { x: npc.pos.x + 1, z: npc.pos.z };
  const said: string[] = [];
  for (let visit: number = 0; visit < VISITS; visit += 1) {
    world.events = [];
    openDialogue(world, npc);
    const spoken: WorldEvent[] = world.events.filter((event: WorldEvent): boolean => event.type === 'dialogue_line');
    assert.equal(spoken.length, 1);
    for (const event of spoken) if (event.type === 'dialogue_line') {
      assert.equal(event.last, true);
      said.push(event.line.id);
    }
    closeDialogue(world, true);
  }
  return { npc, said };
}

void test('the lookout says one line a visit, never the same twice in a row, and uses every everyday line', (): void => {
  const { npc, said } = lookoutSays(EVERYDAY, 5);
  assert.equal(said.length, VISITS);
  for (let index: number = 1; index < said.length; index += 1) assert.notEqual(said[index], said[index - 1]);
  assert.deepEqual(new Set(said), new Set(linesOf(npc, 'warden_lookout_talk')));
});

void test('the lookout notices a new hero, a seasoned one and an empty purse', (): void => {
  const fresh = lookoutSays({ ...EVERYDAY, level: 1 }, 6);
  assert.ok(fresh.said.some((id: string): boolean => linesOf(fresh.npc, 'warden_lookout_fresh_talk').includes(id)));
  const deep = lookoutSays({ ...EVERYDAY, level: 30 }, 6);
  assert.ok(deep.said.some((id: string): boolean => linesOf(deep.npc, 'warden_lookout_deep_talk').includes(id)));
  assert.ok(!deep.said.some((id: string): boolean => linesOf(deep.npc, 'warden_lookout_fresh_talk').includes(id)));
  const broke = lookoutSays({ ...EVERYDAY, gold: 0 }, 6);
  assert.ok(broke.said.some((id: string): boolean => linesOf(broke.npc, 'warden_lookout_broke_talk').includes(id)));
});

