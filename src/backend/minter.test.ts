import assert from 'node:assert/strict';
import { test } from 'node:test';
import { content, createFakeClock, createFakeServer, createFakeTimers, createMemoryStore, settle } from '../../test/backend-support.ts';
import type { FakeClock, FakeServer, FakeTimers } from '../../test/backend-support.ts';
import { FAKE_TICKETS } from '../../test/fake-ledger.ts';
import { must, worldIn } from '../../test/support.ts';
import { makeItem } from '../../sim/world/ledger.ts';
import type { ItemSource } from '../../sim/world/ledger.ts';
import { rollDrop } from '../../sim/world/loot.ts';
import { readSave, toSave } from '../../sim/save.ts';
import { dropOnGround } from '../../sim/world/ground.ts';
import { pickUp } from '../../sim/world/finds.ts';
import { urgentEvents } from '../save-events.ts';
import type { GroundItem, ItemInstance, World } from '../../sim/world/types.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { KeyValueStore } from './backend.ts';
import { createLedgerApi } from './ledger-api.ts';
import { createMinter, MINTER } from './minter.ts';
import type { Minter } from './minter.ts';
import { serializeSyncRecord, SYNC_KEY } from './sync-record.ts';

const SERVER: string = 'http://localhost:8787';
const STARTING_BASE: string = content.player.startingItems[0] ?? '';
const START: ItemSource = { kind: 'start', base: STARTING_BASE };
const MONSTER: ItemSource = { kind: 'monster', monster: 'unfinished_brute', zone: 'hall_of_time' };

interface Rig {
  readonly fake: FakeServer;
  readonly clock: FakeClock;
  readonly timers: FakeTimers;
  readonly store: KeyValueStore;
  readonly minter: Minter;
}

async function rig(signedIn: boolean = true): Promise<Rig> {
  const clock: FakeClock = createFakeClock();
  const timers: FakeTimers = createFakeTimers(clock);
  const fake: FakeServer = createFakeServer(clock);
  const store: KeyValueStore = createMemoryStore();
  if (signedIn) {
    await fake.fetch(`${SERVER}/v1/guest`, { method: 'POST' });
    store.write(SYNC_KEY, serializeSyncRecord({ serverUrl: SERVER, accountId: 'account-1', token: 'token-1', revision: 0, updatedAt: null, savedAt: null, pending: false, overwriteCloud: false }));
  }
  const minter: Minter = createMinter({ serverUrl: SERVER, store, api: createLedgerApi(SERVER, fake.fetch, content), clock: clock.read, timers: timers.timers });
  return { fake, clock, timers, store, minter };
}

function world(): World {
  const made: World = worldIn(content, content.world.start, 3);
  made.ledger.waiting = [];
  return made;
}

async function pumpTwice(minter: Minter, held: World): Promise<void> {
  minter.pump(held);
  await settle();
  await settle();
  minter.pump(held);
}

void test('the first pump asks for tickets, and the next drop is rolled from one and confirmed with the same item', async (): Promise<void> => {
  const { fake, minter } = await rig();
  const held: World = world();
  await pumpTwice(minter, held);
  assert.equal(held.ledger.tickets.length, FAKE_TICKETS.outstanding);
  const item: ItemInstance = must(makeItem(held, 1, STARTING_BASE, 'common', START), 'item');
  held.player.inventory[0] = item;
  assert.equal(minter.unverified(held, item), false);
  minter.pump(held);
  assert.equal(minter.unverified(held, item), false);
  await settle();
  await settle();
  assert.equal(minter.pump(held), true);
  assert.equal(minter.pump(held), false);
  const confirmed = must(held.player.inventory[0], 'confirmed');
  const minted = must(fake.ledger.items[0], 'ledger row');
  assert.equal(confirmed.ledger, minted.id);
  assert.deepEqual({ ...confirmed, ledger: null }, item);
  assert.equal(minter.unverified(held, confirmed), false);
});

