import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fellWarden, idle, onFloor, STAIR_GROUND, wardensInRow } from '../../test/stair-support.ts';
import { must } from '../../test/support.ts';
import { giveTickets } from './ledger.ts';
import { goThrough, portalEndHere } from './portal.ts';
import type { HoardGain } from './run-hoard.ts';
import { HOARD, winHoard } from './run-spoils.ts';
import { setOut } from './run-table.ts';
import type { GroundItem, World, WorldEvent } from './types.ts';

const RAIN: number = 30;

function home(world: World): void {
  goThrough(world, must(portalEndHere(world), 'a way home'));
}

function lying(world: World): HoardGain {
  return {
    gold: world.ground.reduce((sum: number, ground: GroundItem): number => sum + (ground.content.kind === 'gold' ? ground.content.amount : 0), 0),
    items: world.ground.filter((ground: GroundItem): boolean => ground.content.kind === 'item').length,
  };
}

void test('the way home wins the hoard: all of it comes down in the Hideout, piece by piece, as a leader would have dropped it', (): void => {
  const world: World = onFloor(60);
  wardensInRow(world, 3);
  const held = must(world.run.hoard, 'a hoard');
  world.ground = [];
  const purse: number = world.player.gold;
  home(world);
  const events: WorldEvent[] = idle(world);
  assert.deepEqual(events.find((event: WorldEvent): boolean => event.type === 'hoard_won'), { type: 'hoard_won', row: 3, gold: held.gold, items: held.items });
  assert.equal(world.run.hoard, undefined);
  assert.equal(world.run.way, undefined);
  idle(world, HOARD.hush + HOARD.every);
  assert.ok(lying(world).items > 0 && lying(world).items < held.items);
  idle(world, RAIN);
  assert.equal(lying(world).items, held.items);
  assert.equal(lying(world).gold + world.player.gold - purse, held.gold);
  assert.equal(world.run.owed, undefined);
  for (const ground of world.ground) if (ground.content.kind === 'item') assert.notEqual(ground.content.item.rarity, 'common');
});

void test('one Warden alone wins nothing and says nothing', (): void => {
  const world: World = onFloor(60);
  fellWarden(world);
  home(world);
  const events: WorldEvent[] = idle(world, 3);
  assert.equal(events.some((event: WorldEvent): boolean => event.type === 'hoard_won' || event.type === 'hoard_lost'), false);
  assert.deepEqual(lying(world), { gold: 0, items: 0 });
  assert.equal(world.run.hoard, undefined);
});

void test('setting out again before the hoard is all down keeps the rest for the next visit', (): void => {
  const world: World = onFloor(60);
  wardensInRow(world, 4);
  home(world);
  idle(world, HOARD.hush + HOARD.every * 2);
  const waiting = must(world.run.owed, 'the rest');
  world.service = { kind: 'descent', owner: 'descent_table', anchor: { x: 0, z: 0 } };
  setOut(world, { zone: STAIR_GROUND, depth: 60, pins: [], route: { seed: 0, choices: [] } });
  assert.equal(world.run.hoard, undefined);
  idle(world, 2);
  assert.deepEqual([world.run.owed?.items, world.run.owed?.gold], [waiting.items, waiting.gold]);
  fellWarden(world);
  home(world);
  idle(world, RAIN);
  assert.equal(lying(world).items, waiting.items);
});

void test('an item that cannot be made stays owed until it can', (): void => {
  const world: World = onFloor(60);
  wardensInRow(world, 2);
  const held = must(world.run.hoard, 'a hoard');
  world.run.hoard = { ...held, level: 0 };
  home(world);
  idle(world, RAIN);
  assert.equal(lying(world).items, 0);
  const owed = must(world.run.owed, 'the items');
  assert.deepEqual([owed.gold, owed.items], [0, held.items]);
  world.run.owed = { ...owed, level: held.level };
  idle(world, RAIN);
  assert.equal(lying(world).items, held.items);
  assert.equal(world.run.owed, undefined);
});

void test('with a server the items take one loot ticket each and wait for more when the hand is empty, but not for ever', (): void => {
  const world: World = onFloor(60);
  wardensInRow(world, 3);
  const held = must(world.run.hoard, 'a hoard');
  world.ledger.tickets = [];
  world.ledger.claims = [];
  world.ledger.waiting = [];
  world.ledger.spent.clear();
  giveTickets(world, [{ id: 1, seed: 11 }, { id: 2, seed: 12 }]);
  home(world);
  idle(world, HOARD.hush + HOARD.every * 6);
  assert.equal(lying(world).items, 2);
  assert.deepEqual(world.ledger.claims.map((claim) => claim.source.kind), ['leader', 'leader']);
  giveTickets(world, [{ id: 3, seed: 13 }]);
  idle(world, HOARD.every * 2);
  assert.equal(lying(world).items, 3);
  idle(world, HOARD.patience * 0.9);
  assert.equal(lying(world).items, 3);
  winHoard(world);
  idle(world, HOARD.patience * held.items);
  assert.equal(lying(world).items, held.items);
});
