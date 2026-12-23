import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LobbyFlow } from './lobby/lobby-flow.ts';
import type { PlaySession } from './play-session.ts';
import { createPlaySession } from './play-session.ts';

interface FakeLobby extends LobbyFlow {
  active: boolean;
  moving: boolean;
  covering: boolean;
  held: boolean;
}

function fakeLobby(): FakeLobby {
  const lobby: FakeLobby = {
    active: false,
    moving: false,
    covering: false,
    held: false,
    render: (): boolean => false,
    open: (): Promise<void> => Promise.resolve(),
    straight: (): boolean => false,
    toTitle: (): Promise<void> => Promise.resolve(),
    warm: (): Promise<void> => Promise.resolve(),
    steered: (): boolean => lobby.held,
    restage: (): void => undefined,
    ahead: (): void => undefined,
  };
  return lobby;
}

void test('a session starts outside play and knows only what the save told it', (): void => {
  const fresh: PlaySession = createPlaySession(false);
  assert.deepEqual([fresh.playing, fresh.entered, fresh.failed, fresh.heroName, fresh.lobby], [false, false, false, null, null]);
  assert.equal(createPlaySession(true).entered, true);
});

void test('the hero is in the world while playing with the lobby closed', (): void => {
  const session: PlaySession = createPlaySession(true);
  const lobby: FakeLobby = fakeLobby();
  assert.equal(session.inWorld, false);
  session.begin();
  assert.equal(session.inWorld, true);
  session.attach(lobby);
  assert.equal(session.inWorld, true);
  lobby.active = true;
  assert.deepEqual([session.lobbyOpen, session.inWorld], [true, false]);
  lobby.active = false;
  session.leave();
  assert.deepEqual([session.playing, session.inWorld, session.failed], [false, false, false]);
});

void test('a failed zone ends play and is remembered', (): void => {
  const session: PlaySession = createPlaySession(true);
  session.begin();
  session.fail();
  assert.deepEqual([session.playing, session.failed], [false, true]);
});

void test('a lobby counts as steered only once it is attached and held', (): void => {
  const session: PlaySession = createPlaySession(true);
  const lobby: FakeLobby = fakeLobby();
  lobby.held = true;
  assert.equal(session.lobbySteered, false);
  session.attach(lobby);
  assert.equal(session.lobbySteered, true);
});

void test('the storm covers a session only through its lobby', (): void => {
  const session: PlaySession = createPlaySession(true);
  const lobby: FakeLobby = fakeLobby();
  lobby.covering = true;
  assert.equal(session.covering, false);
  session.attach(lobby);
  assert.equal(session.covering, true);
});

void test('switching to a character that never played forgets the name and the visit', (): void => {
  const session: PlaySession = createPlaySession(true);
  session.name('Ash');
  assert.equal(session.heroName, 'Ash');
  session.know(false);
  session.name(null);
  assert.deepEqual([session.entered, session.heroName], [false, null]);
});
