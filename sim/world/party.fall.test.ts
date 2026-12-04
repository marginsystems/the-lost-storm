import assert from 'node:assert/strict';
import { test } from 'node:test';
import { place } from '../../test/arena-support.ts';
import { dummy, offset, SHAPE_DT, shapeArena } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { createMeter, readMeter } from '../measure.ts';
import type { Meter } from '../measure.ts';
import type { Vec2 } from '../math.ts';
import { kill } from './combat.ts';
import { choicesOpen, penaltyFor } from './death.ts';
import { dropOnGround } from './ground.ts';
import { joinParty, leaveParty } from './party-join.ts';
import { stepWorld } from './step.ts';
import { tailwindPace } from './tailwind.ts';
import { enterZone } from './zones.ts';
import type { Command, GroundItem, MonsterState, PlayerState, World, WorldEvent } from './types.ts';

const FALL: Vec2 = { x: 0, z: 1 };
const LIMIT: number = 900;
const EDGE: number = 12;
const SLOW: number = 0.5;
const WINDFALL_TIER: number = 2;

function member(world: World, at: Vec2): PlayerState {
  const hero: PlayerState = joinParty(world, null, at);
  hero.stats = { ...hero.stats, lifeRegen: 0 };
  return hero;
}

function steps(world: World, seconds: number, first: readonly Command[] = []): WorldEvent[] {
  const events: WorldEvent[] = [];
  for (let step: number = 0; step < Math.round(seconds / SHAPE_DT); step += 1) events.push(...stepWorld(world, step === 0 ? first : [], SHAPE_DT));
  return events;
}

function fell(world: World, victim: PlayerState): MonsterState {
  const foe: MonsterState = place(world, 'test_shambler', { x: victim.pos.x, z: victim.pos.z + 1.5 });
  foe.spawnTime = 0;
  foe.aggro = true;
  foe.foeId = victim.id;
  victim.stats = { ...victim.stats, lifeRegen: 0 };
  for (let step: number = 0; step < LIMIT && victim.alive; step += 1) {
    victim.life = Math.min(victim.life, 1);
    stepWorld(world, [], SHAPE_DT);
  }
  assert.equal(victim.alive, false);
  return foe;
}

function wait(world: World): void {
  steps(world, world.content.player.respawnDelay + SLOW);
}

function gusting(hero: PlayerState, tier: number): void {
  hero.tailwind = { points: 50, kills: 10, tier, best: tier, fuse: 100, full: 100, lastKill: 0, xp: 1000, gold: 1000 };
}

function ofType<T extends WorldEvent['type']>(events: readonly WorldEvent[], type: T): Extract<WorldEvent, { readonly type: T }>[] {
  return events.filter((event: WorldEvent): event is Extract<WorldEvent, { readonly type: T }> => event.type === type);
}

void test('a member who falls is recorded on that member alone and pays its own experience penalty', (): void => {
  const world: World = shapeArena([]);
  const second: PlayerState = member(world, offset(-EDGE, 0));
  second.xp = 1000;
  world.player.xp = 40;
  const penalty: number = penaltyFor(world.content.player.deathPenalty, world.content.player.xp, second.level, 1000);
  fell(world, second);
  assert.ok(penalty > 0);
  assert.equal(must(second.death, 'death').xpLost, penalty);
  assert.equal(second.xp, 1000 - penalty);
  assert.equal(world.player.death, null);
  assert.equal(world.player.xp, 40);
});

void test('the first hero can fall and rise while a second member still stands', (): void => {
  const world: World = shapeArena([]);
  const second: PlayerState = member(world, offset(-EDGE, 0));
  second.invulnerable = Infinity;
  fell(world, world.player);
  wait(world);
  assert.equal(choicesOpen(world), true);
  assert.equal(choicesOpen(world, second), false);
  const events: WorldEvent[] = stepWorld(world, [{ type: 'respawn', choice: 'checkpoint' }], SHAPE_DT);
  assert.equal(world.player.alive, true);
  assert.equal(world.player.death, null);
  assert.deepEqual(ofType(events, 'player_respawn'), [{ type: 'player_respawn', hero: world.player.id }]);
});

