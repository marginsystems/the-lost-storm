import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers } from '../../test/backend-support.ts';
import { shapeArena } from '../../test/shape-support.ts';
import { frameFor, freshSent, readCopyFrame } from '../../sim/copy/frame.ts';
import type { CopyServerFrame } from '../../sim/copy/protocol.ts';
import type { Command } from '../../sim/world/command-types.ts';
import type { World } from '../../sim/world/types.ts';
import type { CopyPhase } from './copy-flow.ts';
import { startCopyGame } from './copy-game.ts';
import type { CopyGame } from './copy-game.ts';

const DOWN: Command = { type: 'hold', slot: 1, down: true };
const UP: Command = { type: 'hold', slot: 1, down: false };
const STOP: Command = { type: 'stop' };

interface Rig {
  readonly sent: Command[];
  readonly line: { open: boolean };
  step(commands: readonly Command[], frames?: readonly CopyServerFrame[]): void;
  readonly entered: CopyServerFrame;
  answered(ack: number): CopyServerFrame;
}

function rig(): Rig {
  const world: World = shapeArena([]);
  const server: World = shapeArena([]);
  const hero: number = server.player.id;
  const sent: Command[] = [];
  const line = { open: true };
  let held: CopyServerFrame[] = [];
  let now: number = 0;
  const game: CopyGame = startCopyGame({
    timers: createFakeTimers(createFakeClock()).timers,
    clock: (): number => now,
    reload: (): void => undefined,
    flow: {
      phase: (): CopyPhase => ({ kind: 'in', hero, zone: server.zone.id }),
      drives: (): boolean => true,
      remote: (): boolean => true,
      command: (command: Command): number | null => (line.open ? sent.push(command) : null),
      leave: (): void => undefined,
      resync: (): void => assert.fail('the copy frame was refused'),
      subscribe: (): (() => void) => (): void => undefined,
      take: (): CopyServerFrame[] => held.splice(0, held.length),
    },
  });
  return {
    sent,
    line,
    entered: { type: 'copy_enter', zone: server.zone.id, hero },
    answered: (ack: number): CopyServerFrame => ({ type: 'copy_frame', frame: readCopyFrame(JSON.parse(JSON.stringify(frameFor(server, hero, freshSent())))), events: [], ack }),
    step(commands: readonly Command[], frames: readonly CopyServerFrame[] = []): void {
      now += 10;
      held = [...frames];
      game.step(world, [...commands]);
    },
  };
}

void test('letting go of a skill and of the walk keys while the route is down reaches the server when it is back, once', (): void => {
  const r: Rig = rig();
  r.step([DOWN], [r.entered, r.answered(0)]);
  r.line.open = false;
  r.step([UP, STOP]);
  r.step([]);
  assert.deepEqual(r.sent, [DOWN]);
  r.line.open = true;
  r.step([], [r.entered]);
  assert.deepEqual(r.sent, [DOWN, UP, STOP]);
  r.step([], [r.answered(3)]);
  r.step([], [r.entered]);
  assert.deepEqual(r.sent, [DOWN, UP, STOP]);
});

void test('a release sent into a connection that died is sent again, and a skill held down again is not let go', (): void => {
  const r: Rig = rig();
  r.step([DOWN], [r.entered, r.answered(0)]);
  r.step([UP]);
  r.step([], [r.answered(1)]);
  r.step([], [r.entered]);
  assert.deepEqual(r.sent, [DOWN, UP, UP]);
  r.step([DOWN]);
  r.step([], [r.entered]);
  assert.deepEqual(r.sent, [DOWN, UP, UP, DOWN]);
});
