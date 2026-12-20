import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arrivingFraming, createLobbyArrival, LOBBY_ARRIVAL, type LobbyArrival } from './lobby-arrival.ts';

const FRAME: number = 1 / 60;
const WIDE = { across: 0.66, down: -0.01, zoom: 1.2 } as const;

function walk(arrival: LobbyArrival, seconds: number): number[] {
  return Array.from({ length: Math.round(seconds / FRAME) }, (): number => arrival.step(FRAME, false));
}

void test('the hero starts in the middle of the gate and ends exactly on the lobby framing', (): void => {
  const start = arrivingFraming(WIDE, 0);
  assert.equal(start.across, LOBBY_ARRIVAL.across);
  assert.ok(start.zoom < WIDE.zoom);
  const end = arrivingFraming(WIDE, 1);
  assert.ok(Math.abs(end.across - WIDE.across) < 1e-9 && Math.abs(end.zoom - WIDE.zoom) < 1e-9 && end.down === WIDE.down);
});

void test('the camera waits for the gate, then comes in without a jump or a step back', (): void => {
  const arrival: LobbyArrival = createLobbyArrival();
  assert.equal(arrival.step(FRAME, false), 1);
  arrival.wait();
  assert.ok(walk(arrival, 1).every((share: number): boolean => share === 0));
  arrival.approach();
  const shares: number[] = walk(arrival, 3);
  shares.reduce((before: number, share: number): number => {
    assert.ok(share >= before && share - before < 0.04);
    return share;
  }, 0);
  assert.ok((shares.at(-1) ?? 0) > 0.98);
});

void test('leaving pulls the camera back, and reduced motion holds the lobby framing', (): void => {
  const arrival: LobbyArrival = createLobbyArrival();
  arrival.withdraw();
  assert.ok((walk(arrival, 1).at(-1) ?? 1) < 0.5);
  assert.equal(arrival.step(FRAME, true), 1);
});