void test('each member rises at its own checkpoint', (): void => {
  const world: World = shapeArena([]);
  world.zone = { ...world.zone, checkpoints: [{ ...offset(6, 0), id: 'east', radius: 1, marker: null }, { ...offset(-6, 0), id: 'west', radius: 1, marker: null }] };
  const second: PlayerState = member(world, offset(-6, 0));
  second.invulnerable = Infinity;
  world.player.pos = offset(6, 0);
  const events: WorldEvent[] = stepWorld(world, [], SHAPE_DT);
  assert.deepEqual(new Set(ofType(events, 'checkpoint').map((event): string => `${event.hero} ${event.checkpoint}`)), new Set([`${world.player.id} east`, `${second.id} west`]));
  second.invulnerable = 0;
  world.player.invulnerable = Infinity;
  fell(world, second);
  wait(world);
  second.pos = offset(0, 6);
  stepWorld(world, [{ type: 'respawn', choice: 'checkpoint', by: second.id }], SHAPE_DT);
  assert.equal(second.alive, true);
  assert.ok(Math.hypot(second.pos.x - offset(-6, 0).x, second.pos.z - offset(-6, 0).z) < 2);
  assert.deepEqual(world.player.respawn, { type: 'checkpoint', checkpoint: 'east' });
});

void test('a fall while a member stands leaves the monsters fighting, and a rise resets nothing', (): void => {
  const world: World = shapeArena([]);
  const second: PlayerState = member(world, offset(0, 6));
  world.player.invulnerable = Infinity;
  world.player.pos = offset(2, 6);
  const foe: MonsterState = fell(world, second);
  assert.equal(foe.aggro, true);
  wait(world);
  foe.life = 3;
  stepWorld(world, [{ type: 'respawn', choice: 'checkpoint', by: second.id }], SHAPE_DT);
  assert.equal(second.alive, true);
  assert.ok(foe.life < foe.maxLife);
});

void test('when the last member falls the monsters calm, and the first to rise resets the zone once', (): void => {
  const world: World = shapeArena([]);
  const second: PlayerState = member(world, offset(0, 6));
  const first: MonsterState = fell(world, second);
  const last: MonsterState = fell(world, world.player);
  assert.equal(first.aggro, false);
  assert.equal(last.aggro, false);
  wait(world);
  first.life = 3;
  stepWorld(world, [{ type: 'respawn', choice: 'checkpoint', by: second.id }], SHAPE_DT);
  assert.equal(first.life, first.maxLife);
  second.invulnerable = Infinity;
  first.life = 3;
  stepWorld(world, [{ type: 'respawn', choice: 'checkpoint' }], SHAPE_DT);
  assert.equal(world.player.alive, true);
  assert.ok(first.life < first.maxLife);
});

void test('a member of a party of several cannot take the town, and no respawn moves the zone', (): void => {
  const world: World = shapeArena([]);
  const second: PlayerState = member(world, offset(-EDGE, 0));
  const zone: string = world.zone.id;
  world.player.invulnerable = Infinity;
  world.zone = { ...world.zone, deathReturn: { zone: world.content.world.town, exit: 'none' } };
  fell(world, second);
  wait(world);
  stepWorld(world, [{ type: 'respawn', choice: 'town', by: second.id }], SHAPE_DT);
  assert.equal(second.alive, false);
  stepWorld(world, [{ type: 'respawn', choice: 'checkpoint', by: second.id }], SHAPE_DT);
  assert.equal(second.alive, true);
  assert.equal(world.zone.id, zone);
});

void test('a party with one member left respawns as a solo hero does', (): void => {
  const world: World = shapeArena([]);
  leaveParty(world, member(world, offset(-EDGE, 0)).id);
  fell(world, world.player);
  wait(world);
  const events: WorldEvent[] = stepWorld(world, [{ type: 'respawn', choice: 'town' }], SHAPE_DT);
  assert.equal(world.zone.id, world.content.world.town);
  assert.equal(ofType(events, 'zone_changed').length, 1);
});

