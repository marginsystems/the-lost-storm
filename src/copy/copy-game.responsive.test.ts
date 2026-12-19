import type { CopyPhase } from './copy-flow.ts';
import type { CopyServerFrame } from '../../sim/copy/protocol.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers } from '../../test/backend-support.ts';
import { worldIn } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import { joinParty } from '../../sim/world/party-join.ts';
import type { Command } from '../../sim/world/command-types.ts';
import type { PlayerState, World } from '../../sim/world/types.ts';
import { COPY_GAME, startCopyGame } from './copy-game.ts';
import type { CopyGame } from './copy-game.ts';

void test('high refresh steering leaves room for release and only the leader initiates travel', (): void => {
  const world: World = worldIn(loadContent(), 'under_hall', 5);
  const sent: Command[] = [];
  let now: number = 0;
  const game: CopyGame = startCopyGame({
    timers: createFakeTimers(createFakeClock()).timers,
    clock: (): number => now,
    reload: (): void => undefined,
    flow: {
      phase: (): CopyPhase => ({ kind: 'in', hero: world.player.id, zone: world.zone.id }),
      drives: (): boolean => true,
      remote: (): boolean => true,
      command: (command: Command): number => sent.push(command),
      leave: (): void => undefined,
      resync: (): void => undefined,
      subscribe: (): (() => void) => (): void => undefined,
      take: (): CopyServerFrame[] => [],
    },
  });
  for (now = 0; now < 1000; now += 1000 / 120) game.step(world, [{ type: 'steer', aim: { x: now, z: 0 } }]);
  assert.ok(sent.length > 10 && sent.length <= 20);
  now += COPY_GAME.steerMs;
  game.step(world, []);
  const finalAim: Command = { type: 'steer', aim: { x: 1, z: 3 } };
  game.step(world, [{ type: 'steer', aim: { x: 1, z: 2 } }, finalAim]);
  now += COPY_GAME.steerMs;
  game.step(world, []);
  assert.deepEqual(sent.at(-1), finalAim);
  game.step(world, [{ type: 'steer', aim: { x: 1, z: 4 } }]);
  game.step(world, [{ type: 'hold', slot: 1, down: false }]);
  now += COPY_GAME.steerMs;
  game.step(world, []);
  assert.deepEqual(sent.at(-1), { type: 'hold', slot: 1, down: false });
  const travel: Command = { type: 'travel', exit: 'stairs' };
  const guest: PlayerState = joinParty(world, null, world.player.pos);
  game.step(world, [travel]);
  assert.equal(sent.at(-1), travel);
  world.party?.members.unshift(guest.id);
  const count: number = sent.length;
  assert.equal(game.step(world, [travel])[0]?.type, 'exit_locked');
  assert.equal(sent.length, count);
});
