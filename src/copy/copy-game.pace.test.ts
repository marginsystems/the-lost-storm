import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers } from '../../test/backend-support.ts';
import { shapeArena } from '../../test/shape-support.ts';
import type { CopySent } from '../../sim/copy/frame.ts';
import { frameFor, freshSent, readCopyFrame } from '../../sim/copy/frame.ts';
import type { CopyServerFrame } from '../../sim/copy/protocol.ts';
import type { Vec2 } from '../../sim/math.ts';
import { distance } from '../../sim/math.ts';
import type { Command } from '../../sim/world/command-types.ts';
import { HERO_WALK } from '../../sim/world/hero-walk.ts';
import { stepWorld } from '../../sim/world/step.ts';
import type { World } from '../../sim/world/types.ts';
import type { MoveKeys } from '../move-keys.ts';
import { createKeyWalk } from '../move-keys.ts';
import type { CopyPhase } from './copy-flow.ts';
import { COPY_GAME, startCopyGame } from './copy-game.ts';
import type { CopyGame } from './copy-game.ts';

const SERVER = { commands: 40, windowMs: 1000, stepMs: 1000 / 30, wayMs: 60 } as const;
const NONE: MoveKeys = { up: false, down: false, left: false, right: false };
const RIGHT: MoveKeys = { ...NONE, right: true };
const DOWN: MoveKeys = { ...NONE, down: true };
const RATES: readonly number[] = [60, 144];

interface Sent {
  readonly at: number;
  readonly seq: number;
  readonly command: Command;
}

interface Rig {
  readonly world: World;
  readonly server: World;
  readonly sent: Sent[];
  frame(at: number, commands: readonly Command[]): void;
}

function rig(): Rig {
  const world: World = shapeArena([]);
  const server: World = shapeArena([]);
  const sent: Sent[] = [];
  const toClient: { readonly due: number; readonly frame: CopyServerFrame }[] = [{ due: 0, frame: { type: 'copy_enter', zone: server.zone.id, hero: server.player.id } }];
  const known: CopySent = freshSent();
  let now: number = 0;
  let ticks: number = 0;
  let taken: number = 0;
  const game: CopyGame = startCopyGame({
    timers: createFakeTimers(createFakeClock()).timers,
    clock: (): number => now,
    reload: (): void => undefined,
    flow: {
      phase: (): CopyPhase => ({ kind: 'in', hero: server.player.id, zone: server.zone.id }),
      drives: (): boolean => true,
      remote: (): boolean => true,
      command: (command: Command): number => {
        const seq: number = sent.length + 1;
        sent.push({ at: now, seq, command });
        return seq;
      },
      leave: (): void => undefined,
      resync: (): void => assert.fail('the copy frame was refused'),
      subscribe: (): (() => void) => (): void => undefined,
      take: (): CopyServerFrame[] => {
        const ready: number = toClient.filter((entry: { readonly due: number }): boolean => entry.due <= now).length;
        return toClient.splice(0, ready).map((entry: { readonly frame: CopyServerFrame }): CopyServerFrame => entry.frame);
      },
    },
  });
  return {
    world,
    server,
    sent,
    frame(at: number, commands: readonly Command[]): void {
      now = at;
      while (ticks * SERVER.stepMs <= at) {
        const time: number = ticks * SERVER.stepMs;
        const arrived: Sent[] = sent.slice(taken).filter((entry: Sent): boolean => entry.at + SERVER.wayMs <= time);
        taken += arrived.length;
        stepWorld(server, arrived.map((entry: Sent): Command => entry.command), SERVER.stepMs / 1000);
        toClient.push({ due: time + SERVER.wayMs, frame: { type: 'copy_frame', frame: readCopyFrame(JSON.parse(JSON.stringify(frameFor(server, server.player.id, known)))), events: [], ack: taken } });
        ticks += 1;
      }
      game.step(world, [...commands]);
    },
  };
}

function busiest(sent: readonly Sent[]): number {
  return Math.max(...sent.map((first: Sent): number => sent.filter((entry: Sent): boolean => entry.at >= first.at && entry.at < first.at + SERVER.windowMs).length));
}

