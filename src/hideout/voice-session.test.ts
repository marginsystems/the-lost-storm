import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { VoiceReach, VoiceSession } from './voice-session.ts';
import { createVoiceSession, VOICE_SESSION } from './voice-session.ts';

const HERE: VoiceReach = { playing: true, linked: true, party: true, nearby: true };
const UNLINKED: VoiceReach = { playing: true, linked: false, party: false, nearby: false };
const WELCOMED: VoiceReach = { playing: true, linked: true, party: false, nearby: false };

function talking(): VoiceSession {
  const session: VoiceSession = createVoiceSession();
  session.choose('party');
  assert.equal(session.live(), null);
  assert.equal(session.opened(), 'live');
  assert.equal(session.frame(HERE, 0), 'same');
  assert.equal(session.live(), 'party');
  return session;
}

void test('the chosen channel comes back after a reconnect, even when the party is known a moment after the welcome', (): void => {
  const session: VoiceSession = talking();
  assert.equal(session.lost(), 'lost');
  assert.equal(session.live(), null);
  assert.equal(session.wanted(), 'party');
  assert.equal(session.frame(UNLINKED, 1000), 'same');
  assert.equal(session.frame(UNLINKED, 60000), 'same');
  assert.equal(session.frame(WELCOMED, 61000), 'same');
  assert.equal(session.frame(HERE, 61500), 'live');
  assert.equal(session.live(), 'party');
  assert.equal(session.frame(HERE, 61516), 'same');
});

void test('a dropped connection is noticed from the frame alone', (): void => {
  const session: VoiceSession = talking();
  assert.equal(session.frame(UNLINKED, 10), 'lost');
  assert.equal(session.lost(), 'same');
  assert.equal(session.frame(HERE, 20), 'live');
});

void test('leaving the party or the game turns voice off, and so does a party that is gone after the reconnect', (): void => {
  assert.equal(talking().frame(WELCOMED, 10), 'off');
  assert.equal(talking().frame({ ...HERE, playing: false }, 10), 'off');
  const session: VoiceSession = talking();
  session.lost();
  assert.equal(session.frame(WELCOMED, 1000), 'same');
  assert.equal(session.frame(WELCOMED, 1000 + VOICE_SESSION.returnMs), 'off');
});

void test('turning voice off while the connection is away stays off', (): void => {
  const session: VoiceSession = talking();
  session.lost();
  session.choose(null);
  assert.equal(session.frame(HERE, 10), 'same');
  assert.equal(session.live(), null);
});

void test('sound that opens while the connection is away starts the channel when it is back', (): void => {
  const session: VoiceSession = createVoiceSession();
  session.choose('nearby');
  session.lost();
  assert.equal(session.opened(), 'same');
  assert.equal(session.live(), null);
  assert.equal(session.frame({ ...HERE, party: false }, 10), 'live');
  assert.equal(session.live(), 'nearby');
});