void test('the first drop is minted from a ticket as a first claim, and a second first claim is refused by the fake ledger', async (): Promise<void> => {
  const { fake, minter } = await rig();
  const held: World = world();
  delete held.player.flags[content.player.firstDrop.flag];
  await pumpTwice(minter, held);
  const first: ItemInstance = must(rollDrop(held, 1, null, MONSTER), 'first');
  held.player.inventory[0] = first;
  minter.pump(held);
  await settle();
  await settle();
  assert.equal(minter.pump(held), true);
  const confirmed = must(held.player.inventory[0], 'confirmed first');
  assert.ok(confirmed.ledger !== null);
  assert.equal(minter.unverified(held, confirmed), false);

  delete held.player.flags[content.player.firstDrop.flag];
  const duplicate: ItemInstance = must(rollDrop(held, 1, null, MONSTER), 'second first');
  held.player.inventory[1] = duplicate;
  minter.pump(held);
  await settle();
  await settle();
  minter.pump(held);
  assert.equal(minter.unverified(held, duplicate), true);
  assert.equal(fake.ledger.items.length, 1);
});

void test('starting gear made before any ticket is claimed once the tickets arrive, and says nothing while it waits', async (): Promise<void> => {
  const { fake, minter } = await rig();
  const fresh: World = createWorld(content, { seed: 9, save: null });
  const worn: ItemInstance[] = Object.values(fresh.player.equipped).filter((item: ItemInstance | null): item is ItemInstance => item !== null);
  const carried: ItemInstance[] = fresh.player.inventory.filter((item: ItemInstance | null): item is ItemInstance => item !== null);
  const starting: ItemInstance[] = [...worn, ...carried];
  assert.ok(starting.length > 0);
  assert.ok(starting.every((item: ItemInstance): boolean => !minter.unverified(fresh, item)));
  minter.pump(fresh);
  await settle();
  await settle();
  minter.pump(fresh);
  await settle();
  await settle();
  minter.pump(fresh);
  const now: ItemInstance[] = [...Object.values(fresh.player.equipped), ...fresh.player.inventory].filter((item: ItemInstance | null): item is ItemInstance => item !== null);
  assert.ok(now.every((item: ItemInstance): boolean => item.ledger !== null));
  assert.equal(fake.ledger.items.length, starting.length);
});

void test('without a sign-in record nothing is asked and drops never show Unverified', async (): Promise<void> => {
  const { fake, clock, minter } = await rig(false);
  const held: World = world();
  await pumpTwice(minter, held);
  const item: ItemInstance = must(makeItem(held, 1, null, null, START), 'item');
  minter.pump(held);
  clock.now += MINTER.graceMs * 2;
  assert.equal(fake.requests.length, 0);
  assert.equal(minter.unverified(held, item), false);
});

void test('while the server has never answered this session nothing shows Unverified', async (): Promise<void> => {
  const { fake, clock, minter } = await rig();
  fake.goDown();
  const held: World = world();
  await pumpTwice(minter, held);
  const item: ItemInstance = must(makeItem(held, 1, null, 'magic', MONSTER), 'item');
  held.player.inventory[0] = item;
  minter.pump(held);
  clock.now += MINTER.graceMs * 2;
  minter.pump(held);
  assert.equal(minter.unverified(held, item), false);
});

void test('a refused mint leaves the item unverified and is never sent again', async (): Promise<void> => {
  const { fake, minter } = await rig();
  const held: World = world();
  await pumpTwice(minter, held);
  const item: ItemInstance = must(makeItem(held, 1, null, null, { kind: 'monster', monster: 'no_such_monster', zone: held.zone.id }), 'item');
  minter.pump(held);
  await settle();
  await settle();
  minter.pump(held);
  assert.equal(minter.unverified(held, item), true);
  assert.equal(fake.count('POST', '/v1/items/mint'), 1);
});

