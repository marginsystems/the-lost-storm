import assert from 'node:assert/strict';
import { test } from 'node:test';
import { armed, must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import { seenBy } from '../copy/events.ts';
import { generateItem } from '../items.ts';
import { refundCost } from '../progression.ts';
import { createRng } from '../rng.ts';
import { joinParty } from './party-join.ts';
import { stepWorld } from './step.ts';
import type { Command, GroundItem, ItemInstance, PlayerState, World, WorldEvent } from './types.ts';

const CONTENT: Content = loadContent();
const POINTS: number = 5;
const GOLD: number = 1000;
const UID: number = 4100;
const STEP: number = 1 / 60;

interface Pair {
  readonly world: World;
  readonly leader: PlayerState;
  readonly guest: PlayerState;
}

function pair(): Pair {
  const world: World = armed(worldIn(CONTENT, 'hall_of_time', 1));
  world.monsters = [];
  const leader: PlayerState = world.player;
  const guest: PlayerState = joinParty(world, null, { x: leader.pos.x + 1, z: leader.pos.z });
  for (const hero of [leader, guest]) {
    hero.skillPoints = POINTS;
    hero.gold = GOLD;
    hero.inventory = hero.inventory.map((): null => null);
  }
  stepWorld(world, [], STEP);
  return { world, leader, guest };
}

function worn(hero: PlayerState): number | null {
  return hero.equipped.feet?.uid ?? null;
}

function carried(hero: PlayerState, index: number): number | null {
  return hero.inventory[index]?.uid ?? null;
}

function send({ world, guest }: Pair, command: Command): WorldEvent[] {
  return stepWorld(world, [{ ...command, by: guest.id }], STEP);
}

function made(base: string, uid: number): ItemInstance {
  return must(generateItem(CONTENT, createRng(uid), uid, 1, base, 'common'), base);
}

function build(hero: PlayerState): string {
  return JSON.stringify([hero.allocated, hero.skillPoints, hero.gold, hero.learned, hero.bar, hero.changes, hero.equipped, hero.inventory, hero.flags]);
}

void test('a party member spends skill points on the member alone, and learns the skill', (): void => {
  const party: Pair = pair();
  const before: string = build(party.leader);
  const events: WorldEvent[] = send(party, { type: 'allocate', node: 'stone_thunderclap' });
  assert.deepEqual(party.guest.allocated, ['stone_thunderclap']);
  assert.equal(party.guest.skillPoints, POINTS - 1);
  const learned = must(events.find((event: WorldEvent): boolean => event.type === 'skill_unlocked'), 'the new skill');
  assert.ok('hero' in learned && learned.hero === party.guest.id);
  assert.equal(build(party.leader), before);
});

void test('a first place gives a party member the weapon that suits it, in the member own hands or bag', (): void => {
  const party: Pair = pair();
  const before: string = build(party.leader);
  send(party, { type: 'allocate', node: 'wind_ghost_wave' });
  const owned: readonly (ItemInstance | null)[] = [...Object.values(party.guest.equipped), ...party.guest.inventory];
  assert.ok(owned.some((item: ItemInstance | null): boolean => item?.base === 'hand_crossbow'));
  assert.ok(party.guest.flags['armed_crossbow'] !== undefined);
  assert.equal(build(party.leader), before);
});

void test('a party member gives a place back and starts over for the member own gold', (): void => {
  const party: Pair = pair();
  const before: string = build(party.leader);
  for (const node of ['stone_thunderclap', 'tempered_body', 'stone_1']) send(party, { type: 'allocate', node });
  send(party, { type: 'refund', node: 'stone_1' });
  assert.deepEqual(party.guest.allocated, ['stone_thunderclap', 'tempered_body']);
  assert.equal(party.guest.gold, GOLD - refundCost(CONTENT, party.guest.level, 1));
  party.guest.freeReset = true;
  send(party, { type: 'respec' });
  assert.deepEqual(party.guest.allocated, []);
  assert.equal(party.guest.skillPoints, POINTS);
  assert.equal(party.guest.learned.includes('thunderclap'), false);
  assert.equal(build(party.leader), before);
});

void test('a party member wears, takes off, moves and drops things from the member own bag', (): void => {
  const party: Pair = pair();
  const { world, leader, guest } = party;
  const boots: ItemInstance = made('strider_boots', UID);
  guest.equipped.feet = null;
  guest.inventory[0] = boots;
  leader.inventory[0] = made('tanner_gloves', UID + 1);
  const before: string = build(leader);
  send(party, { type: 'equip', inventoryIndex: 0 });
  assert.equal(worn(guest), UID);
  send(party, { type: 'unequip', slot: 'feet' });
  assert.equal(worn(guest), null);
  assert.equal(carried(guest, 0), UID);
  send(party, { type: 'arrange', from: 0, to: 3 });
  assert.equal(carried(guest, 3), UID);
  send(party, { type: 'drop', inventoryIndex: 3 });
  assert.equal(carried(guest, 3), null);
  assert.ok(world.ground.some((ground: GroundItem): boolean => ground.content.kind === 'item' && ground.content.item.uid === UID));
  assert.equal(build(leader), before);
});

void test('a party member sets the member own skill bar', (): void => {
  const party: Pair = pair();
  const before: string = build(party.leader);
  send(party, { type: 'allocate', node: 'stone_thunderclap' });
  const held: number = party.guest.bar.indexOf('thunderclap');
  assert.ok(held >= 0);
  send(party, { type: 'slot', slot: held, skill: null });
  assert.equal(party.guest.bar.includes('thunderclap'), false);
  assert.equal(build(party.leader), before);
});

void test('what stops a party member is told to that member and nobody else', (): void => {
  const party: Pair = pair();
  const { leader, guest } = party;
  send(party, { type: 'allocate', node: 'stone_thunderclap' });
  guest.freeReset = false;
  guest.gold = 0;
  const events: WorldEvent[] = send(party, { type: 'respec' });
  const notice: WorldEvent = must(events.find((event: WorldEvent): boolean => event.type === 'notice' && event.reason === 'no_gold'), 'the notice');
  assert.equal(seenBy(notice, guest.id, leader.id), true);
  assert.equal(seenBy(notice, leader.id, leader.id), false);
  assert.deepEqual(guest.allocated, ['stone_thunderclap']);
});

void test('a second hero outside the party still changes nothing', (): void => {
  const party: Pair = pair();
  party.world.party = null;
  const before: string = build(party.guest);
  send(party, { type: 'allocate', node: 'stone_thunderclap' });
  assert.equal(build(party.guest), before);
});