void test('each member sharing a kill feeds its own tailwind with its own experience', (): void => {
  const world: World = shapeArena([]);
  const second: PlayerState = member(world, offset(-3, 0));
  gusting(second, world.content.tailwind.tiers.length);
  second.tailwind.xp = 0;
  kill(world, dummy(world, offset(0, 4)), FALL);
  const xp = (hero: PlayerState): number => ofType(world.events, 'xp').reduce((sum: number, event): number => sum + (event.hero === hero.id ? event.amount : 0), 0);
  assert.equal(world.player.tailwind.kills, 1);
  assert.equal(second.tailwind.xp, xp(second));
  assert.equal(world.player.tailwind.xp, xp(world.player));
  assert.ok(xp(second) > xp(world.player));
});

void test('a fall ends only the tailwind of the member who fell, and a faded one pays its own hero', (): void => {
  const world: World = shapeArena([]);
  const second: PlayerState = member(world, offset(-EDGE, 0));
  world.player.invulnerable = Infinity;
  gusting(world.player, 1);
  gusting(second, WINDFALL_TIER);
  fell(world, second);
  assert.equal(second.tailwind.points, 0);
  assert.ok(world.player.tailwind.points > 0);
  second.alive = true;
  gusting(second, WINDFALL_TIER);
  second.tailwind.fuse = 0;
  const before: { readonly first: number; readonly second: number } = { first: world.player.gold, second: second.gold };
  const ended = ofType(stepWorld(world, [], SHAPE_DT), 'tailwind_end');
  assert.deepEqual(ended.map((event): number => event.hero), [second.id]);
  assert.ok(must(ended[0], 'end').gold > 0);
  assert.equal(second.gold - before.second, must(ended[0], 'end').gold);
  assert.equal(world.player.gold, before.first);
});

void test('a member moves at its own tailwind pace, and a hero outside a party at the first hero\'s', (): void => {
  const world: World = shapeArena([]);
  const second: PlayerState = member(world, offset(-3, 0));
  gusting(second, world.content.tailwind.tiers.length);
  assert.ok(tailwindPace(world, second) > 1);
  assert.equal(tailwindPace(world, world.player), 1);
  world.party = null;
  assert.equal(tailwindPace(world, second), 1);
});

void test('a member who leaves the party is paid its tailwind', (): void => {
  const world: World = shapeArena([]);
  const second: PlayerState = member(world, offset(-3, 0));
  gusting(second, WINDFALL_TIER);
  leaveParty(world, second.id);
  assert.ok(second.gold > 0);
});

void test('a member walks to its own gold and picks up its own item by command', (): void => {
  const world: World = shapeArena([]);
  const second: PlayerState = member(world, offset(-6, 0));
  const item = must(world.player.inventory.find((held): boolean => held !== null) ?? Object.values(world.player.equipped).find((worn): boolean => worn !== null), 'item');
  const gold: GroundItem = dropOnGround(world, offset(-6, 0), { kind: 'gold', amount: 7 }, second.id);
  const drop: GroundItem = dropOnGround(world, offset(-5, 1), { kind: 'item', item }, second.id);
  const meter: Meter = createMeter(world, []);
  const events: WorldEvent[] = steps(world, 3, [{ type: 'pickup', groundId: drop.id, by: second.id }]);
  assert.equal(second.gold, 7);
  assert.ok(second.inventory.some((held): boolean => held?.uid === item.uid));
  assert.ok(!world.ground.includes(gold) && !world.ground.includes(drop));
  assert.ok(ofType(events, 'pickup').every((event): boolean => event.hero === second.id));
  meter.owned.delete(item.uid);
  assert.equal(readMeter(world, meter, events).filter((measured): boolean => measured.kind === 'gold').length, 0);
  assert.ok(meter.owned.has(item.uid));
  assert.equal(world.player.tally.goldLooted, 0);
});

