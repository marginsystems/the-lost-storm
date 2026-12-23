import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LobbyFlow } from './lobby/lobby-flow.ts';
import type { PlaySession } from './play-session.ts';
import { createPlaySession } from './play-session.ts';

void test('the player is arriving while the lobby moves in either direction, whether or not it is shown', (): void => {
  const session: PlaySession = createPlaySession(true);
  const state: { moving: boolean } = { moving: true };
  assert.equal(session.arriving, false);
  const lobby: LobbyFlow = {
    active: false,
    get moving(): boolean {
      return state.moving;
    },
    covering: false,
    render: (): boolean => false,
    open: (): Promise<void> => Promise.resolve(),
    straight: (): boolean => false,
    toTitle: (): Promise<void> => Promise.resolve(),
    warm: (): Promise<void> => Promise.resolve(),
    steered: (): boolean => false,
    restage: (): void => undefined,
    ahead: (): void => undefined,
  };
  session.attach(lobby);
  assert.equal(session.arriving, true);
  session.begin();
  assert.equal(session.arriving, true);
  state.moving = false;
  assert.equal(session.arriving, false);
});
