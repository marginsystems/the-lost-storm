import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGatePlayer, type GatePlayer } from './player.ts';
import type { GateMoment } from './renderer.ts';

function expectLighting(shares: readonly number[]): void {
  const frames: GateMoment[] = [];
  const player: GatePlayer = createGatePlayer({
    draw: (moment: GateMoment): void => void frames.push(moment),
    say: (): void => undefined,
    chance: (): number => 0.5,
  });
  for (const share of shares) player.order({ kind: 'load', share });
  player.frame(0);
  for (let at: number = 0; at < 180; at += 1) player.frame(1 / 60);
  assert.equal(frames[0]?.fill, 0);
  assert.ok(frames.some((moment: GateMoment): boolean => moment.fill > 0 && moment.fill < 1));
  assert.equal(frames.at(-1)?.fill, 1);
  assert.ok(frames.some((moment: GateMoment): boolean => moment.flash > 0.9));
  assert.ok((frames.at(-1)?.flash ?? 1) < 0.1);
}

void test('a load completed before the first frame still fills and lights the seal once', (): void => {
  expectLighting([0, 0.3, 0.8, 1]);
});

void test('a fully cached first load still lights the seal, even with a repeated notification', (): void => {
  expectLighting([1]);
  expectLighting([1, 1]);
});
