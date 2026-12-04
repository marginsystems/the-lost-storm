import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, TalkDef } from '../content/types.ts';
import { closeDialogue, npcAt, openDialogue } from './dialogue.ts';
import type { NpcState, World, WorldEvent } from './types.ts';

const content: Content = loadContent();
const VISITS: number = 120;
const SPEAKERS: readonly string[] = ['warden_guide', 'warden_below', 'warden_returned', 'reeve'];

interface Hero {
  readonly hero: string;
  readonly level: number;
  readonly gold: number;
  readonly flags: Readonly<Record<string, string>>;
}

const EVERYDAY: Hero = { hero: 'man', level: 8, gold: 500, flags: {} };

interface Visits {
  readonly npc: NpcState;
  readonly said: readonly string[];
}

function linesOf(npc: NpcState, talkId: string): readonly string[] {
  return must(npc.def.talks.find((talk: TalkDef): boolean => talk.id === talkId), talkId).lines;
}

function visit(speaker: string, hero: Hero, seed: number): Visits {
  const world: World = worldIn(content, content.world.town, seed);
  const npc: NpcState = must(npcAt(world, { npc: speaker, x: world.player.pos.x + 1, z: world.player.pos.z, facingDegrees: 0, when: [], leave: 0 }), speaker);
  world.npcs.push(npc);
  world.player.hero = hero.hero;
  world.player.level = hero.level;
  world.player.gold = hero.gold;
  for (const [flag, value] of Object.entries(hero.flags)) world.player.flags[flag] = value;
  for (const talk of npc.def.talks) if (talk.once) world.player.heard.push(talk.id);
  const said: string[] = [];
  for (let index: number = 0; index < VISITS; index += 1) {
    world.events = [];
    openDialogue(world, npc);
    const spoken: WorldEvent[] = world.events.filter((event: WorldEvent): boolean => event.type === 'dialogue_line');
    assert.equal(spoken.length, 1, speaker);
    for (const event of spoken) if (event.type === 'dialogue_line') said.push(event.line.id);
    closeDialogue(world, true);
  }
  return { npc, said };
}

function heardFrom(visits: Visits, talkId: string): boolean {
  const lines: readonly string[] = linesOf(visits.npc, talkId);
  return visits.said.some((id: string): boolean => lines.includes(id));
}

void test('the guides and Reeve say one line a visit, never the same twice in a row, and use every everyday line', (): void => {
  for (const speaker of SPEAKERS) {
    const visits: Visits = visit(speaker, EVERYDAY, 11);
    for (let index: number = 1; index < visits.said.length; index += 1) assert.notEqual(visits.said[index], visits.said[index - 1], speaker);
    const everyday: readonly string[] = linesOf(visits.npc, `${speaker}_talk`);
    assert.ok(everyday.length >= 5, speaker);
    const notEveryday: readonly string[] = visits.said.filter((id: string): boolean => !everyday.includes(id));
    assert.ok(everyday.every((id: string): boolean => visits.said.includes(id)), speaker);
    for (const id of notEveryday) assert.equal(must(content.lines.get(id), id).speaker, speaker);
  }
});

void test('every guide and Reeve notice a wight hero of either kind', (): void => {
  for (const speaker of SPEAKERS) for (const hero of ['wight_man', 'wight_woman']) {
    assert.ok(heardFrom(visit(speaker, { ...EVERYDAY, hero }, 12), `${speaker}_${hero}_talk`), `${speaker} ${hero}`);
    assert.ok(!heardFrom(visit(speaker, EVERYDAY, 12), `${speaker}_${hero}_talk`), `${speaker} ${hero}`);
  }
});

void test('the guide notices a new hero and a seasoned one', (): void => {
  const fresh: Visits = visit('warden_guide', { ...EVERYDAY, level: 1 }, 13);
  assert.ok(heardFrom(fresh, 'warden_guide_fresh_talk'));
  assert.ok(!heardFrom(fresh, 'warden_guide_seasoned_talk'));
  const seasoned: Visits = visit('warden_guide', { ...EVERYDAY, level: 15 }, 13);
  assert.ok(heardFrom(seasoned, 'warden_guide_seasoned_talk'));
  assert.ok(!heardFrom(seasoned, 'warden_guide_fresh_talk'));
});

void test('the returned guide hears the storm looking until the seeker falls', (): void => {
  const searching: Visits = visit('warden_returned', EVERYDAY, 14);
  assert.ok(heardFrom(searching, 'warden_returned_looking_talk'));
  assert.ok(!heardFrom(searching, 'warden_returned_found_talk'));
  const found: Visits = visit('warden_returned', { ...EVERYDAY, flags: { seeker_defeated: 'done' } }, 14);
  assert.ok(heardFrom(found, 'warden_returned_found_talk'));
  assert.ok(!heardFrom(found, 'warden_returned_looking_talk'));
});

void test('Reeve notices a heavy purse, a seasoned hero and the way out among his everyday lines', (): void => {
  assert.ok(heardFrom(visit('reeve', { ...EVERYDAY, gold: 5000 }, 15), 'reeve_rich_talk'));
  assert.ok(heardFrom(visit('reeve', { ...EVERYDAY, level: 30 }, 15), 'reeve_deep_talk'));
  const told: Visits = visit('reeve', { ...EVERYDAY, flags: { next_count: 'told' } }, 15);
  assert.ok(heardFrom(told, 'reeve_out_not_down'));
  assert.ok(heardFrom(told, 'reeve_talk'));
});