function kinds(sent: readonly Sent[]): string[] {
  return sent.map((entry: Sent): string => entry.command.type);
}

function walking(r: Rig, rate: number, seconds: number, extra: (frame: number) => readonly Command[]): number {
  const keys = createKeyWalk(0);
  let at: number = 0;
  for (let frame: number = 0; frame < rate * seconds; frame += 1) {
    at = (frame * 1000) / rate;
    r.frame(at, [...keys.step(frame % rate < rate / 2 ? RIGHT : DOWN, r.world.player.pos), ...extra(frame)]);
  }
  return at;
}

for (const rate of RATES) {
  void test(`walking at ${rate} frames a second stays well under what the server takes`, (): void => {
    const r: Rig = rig();
    walking(r, rate, 3, (): readonly Command[] => []);
    assert.ok(busiest(r.sent) <= SERVER.commands / 2 + 1, `${busiest(r.sent)} commands in a second`);
    assert.ok(r.sent.length >= 3 * 12, 'the server still hears the way the hero walks');
  });

  void test(`a held click followed at ${rate} frames a second is paced the same, and its newest target arrives`, (): void => {
    const r: Rig = rig();
    const from: Vec2 = r.world.player.pos;
    let newest: Command | null = null;
    let at: number = 0;
    for (let frame: number = 0; frame < rate * 2; frame += 1) {
      at = (frame * 1000) / rate;
      newest = { type: 'move', held: frame > 0, dest: { x: from.x + 2 * Math.cos(frame / rate), z: from.z + 2 * Math.sin(frame / rate) } };
      r.frame(at, [newest]);
    }
    r.frame(at + COPY_GAME.steerMs, []);
    assert.ok(busiest(r.sent) <= SERVER.commands / 2 + 1, `${busiest(r.sent)} commands in a second`);
    assert.deepEqual(r.sent.at(-1)?.command, newest);
  });

  void test(`steering a held skill while walking at ${rate} frames a second leaves room for presses`, (): void => {
    const r: Rig = rig();
    walking(r, rate, 3, (frame: number): readonly Command[] => [{ type: 'steer', aim: { x: frame, z: 0 } }]);
    assert.ok(busiest(r.sent) <= 28, `${busiest(r.sent)} commands in a second`);
  });

  void test(`eight skill presses and two flasks a second while walking at ${rate} frames a second are all sent on their own frame and none is over the limit`, (): void => {
    const r: Rig = rig();
    const every: number = Math.floor(rate / 8);
    let presses: number = 0;
    walking(r, rate, 3, (frame: number): readonly Command[] => {
      const slot: number = frame % 4;
      const flask: Command[] = frame % (rate / 2) === 0 ? [{ type: 'flask', slot: 0 }] : [];
      if (frame % every === 3) return [{ type: 'hold', slot, down: false }, ...flask];
      if (frame % every !== 0) return flask;
      presses += 1;
      return [{ type: 'hold', slot, down: true }, { type: 'skill', slot, aim: { x: frame, z: 0 }, targetId: null }, ...flask];
    });
    const skills: Sent[] = r.sent.filter((entry: Sent): boolean => entry.command.type === 'skill');
    assert.equal(skills.length, presses);
    for (const entry of skills) assert.equal(entry.command.type === 'skill' ? Math.round((entry.at * rate) / 1000) : -1, entry.command.type === 'skill' ? entry.command.aim.x : 0);
    assert.ok(busiest(r.sent) <= SERVER.commands, `${busiest(r.sent)} commands in a second`);
  });
}