void test('a mint lost on the network is retried with the same ticket, and a longer outage recovers on the next delayed attempt', async (): Promise<void> => {
  const { fake, clock, timers, minter } = await rig();
  const held: World = world();
  await pumpTwice(minter, held);
  fake.loseNextAnswer('POST', '/v1/items/mint');
  const kept: ItemInstance = must(makeItem(held, 1, STARTING_BASE, 'common', START), 'kept');
  held.player.inventory[0] = kept;
  minter.pump(held);
  await settle();
  await timers.advance(MINTER.retryMs);
  minter.pump(held);
  assert.equal(fake.count('POST', '/v1/items/mint'), 2);
  assert.equal(fake.ledger.items.length, 1);
  assert.equal(must(held.player.inventory[0], 'kept').ledger, fake.ledger.items[0]?.id);
  fake.goDown();
  const lost: ItemInstance = must(makeItem(held, 1, STARTING_BASE, 'common', START), 'lost');
  held.player.inventory[1] = lost;
  minter.pump(held);
  await settle();
  await timers.advance(MINTER.retryMs);
  await timers.advance(MINTER.retryMs * 2);
  clock.now += MINTER.graceMs;
  assert.equal(minter.unverified(held, lost), false);
  assert.equal(timers.pending(), 0);
  fake.comeUp();
  clock.now += MINTER.refillGapMs;
  await pumpTwice(minter, held);
  const recovered: ItemInstance = must(held.player.inventory[1], 'recovered');
  assert.equal(fake.ledger.items.length, 2);
  assert.equal(recovered.ledger, fake.ledger.items[1]?.id);
  assert.equal(minter.unverified(held, recovered), false);
});

void test('the hand is refreshed when it runs low or half its life has passed, never faster than the refill gap', async (): Promise<void> => {
  const { fake, clock, minter } = await rig();
  const held: World = world();
  await pumpTwice(minter, held);
  assert.equal(fake.count('POST', '/v1/items/tickets'), 1);
  for (let index: number = 0; index < FAKE_TICKETS.outstanding - MINTER.lowTickets + 1; index += 1) makeItem(held, 1, null, null, START);
  await pumpTwice(minter, held);
  assert.equal(fake.count('POST', '/v1/items/tickets'), 1);
  clock.now += MINTER.refillGapMs;
  await pumpTwice(minter, held);
  assert.equal(fake.count('POST', '/v1/items/tickets'), 2);
  assert.equal(held.ledger.tickets.length, FAKE_TICKETS.outstanding);
  clock.now += FAKE_TICKETS.lifeMs * MINTER.refreshShare + 1;
  await pumpTwice(minter, held);
  assert.equal(fake.count('POST', '/v1/items/tickets'), 3);
});

void test('a hand that has outlived its life is dropped, so a drop is not rolled from a ticket the server will refuse', async (): Promise<void> => {
  const { fake, clock, minter } = await rig();
  const held: World = world();
  await pumpTwice(minter, held);
  assert.equal(held.ledger.tickets.length, FAKE_TICKETS.outstanding);
  fake.goDown();
  clock.now += FAKE_TICKETS.lifeMs;
  minter.pump(held);
  await settle();
  await settle();
  assert.deepEqual(held.ledger.tickets, []);
  const mints: number = fake.count('POST', '/v1/items/mint');
  const item: ItemInstance = must(makeItem(held, 1, null, 'magic', MONSTER), 'item');
  held.player.inventory[0] = item;
  minter.pump(held);
  clock.now += MINTER.graceMs;
  assert.equal(minter.unverified(held, item), false);
  fake.comeUp();
  clock.now += MINTER.refillGapMs;
  await pumpTwice(minter, held);
  assert.equal(minter.unverified(held, item), true);
  assert.equal(fake.count('POST', '/v1/items/mint'), mints);
});

