import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMemoryStore } from '../../test/backend-support.ts';
import type { LootTicket } from '../../sim/world/ledger.ts';
import type { KeyValueStore } from './backend.ts';
import { createTicketAges, readTicketAges, TICKET_AGES, TICKET_AGES_KEY } from './ticket-ages.ts';
import type { TicketAges } from './ticket-ages.ts';

const LIFE_MS: number = 900_000;
const START: number = Date.UTC(2026, 11, 25);

function hand(...ids: readonly number[]): readonly LootTicket[] {
  return ids.map((id: number): LootTicket => ({ id, seed: id }));
}

function kept(store: KeyValueStore): Record<string, number> {
  return Object.fromEntries(readTicketAges(store.read(TICKET_AGES_KEY)));
}

void test('a ticket keeps the age it had after the page is loaded again', (): void => {
  const store: KeyValueStore = createMemoryStore();
  createTicketAges(store).note(hand(1, 2), START, LIFE_MS);
  const again: TicketAges = createTicketAges(store);
  again.note(hand(1, 2, 3), START + 600_000, LIFE_MS);
  assert.deepEqual([again.firstSeen(1), again.firstSeen(2), again.firstSeen(3)], [START, START, START + 600_000]);
});

void test('a ticket that is no longer listed is forgotten when its life has ended, so the record stays small', (): void => {
  const store: KeyValueStore = createMemoryStore();
  const ages: TicketAges = createTicketAges(store);
  ages.note(hand(1, 2), START, LIFE_MS);
  ages.note(hand(2, 3), START + 1000, LIFE_MS);
  assert.deepEqual(kept(store), { 1: START, 2: START, 3: START + 1000 });
  ages.note(hand(4), START + LIFE_MS, LIFE_MS);
  assert.deepEqual(kept(store), { 3: START + 1000, 4: START + LIFE_MS });
});

void test('a ticket the server lists at the very end of its life is not made young again', (): void => {
  const ages: TicketAges = createTicketAges(createMemoryStore());
  ages.note(hand(1), START, LIFE_MS);
  ages.note(hand(1), START + LIFE_MS + 200, LIFE_MS);
  assert.equal(ages.firstSeen(1), START);
});

for (const [name, wrong] of [['ahead of the clock', START + 5000], ['long past a life the server says is not over', START - LIFE_MS - TICKET_AGES.slackMs]] as const) {
  void test(`an age ${name} is not believed, and the ticket counts from now`, (): void => {
    const store: KeyValueStore = createMemoryStore();
    store.write(TICKET_AGES_KEY, JSON.stringify({ 1: wrong }));
    const ages: TicketAges = createTicketAges(store);
    ages.note(hand(1), START, LIFE_MS);
    assert.equal(ages.firstSeen(1), START);
    assert.deepEqual(kept(store), { 1: START });
  });
}

void test('two open pages keep the older age of a ticket they share', (): void => {
  const store: KeyValueStore = createMemoryStore();
  const first: TicketAges = createTicketAges(store);
  const second: TicketAges = createTicketAges(store);
  first.note(hand(1), START, LIFE_MS);
  second.note(hand(1, 2), START + 2000, LIFE_MS);
  first.note(hand(1, 2), START + 4000, LIFE_MS);
  assert.deepEqual([first.firstSeen(1), first.firstSeen(2), second.firstSeen(1)], [START, START + 2000, START]);
  assert.deepEqual(kept(store), { 1: START, 2: START + 2000 });
});

void test('a damaged record is read as far as it makes sense', (): void => {
  assert.deepEqual(readTicketAges('{"a":1,"0":2,"-3":4,"5":"x","6":null,"7":12}'), new Map<number, number>([[7, 12]]));
  for (const text of [null, '', '{', '[1,2]', '7', 'null']) assert.equal(readTicketAges(text).size, 0, String(text));
});

void test('every ticket of a life full of finds is remembered over a reload, and an unlisted age ahead of the clock is dropped', (): void => {
  const store: KeyValueStore = createMemoryStore();
  store.write(TICKET_AGES_KEY, JSON.stringify({ 9000: START + LIFE_MS * 100 }));
  const ages: TicketAges = createTicketAges(store);
  const ids: readonly number[] = Array.from({ length: 3000 }, (_: unknown, index: number): number => index + 1);
  for (let from: number = 0; from < ids.length; from += 16) ages.note(hand(...ids.slice(from, from + 16)), START + from, LIFE_MS);
  const again: TicketAges = createTicketAges(store);
  again.note(hand(1), START + 5000, LIFE_MS);
  assert.deepEqual([again.firstSeen(1), again.firstSeen(17), again.firstSeen(3000), again.firstSeen(9000)], [START, START + 16, START + 2992, undefined]);
  assert.equal(Object.keys(kept(store)).length, ids.length);
});

void test('ages are still known on this page when the browser refuses to store them', (): void => {
  const store = createMemoryStore();
  store.failWrites = true;
  const ages: TicketAges = createTicketAges(store);
  ages.note(hand(1), START, LIFE_MS);
  ages.note(hand(1), START + 1000, LIFE_MS);
  assert.equal(ages.firstSeen(1), START);
});