void test('a turn shows on the frame the key changes, and the server ends where the player sees the hero', (): void => {
  const r: Rig = rig();
  const keys = createKeyWalk(0);
  const frameMs: number = 1000 / 144;
  const shown: Vec2[] = [];
  const facing: number[] = [];
  const turn: number = 73;
  const release: number = 130;
  let sentAtTurn: number = 0;
  for (let frame: number = 0; frame < 400; frame += 1) {
    const pressed: MoveKeys = frame < 20 || frame >= release ? NONE : frame < turn ? RIGHT : DOWN;
    const before: number = r.sent.length;
    r.frame(frame * frameMs, keys.step(pressed, r.world.player.pos));
    if (frame === turn) sentAtTurn = r.sent.length - before;
    shown.push({ ...r.world.player.pos });
    facing.push(r.world.player.facing);
  }
  const at = (frame: number): Vec2 => shown[frame] ?? assert.fail('no such frame');
  const faced = (frame: number): number => facing[frame] ?? assert.fail('no such frame');
  assert.equal(sentAtTurn, 0, 'this turn falls between two sends');
  assert.ok(Math.abs(faced(turn) - faced(turn - 1)) < 0.01);
  const firstTurn: number = (HERO_WALK.bankRate * frameMs) / 1000;
  assert.ok(Math.abs(faced(turn) - faced(turn + 1) - firstTurn) < 1e-6, 'the hero banks immediately at the configured rate before the next send');
  const stride: number = (r.server.player.stats.moveSpeed * frameMs) / 1000;
  for (let frame: number = 1; frame < shown.length; frame += 1) assert.ok(distance(at(frame), at(frame - 1)) < stride * 3, `the hero jumps on frame ${frame}`);
  assert.equal(r.sent.at(-1)?.command.type, 'stop');
  assert.ok(distance(r.world.player.pos, r.server.player.pos) < 0.05);
});

void test('the last way a held click pointed reaches the server after the button is up', (): void => {
  const r: Rig = rig();
  const from: Vec2 = r.world.player.pos;
  const first: Command = { type: 'move', held: false, dest: { x: from.x + 3, z: from.z } };
  const last: Command = { type: 'move', held: true, dest: { x: from.x, z: from.z + 3 } };
  r.frame(0, [first]);
  r.frame(10, [{ type: 'move', held: true, dest: { x: from.x + 2, z: from.z + 1 } }]);
  r.frame(20, [last]);
  assert.deepEqual(r.sent.map((entry: Sent): Command => entry.command), [first]);
  r.frame(COPY_GAME.steerMs, []);
  assert.deepEqual(r.sent.map((entry: Sent): Command => entry.command), [first, last]);
  r.frame(COPY_GAME.steerMs * 3, []);
  assert.equal(r.sent.length, 2);
});

void test('a stop, a fresh click and a pickup go out at once and an older held walk never lands after them', (): void => {
  const r: Rig = rig();
  const from: Vec2 = r.world.player.pos;
  const held = (x: number): Command => ({ type: 'move', held: true, dest: { x: from.x + x, z: from.z } });
  r.frame(0, [held(1)]);
  r.frame(10, [held(2)]);
  r.frame(20, [{ type: 'stop' }]);
  r.frame(200, []);
  assert.deepEqual(kinds(r.sent), ['move', 'stop']);
  r.frame(210, [held(1)]);
  r.frame(220, [held(2)]);
  r.frame(230, [{ type: 'pickup', groundId: 7 }]);
  r.frame(400, []);
  assert.deepEqual(kinds(r.sent).slice(2), ['move', 'move', 'pickup']);
  assert.deepEqual(r.sent[3]?.command, held(2));
  const fresh: Command = { type: 'move', held: false, dest: { x: from.x - 3, z: from.z } };
  r.frame(410, [held(1)]);
  r.frame(420, [held(2)]);
  r.frame(430, [fresh]);
  r.frame(600, []);
  assert.deepEqual(r.sent.at(-1)?.command, fresh);
});

void test('a skill pressed right after a turn finds the hero already heading the new way', (): void => {
  const r: Rig = rig();
  const from: Vec2 = r.world.player.pos;
  const turned: Command = { type: 'walk', held: true, dest: { x: from.x, z: from.z + 3 } };
  r.frame(0, [{ type: 'walk', held: false, dest: { x: from.x + 3, z: from.z } }]);
  r.frame(10, [{ type: 'hold', slot: 1, down: true }, turned, { type: 'skill', slot: 1, aim: from, targetId: null }]);
  assert.deepEqual(kinds(r.sent), ['walk', 'hold', 'walk', 'skill']);
  assert.deepEqual(r.sent[2]?.command, turned);
});
