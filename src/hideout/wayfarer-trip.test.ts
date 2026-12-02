import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LiveEvent, Stand } from '../backend/live.ts';
import type { LivePlayer, ServerFrame } from '../backend/live-protocol.ts';
import { readServerFrame } from '../backend/live-protocol.ts';
import { createWayfarerTrip, inviteWayfarer } from './wayfarer-trip.ts';

const HERO: Stand = { zone: 'ledger_hall_1', x: 10, z: 12, facing: 0 };
const GUIDE: LivePlayer = { id: 'resident-wayfarer', resident: true, name: 'Wayfarer', username: null, hero: 'man', worn: {}, x: 9, z: 10, facing: 0 };

void test('a traveller draws one server-owned Wayfarer on the matching floor and clears him on disconnect', (): void => {
  const drawn: LiveEvent[] = [];
  const sent: string[] = [];
  const trip = createWayfarerTrip((frame: string): boolean => { sent.push(frame); return true; }, (event: LiveEvent): void => { drawn.push(event); });
  trip.frame(HERO, 0, true);
  assert.equal(sent.length, 0);
  trip.hear({ type: 'party', frame: { type: 'party_wayfarer', state: 'reserved' } });
  trip.frame(HERO, 100, false);
  const pose: ServerFrame | null = readServerFrame(JSON.stringify({ type: 'party_wayfarer_pose', zone: HERO.zone, player: GUIDE }));
  assert.ok(pose?.type === 'party');
  trip.hear(pose);
  trip.frame({ ...HERO, zone: 'hideout' }, 110, true);
  assert.equal(drawn.length, 0);
  trip.frame(HERO, 120, true);
  trip.frame(HERO, 170, false);
  assert.deepEqual(drawn, [{ type: 'joined', player: GUIDE }]);
  trip.hear({ type: 'party', frame: { type: 'party_wayfarer_pose', zone: 'ledger_hall_1', player: { ...GUIDE, z: 11 } } });
  trip.frame(HERO, 320, false);
  assert.equal(drawn.at(-1)?.type, 'moves');
  for (const event of [{ type: 'away' }, { type: 'present', you: 'h', players: [], chat: null }] satisfies LiveEvent[]) {
    trip.hear(event);
    trip.frame(HERO, 350, false);
    assert.equal(drawn.at(-1)?.type, 'joined');
  }
  trip.hear({ type: 'gone' });
  trip.frame(HERO, 1000, false);
  assert.deepEqual(drawn.at(-1), { type: 'left', id: GUIDE.id });
  assert.equal(sent.length, 3);
});

void test('the companion chat action distinguishes an older server from a failed send', (): void => {
  const sent: string[] = [];
  const party = (frame: string): boolean => { sent.push(frame); return true; };
  assert.equal(inviteWayfarer({ party }), 'unavailable');
  assert.deepEqual(sent, []);
  assert.equal(inviteWayfarer({ party, canInviteWayfarer: (): boolean => true }), 'sent');
  assert.deepEqual(sent, [JSON.stringify({ type: 'wayfarer_invite' })]);
  assert.equal(inviteWayfarer({ party: (): boolean => false, canInviteWayfarer: (): boolean => true }), 'unsent');
});
