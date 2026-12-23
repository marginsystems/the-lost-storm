import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers } from '../../test/backend-support.ts';
import type { FakeTimers } from '../../test/backend-support.ts';
import { createGateSound, GATE_NOTES } from './gate-sound.ts';
import type { GateSound, GateSoundAction } from './gate-sound.ts';
import { barSlide, GATE_MOTION, gatePose, GATE_AT_REST } from './motion.ts';

interface Rig {
  readonly sound: GateSound;
  readonly played: GateSoundAction[];
  readonly timers: FakeTimers;
}

function rig(): Rig {
  const played: GateSoundAction[] = [];
  const timers: FakeTimers = createFakeTimers(createFakeClock());
  return { sound: createGateSound({ timers: timers.timers, play: (action: GateSoundAction): void => void played.push(action) }), played, timers };
}

void test('a press turns the seal, lands both bars and then strains, in that order', async (): Promise<void> => {
  const made: Rig = rig();
  made.sound.follow({ kind: 'press', ending: 'lobby', colour: [0, 0, 0] });
  await made.timers.advance(1000);
  assert.deepEqual(made.played, ['gate_turn', 'gate_bar', 'gate_bar', 'gate_strain']);
  made.sound.follow({ kind: 'part' });
  await made.timers.advance(10);
  assert.equal(made.played.at(-1), 'gate_part');
});

void test('a bar is heard as it reaches its end and the doors are heard as they meet', (): void => {
  const { bars } = GATE_MOTION;
  for (const [note, from] of [[GATE_NOTES.press[1], bars.low], [GATE_NOTES.press[2], bars.high]] as const) {
    assert.ok(barSlide((note?.at ?? 0) - from) > 0.98);
    assert.ok(barSlide((note?.at ?? 0) - from - 0.08) < 0.9);
  }
  const shut: number = GATE_NOTES.back[0]?.at ?? 0;
  const open: number = gatePose({ ...GATE_AT_REST, returned: 0 }, shut, 0).angle / GATE_MOTION.swing.angle;
  assert.ok(open < 0.1 && open > 0.01);
});

void test('a gate put back at rest drops the sounds it had not made yet', async (): Promise<void> => {
  const made: Rig = rig();
  made.sound.follow({ kind: 'press', ending: 'mist', colour: [0, 0, 0] });
  await made.timers.advance(100);
  made.sound.follow({ kind: 'rest' });
  await made.timers.advance(3000);
  assert.deepEqual(made.played, ['gate_turn']);
  assert.equal(made.timers.pending(), 0);
});

void test('leaning on the gate and filling its seal make no sound', async (): Promise<void> => {
  const made: Rig = rig();
  made.sound.follow({ kind: 'attend', held: true });
  made.sound.follow({ kind: 'load', share: 0.5 });
  await made.timers.advance(3000);
  assert.deepEqual(made.played, []);
});