void test('a ticket that comes back in a refreshed hand keeps the age it had, so it is dropped when its own life ends', async (): Promise<void> => {
  const { fake, clock, minter } = await rig();
  const held: World = world();
  await pumpTwice(minter, held);
  const first: ReadonlySet<number> = new Set<number>(held.ledger.tickets.map((ticket) => ticket.id));
  clock.now += FAKE_TICKETS.lifeMs * MINTER.refreshShare + 1;
  makeItem(held, 1, null, null, START);
  await pumpTwice(minter, held);
  assert.equal(fake.count('POST', '/v1/items/tickets'), 2);
  const kept: readonly number[] = held.ledger.tickets.map((ticket) => ticket.id).filter((id: number): boolean => first.has(id));
  assert.ok(kept.length > 0);
  fake.goDown();
  clock.now += FAKE_TICKETS.lifeMs * MINTER.refreshShare;
  minter.pump(held);
  assert.ok(held.ledger.tickets.every((ticket): boolean => !first.has(ticket.id)));
  assert.ok(held.ledger.tickets.length > 0);
});

void test('a ticket the server has stopped listing is dropped when its life ends while a refreshed hand is on its way', async (): Promise<void> => {
  const { fake, clock, minter } = await rig();
  const held: World = world();
  await pumpTwice(minter, held);
  const first: ReadonlySet<number> = new Set<number>(held.ledger.tickets.map((ticket) => ticket.id));
  clock.now += FAKE_TICKETS.lifeMs - 1;
  for (const ticket of fake.ledger.tickets) ticket.state = 'expired';
  minter.pump(held);
  clock.now += 2;
  await settle();
  await settle();
  minter.pump(held);
  assert.equal(fake.count('POST', '/v1/items/tickets'), 2);
  assert.ok(held.ledger.tickets.length > 0);
  assert.ok(held.ledger.tickets.every((ticket): boolean => !first.has(ticket.id)));
});

void test('starting gear waiting for a ticket never shows Unverified when signed out, and shows Unverified after the grace period if the server answered without tickets', async (): Promise<void> => {
  const { minter: signedOut, clock: outClock } = await rig(false);
  const fresh: World = createWorld(content, { seed: 9, save: null });
  const waiting: ItemInstance[] = Object.values(fresh.player.equipped).filter((item: ItemInstance | null): item is ItemInstance => item !== null && fresh.ledger.waiting.some((late): boolean => late.uid === item.uid));
  assert.ok(waiting.length > 0);
  outClock.now += MINTER.graceMs * 2;
  assert.ok(waiting.every((item: ItemInstance): boolean => !signedOut.unverified(fresh, item)));

  const { fake, clock, minter } = await rig();
  fake.plan(429);
  const online: World = createWorld(content, { seed: 9, save: null });
  const onlineWaiting: ItemInstance[] = Object.values(online.player.equipped).filter((item: ItemInstance | null): item is ItemInstance => item !== null && online.ledger.waiting.some((late): boolean => late.uid === item.uid));
  assert.ok(onlineWaiting.length > 0);
  await pumpTwice(minter, online);
  assert.ok(onlineWaiting.every((item: ItemInstance): boolean => !minter.unverified(online, item)));
  clock.now += MINTER.graceMs;
  assert.ok(onlineWaiting.every((item: ItemInstance): boolean => minter.unverified(online, item)));
});

void test('a mismatched roll from the server marks the item Unverified immediately', async (): Promise<void> => {
  const { fake, minter } = await rig();
  const held: World = world();
  await pumpTwice(minter, held);
  const item: ItemInstance = must(makeItem(held, 1, STARTING_BASE, 'common', START), 'item');
  held.player.inventory[0] = { ...item, level: 99 };
  minter.pump(held);
  await settle();
  await settle();
  assert.equal(minter.pump(held), false);
  assert.equal(minter.unverified(held, must(held.player.inventory[0], 'tampered')), true);
  assert.equal(fake.ledger.items.length, 1);
});

