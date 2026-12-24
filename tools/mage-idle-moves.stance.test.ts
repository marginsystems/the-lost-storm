import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MOVES, poseAt, READY, SETTLES, STANCES, STANDS, type Carry, type Move, type Pose } from './mage-idle-moves.ts';

const CARRIES: readonly Carry[] = ['weapon', 'bare', 'crossbow'];
const ANKLE_IN_HEELS: number = 0.0535;
const AHEAD: number = 0.05;
const EVERY: number = 0.1;

function loopOf(carry: Carry): readonly Move[] {
  return MOVES.filter((move: Move): boolean => move.loops && move.carry === carry);
}

void test('at rest both her feet stand flat on the floor, close together and pointing ahead', (): void => {
  for (const carry of CARRIES) {
    const { footLX, footLY, footLZ, footLTurn, footRX, footRY, footRZ, footRTurn }: Pose = STANCES[carry];
    assert.deepEqual([footLY, footRY], [ANKLE_IN_HEELS, ANKLE_IN_HEELS], carry);
    assert.ok(Math.max(Math.abs(footLTurn), Math.abs(footRTurn)) < AHEAD, `a foot is turned out with the ${carry}`);
    assert.ok(footLX > 0.04 && footRX < -0.04 && footLX - footRX < 0.12, `${carry}: ${footLX - footRX} apart`);
    assert.ok(Math.abs(footLZ - footRZ) < 0.04, `one foot is put forward with the ${carry}`);
  }
});

void test('her weight stays between her feet through every resting loop, never out over one of them', (): void => {
  for (const carry of CARRIES) {
    for (const move of loopOf(carry)) {
      for (let at: number = 0; at <= move.seconds; at += EVERY) {
        const { hipX, hipY, footLX, footRX }: Pose = poseAt(move, at);
        assert.ok(hipX < footLX * 0.6 && hipX > footRX * 0.6, `${move.name} leans ${hipX} to one side at ${at}`);
        assert.ok(hipY > 0, `${move.name} sinks at ${at}`);
      }
    }
  }
});

void test('every standing clip is planted at one height, on two feet that are both down', (): void => {
  assert.equal(new Set<number>(STANDS.map(({ hips }): number => hips)).size, 1);
  assert.deepEqual(new Set<string>(STANDS.map(({ name }): string => name)), new Set<string>(SETTLES.map(({ from }): string => from)));
  assert.deepEqual([READY.L.at.y, READY.R.at.y], [ANKLE_IN_HEELS, ANKLE_IN_HEELS]);
  assert.ok(READY.L.at.x > 0 && READY.R.at.x < 0 && READY.L.at.x - READY.R.at.x < 0.16);
});