void test('a second hero outside a party can neither pick up nor respawn', (): void => {
  const world: World = shapeArena([]);
  const second: PlayerState = member(world, offset(-6, 0));
  world.party = null;
  const drop: GroundItem = dropOnGround(world, offset(-6, 0), { kind: 'gold', amount: 7 });
  stepWorld(world, [{ type: 'pickup', groundId: drop.id, by: second.id }], SHAPE_DT);
  assert.equal(second.intent.type, 'idle');
  fell(world, second);
  assert.equal(second.death, null);
  wait(world);
  stepWorld(world, [{ type: 'respawn', choice: 'checkpoint', by: second.id }], SHAPE_DT);
  assert.equal(second.alive, false);
});

function walked(tier: number): number {
  const world: World = shapeArena([]);
  const second: PlayerState = member(world, offset(-6, 0));
  if (tier > 0) gusting(second, tier);
  const from: Vec2 = { ...second.pos };
  steps(world, SLOW, [{ type: 'move', held: false, dest: offset(6, 0), by: second.id }]);
  return Math.hypot(second.pos.x - from.x, second.pos.z - from.z);
}

void test('a member walks further in the same time on a tailwind of its own', (): void => {
  assert.ok(walked(shapeArena([]).content.tailwind.tiers.length) > walked(0));
});

void test('a member who stands on the waypoint rests there without moving the first hero\'s rest point', (): void => {
  const world: World = shapeArena([]);
  world.zone = { ...world.zone, waypoint: { ...offset(-6, 0), radius: 2, marker: null } };
  const second: PlayerState = member(world, offset(-6, 0));
  const before = world.player.respawn;
  stepWorld(world, [], SHAPE_DT);
  assert.deepEqual(second.respawn, { type: 'waypoint' });
  assert.deepEqual(world.player.respawn, before);
  assert.deepEqual(world.player.waypoints.includes(world.zone.id), false);
});

void test('another member falling leaves the first hero\'s dialogue open, and the first hero falling closes it', (): void => {
  const world: World = shapeArena([]);
  const second: PlayerState = member(world, offset(-EDGE, 0));
  const npc = must([...world.content.npcs.values()].find((def): boolean => def.talks.length > 0), 'npc');
  world.dialogue = { npcId: 1, npc, talk: must(npc.talks[0], 'talk'), replay: false, index: 0, furthest: 0 };
  kill(world, second, FALL);
  assert.notEqual(world.dialogue, null);
  kill(world, world.player, FALL);
  assert.equal(world.dialogue, null);
});

void test('entering a zone ends every member\'s tailwind and brings every member to the way in', (): void => {
  const world: World = shapeArena([]);
  const second: PlayerState = member(world, offset(-EDGE, 0));
  gusting(world.player, WINDFALL_TIER);
  gusting(second, WINDFALL_TIER);
  second.respawn = { type: 'checkpoint', checkpoint: 'elsewhere' };
  const town = must(world.content.zones.get(world.content.world.town), 'town');
  enterZone(world, town, { type: 'start' });
  assert.deepEqual([world.player.tailwind.points, second.tailwind.points], [0, 0]);
  assert.deepEqual(second.respawn, { type: 'start' });
  assert.deepEqual(second.pos, world.player.pos);
});

void test('the meter books only the first hero\'s own share of a party kill', (): void => {
  const world: World = shapeArena([]);
  const second: PlayerState = member(world, offset(-3, 0));
  const meter: Meter = createMeter(world, []);
  kill(world, dummy(world, offset(0, 4)), FALL);
  const own: number = ofType(world.events, 'xp').filter((event): boolean => event.hero === world.player.id).reduce((sum: number, event): number => sum + event.amount, 0);
  const booked: number = readMeter(world, meter, world.events).reduce((sum: number, measured): number => (measured.kind === 'xp' ? sum + measured.amount : sum), 0);
  assert.ok(own > 0 && second.xp > 0);
  assert.equal(booked, own);
});
