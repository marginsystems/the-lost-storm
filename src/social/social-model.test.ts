import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FriendsList } from '../backend/api.ts';
import type { OnlineList } from '../backend/online-api.ts';
import type { Person } from './social-model.ts';
import { dueOnline, friendPeople, friendsOnline, onlineNote, onlinePeople, onlineTotal, personPlace, SOCIAL, unlistedText } from './social-model.ts';

const ONLINE: OnlineList = {
  players: [
    { name: 'Bo Reed', level: 7, zone: 'hideout', friend: true, you: false },
    { name: 'Cy', level: 20, zone: null, friend: false, you: false },
    { name: 'Ada', level: 12, zone: 'somewhere_new', friend: false, you: true },
  ],
  more: 0,
  visitors: 1,
};

const FRIENDS: FriendsList = {
  friends: [
    { name: 'Dee', here: false, online: false, zone: null },
    { name: 'bo reed', here: true, online: true, zone: 'hideout' },
  ],
  incoming: ['Eve'],
  outgoing: ['Fay'],
};

const zoneName = (zone: string): string | null => (zone === 'hideout' ? 'The Hideout' : null);

void test('online rows keep the server order and say who is you and who is a friend', (): void => {
  assert.deepEqual(onlinePeople(ONLINE).map((person: Person): string => `${person.kind}:${person.name}`), ['friend:Bo Reed', 'player:Cy', 'you:Ada']);
  assert.deepEqual(onlinePeople(null), []);
  assert.equal(onlineTotal(ONLINE), 4);
  assert.equal(onlineTotal(null), null);
});

void test('friends take their level from the online list and requests come first', (): void => {
  const people: readonly Person[] = friendPeople(FRIENDS, ONLINE);
  assert.deepEqual(people.map((person: Person): string => `${person.kind}:${person.name}:${String(person.level)}`), ['incoming:Eve:null', 'friend:bo reed:7', 'friend:Dee:null', 'outgoing:Fay:null']);
  assert.equal(friendsOnline(FRIENDS), 1);
});

void test('a row says the level and the zone, and never an id the game has no name for', (): void => {
  const places: readonly string[] = [...onlinePeople(ONLINE), ...friendPeople(FRIENDS, null)].map((person: Person): string => personPlace(person, zoneName));
  assert.deepEqual(places, ['Level 7 · The Hideout', 'Level 20 · In play', 'Level 12 · In play', 'asks to be friends', 'The Hideout', 'Offline', 'request sent']);
});

void test('the lines under the list say what is not shown', (): void => {
  assert.equal(unlistedText(ONLINE), 'and 1 player without a name yet');
  assert.equal(unlistedText({ ...ONLINE, more: 5 }), 'and 6 more players');
  assert.equal(unlistedText({ ...ONLINE, visitors: 0 }), '');
  assert.equal(onlineNote(null, false), SOCIAL.looking);
  assert.equal(onlineNote(null, true), SOCIAL.unreached);
  assert.equal(onlineNote(ONLINE, true), '');
  assert.equal(onlineNote({ players: ONLINE.players.slice(2), more: 0, visitors: 0 }, false), SOCIAL.alone);
});

void test('the list is asked for more often while it is open', (): void => {
  assert.equal(dueOnline(0, null, false), true);
  assert.equal(dueOnline(SOCIAL.openEveryMs, 0, true), true);
  assert.equal(dueOnline(SOCIAL.openEveryMs, 0, false), false);
  assert.equal(dueOnline(SOCIAL.playEveryMs, 0, false), true);
});
