import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ArrivalFraming, LobbyArrival } from './lobby-arrival.ts';
import { carriedFraming, createLobbyArrival } from './lobby-arrival.ts';

const FRAME: number = 1 / 60;
const WIDE: ArrivalFraming = { across: 0.66, down: -0.01, zoom: 1.2 };

function carried(arrival: LobbyArrival, seconds: number, still: boolean = false): readonly number[] {
  return Array.from({ length: Math.round(seconds / FRAME) }, (): number => {
    arrival.step(FRAME, still);
    return arrival.carried;
  });
}

void test('setting out brings the hero to the middle, where the storm parts on them in the world', (): void => {
  assert.deepEqual(carriedFraming(WIDE, 0), WIDE);
  const out: ArrivalFraming = carriedFraming(WIDE, 1);
  assert.ok(Math.abs(out.across - 0.5) < 1e-9);
  assert.ok(out.zoom > WIDE.zoom);
});

void test('the camera answers the press on the next frame and never jumps', (): void => {
  const arrival: LobbyArrival = createLobbyArrival();
  assert.equal(carried(arrival, 0.2).at(-1), 0);
  arrival.carry();
  const shares: readonly number[] = carried(arrival, 0.6);
  assert.ok((shares[0] ?? 0) > 0);
  shares.reduce((before: number, share: number): number => {
    assert.ok(share >= before && share - before < 0.05, `${before} ${share}`);
    return share;
  }, 0);
  assert.ok((shares.at(-1) ?? 0) > 0.6);
});

void test('the next visit to the lobby starts on its own framing again', (): void => {
  const arrival: LobbyArrival = createLobbyArrival();
  arrival.carry();
  carried(arrival, 1);
  arrival.settle();
  assert.equal(carried(arrival, 0.5).at(-1), 0);
});

void test('reduced motion keeps the framing still', (): void => {
  const arrival: LobbyArrival = createLobbyArrival();
  arrival.carry();
  assert.equal(carried(arrival, 0.5, true).at(-1), 0);
});
