import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anotherAsked, createLobbyGather, LOBBY_GATHER } from './lobby-gather.ts';
import type { LobbyGather } from './lobby-gather.ts';

const FRAME: number = 1 / 60;

function runFor(gather: LobbyGather, seconds: number, waiting: boolean, still: boolean = false): readonly number[] {
  return Array.from({ length: Math.round(seconds / FRAME) }, (): number => gather.step(FRAME, waiting, still));
}

function largestStep(levels: readonly number[]): number {
  return Math.max(...levels.slice(1).map((level: number, index: number): number => Math.abs(level - (levels[index] ?? level))));
}

void test('the light answers on the frame of the click and is most of the way up within half a second', (): void => {
  const gather: LobbyGather = createLobbyGather();
  assert.equal(gather.step(FRAME, false, false), 0);
  const rising: readonly number[] = runFor(gather, 0.5, true);
  assert.ok((rising[0] ?? 0) > 0);
  assert.ok((rising.at(-1) ?? 0) > 0.6 * LOBBY_GATHER.most, `${rising.at(-1)}`);
  assert.ok(largestStep(rising) < 0.08);
});

void test('while the other hero is on the way the light goes on breathing, and it never goes out', (): void => {
  const gather: LobbyGather = createLobbyGather();
  runFor(gather, 1, true);
  const held: readonly number[] = runFor(gather, 2 * LOBBY_GATHER.breathSeconds, true);
  assert.ok(Math.min(...held) > LOBBY_GATHER.most - 1.2 * LOBBY_GATHER.breath);
  assert.ok(Math.max(...held) - Math.min(...held) > 0.3 * LOBBY_GATHER.breath);
});

void test('the light sinks again when the hero has come, and when nobody comes for a long time', (): void => {
  const gather: LobbyGather = createLobbyGather();
  runFor(gather, 1, true);
  const sinking: readonly number[] = runFor(gather, 1.5, false);
  assert.ok(largestStep(sinking) < 0.08);
  assert.ok((sinking.at(-1) ?? 1) < 0.01);
  const left: readonly number[] = runFor(gather, LOBBY_GATHER.patienceSeconds + 2, true);
  assert.ok((left.at(-1) ?? 1) < 0.01);
});

void test('with reduced motion the light holds instead of breathing', (): void => {
  const gather: LobbyGather = createLobbyGather();
  runFor(gather, 2, true, true);
  const held: readonly number[] = runFor(gather, 2, true, true);
  assert.ok(Math.max(...held) - Math.min(...held) < 0.001);
});

void test('a new haircut on the hero who stands there calls nobody; another body or another character does', (): void => {
  assert.equal(anotherAsked({ rig: 'man', live: true }, 'man'), false);
  assert.equal(anotherAsked({ rig: 'woman', live: true }, 'man'), true);
  assert.equal(anotherAsked({ rig: 'man' }, 'man'), true);
  assert.equal(anotherAsked({ rig: 'man' }, null), false);
  assert.equal(anotherAsked(null, 'man'), false);
});
