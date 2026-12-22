import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LOBBY_FRAMING, LOBBY_STAGE, lobbyFraming, mistShare } from './lobby-stage.ts';
import type { Framing } from './lobby-stage.ts';

void test('a wide screen stands the hero larger and right of centre, clear of the dock under the middle', (): void => {
  assert.deepEqual(lobbyFraming(1440, 900), LOBBY_FRAMING.wide);
  assert.deepEqual(lobbyFraming(844, 390), LOBBY_FRAMING.wide);
});

void test('a tall phone raises the hero into the top half and steps back so the panels fit under him', (): void => {
  const tall: Framing = lobbyFraming(390, 844);
  assert.deepEqual(tall, LOBBY_FRAMING.tall);
  assert.deepEqual(lobbyFraming(0, 0), LOBBY_FRAMING.wide);
});

void test('a mist layer is thick near the ground, gone at its top and sides, and broken into wisps', (): void => {
  assert.equal(mistShare(0.5, 1, 1), 0);
  assert.equal(mistShare(0, 0.3, 1), 0);
  assert.equal(mistShare(1, 0.3, 1), 0);
  assert.equal(mistShare(0.5, 0.3, 0.2), 0);
  assert.ok(mistShare(0.5, 0.2, 1) > mistShare(0.5, 0.7, 1));
  assert.ok(mistShare(0.5, 0.2, 1) > mistShare(0.5, 0.2, 0.5));
  assert.ok(LOBBY_STAGE.mistDepths.some((depth: number): boolean => depth > 0) && LOBBY_STAGE.mistDepths.some((depth: number): boolean => depth < -6));
});
