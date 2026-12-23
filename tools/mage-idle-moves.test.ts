import assert from 'node:assert/strict';
import { test } from 'node:test';
import { curveAt, MOVES, poseAt, SETTLE, settleStride, STANCES, type Channel, type Move, type Pose } from './mage-idle-moves.ts';

const STEP: number = 0.02;
const NEAR: number = 1e-9;

function channels(pose: Pose): readonly [Channel, number][] {
  const names: Channel[] = [];
  for (const name in pose) if (isChannel(name, pose)) names.push(name);
  return names.map((name: Channel): [Channel, number] => [name, pose[name]]);
}

function isChannel(name: string, pose: Pose): name is Channel {
  return name in pose;
}

void test('every idle begins and ends in the resting pose of what she carries, so nothing jumps between them', (): void => {
  for (const move of MOVES) {
    for (const at of [0, move.seconds]) {
      for (const [channel, value] of channels(poseAt(move, at))) assert.ok(Math.abs(value - STANCES[move.carry][channel]) < NEAR, `${move.name} ${channel} at ${at}`);
    }
  }
});

void test('her feet stay planted through every idle', (): void => {
  for (const move of MOVES) {
    for (let at: number = 0; at <= move.seconds; at += STEP) {
      const pose: Pose = poseAt(move, at);
      for (const channel of ['footLX', 'footLY', 'footLZ', 'footLTurn', 'footRX', 'footRY', 'footRZ', 'footRTurn'] as const) assert.ok(Math.abs(pose[channel] - STANCES[move.carry][channel]) < NEAR, `${move.name} ${channel}`);
    }
  }
});

void test('a curve passes through its points and never swings past them', (): void => {
  const points = [{ at: 0, value: 0 }, { at: 1, value: 1 }, { at: 2, value: 1 }, { at: 3, value: 0.2 }];
  for (const point of points) assert.ok(Math.abs(curveAt(points, point.at) - point.value) < NEAR);
  for (let at: number = -1; at < 4; at += STEP) assert.ok(curveAt(points, at) >= -NEAR && curveAt(points, at) <= 1 + NEAR);
});

void test('she moves her feet one after the other, and both are down at the end', (): void => {
  for (let at: number = 0; at <= SETTLE.seconds; at += STEP) {
    const { L, R } = settleStride(at).feet;
    assert.ok(Math.min(L.lift, R.lift) < 0.002, `both feet are up at ${at}`);
  }
  const end = settleStride(SETTLE.seconds);
  assert.deepEqual([end.body, end.feet.L.share, end.feet.R.share], [1, 1, 1]);
  assert.ok(end.feet.L.lift < NEAR && end.feet.R.lift < NEAR);
});

void test('each way of carrying has one resting loop, and every name is used once', (): void => {
  const loops: readonly string[] = MOVES.filter((move: Move): boolean => move.loops).map((move: Move): string => move.carry);
  assert.deepEqual(loops.toSorted(), ['bare', 'crossbow', 'weapon']);
  assert.equal(new Set<string>(MOVES.map((move: Move): string => move.name)).size, MOVES.length);
});