void test('an auth failure on mint is not treated as a refusal and retries once the player signs back in', async (): Promise<void> => {
  const { fake, clock, store, minter } = await rig();
  const held: World = world();
  await pumpTwice(minter, held);
  store.write(SYNC_KEY, serializeSyncRecord({ serverUrl: SERVER, accountId: 'account-1', token: 'expired-token', revision: 0, updatedAt: null, savedAt: null, pending: false, overwriteCloud: false }));
  const item: ItemInstance = must(makeItem(held, 1, STARTING_BASE, 'common', START), 'item');
  held.player.inventory[0] = item;
  minter.pump(held);
  await settle();
  await settle();
  minter.pump(held);
  clock.now += MINTER.graceMs * 2;
  assert.equal(minter.unverified(held, item), false);
  assert.equal(fake.ledger.items.length, 0);

  store.write(SYNC_KEY, serializeSyncRecord({ serverUrl: SERVER, accountId: 'account-1', token: 'token-1', revision: 0, updatedAt: null, savedAt: null, pending: false, overwriteCloud: false }));
  minter.pump(held);
  await settle();
  await settle();
  assert.equal(minter.pump(held), true);
  const confirmed = must(held.player.inventory[0], 'confirmed after sign-in');
  assert.ok(confirmed.ledger !== null);
  assert.equal(minter.unverified(held, confirmed), false);
});

function dropGear(held: World): GroundItem {
  const item: ItemInstance = must(makeItem(held, 1, STARTING_BASE, 'common', START), 'gear');
  return dropOnGround(held, held.player.pos, { kind: 'item', item });
}

void test('confirming a loose drop skips the urgent write until pickup saves its verified gear', async (): Promise<void> => {
  const { fake, minter } = await rig();
  const held: World = world();
  await pumpTwice(minter, held);
  const ground: GroundItem = dropGear(held);
  minter.pump(held);
  const before = toSave(held);
  await settle();
  await settle();
  assert.equal(minter.pump(held), false);
  assert.deepEqual(toSave(held), before);
  const ledger: string = must(fake.ledger.items[0], 'mint').id;
  assert.ok(ground.content.kind === 'item' && ground.content.item.ledger === ledger);
  held.events.length = 0;
  pickUp(held, ground);
  assert.ok(urgentEvents(held.events));
  const saved = must(readSave(content, toSave(held)), 'save');
  assert.ok(saved.inventory.some((item: ItemInstance | null): boolean => item?.ledger === ledger));
});

for (const kept of [true, false]) {
  void test(`a ${kept ? 'kept spill' : 'pickup before the reply'} still needs an urgent save alongside loose drops`, async (): Promise<void> => {
    const { fake, minter } = await rig();
    const held: World = world();
    await pumpTwice(minter, held);
    const ground: GroundItem = dropGear(held);
    ground.kept = kept;
    dropGear(held);
    minter.pump(held);
    if (!kept) pickUp(held, ground);
    await settle();
    await settle();
    assert.equal(minter.pump(held), true);
    const save = toSave(held);
    const ledger: string = must(fake.ledger.items[0], 'mint').id;
    assert.ok((kept ? save.spilled : save.inventory).some((item: ItemInstance | null): boolean => item?.ledger === ledger));
    assert.equal(minter.pump(held), false);
  });
}

void test('a loose drop in the active portal snapshot needs an urgent save on confirmation', async (): Promise<void> => {
  const { fake, minter } = await rig();
  const held: World = world();
  await pumpTwice(minter, held);
  dropGear(held);
  minter.pump(held);
  held.portal = { way: 'scroll', zone: held.zone.id, pos: held.player.pos, respawn: { type: 'start' }, reach: 1, kept: null };
  await settle();
  await settle();
  assert.equal(minter.pump(held), true);
  const drop = must(toSave(held).portal?.kept?.ground[0], 'portal drop');
  assert.ok(drop.content.kind === 'item' && drop.content.item.ledger === must(fake.ledger.items[0], 'mint').id);
});
