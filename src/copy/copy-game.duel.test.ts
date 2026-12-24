import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers } from '../../test/backend-support.ts';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneExit } from '../../sim/content/types.ts';
import type { CopyServerFrame } from '../../sim/copy/protocol.ts';
import type { Command } from '../../sim/world/command-types.ts';
import { joinParty } from '../../sim/world/party-join.ts';
import type { World } from '../../sim/world/types.ts';
import type { CopyPhase } from './copy-flow.ts';
import { startCopyGame } from './copy-game.ts';
import type { CopyGame } from './copy-game.ts';

const CONTENT: Content = loadContent();
const SEED: number = 5;

function gameSending(world: World, sent: Command[]): CopyGame {
  return startCopyGame({
    timers: createFakeTimers(createFakeClock()).timers,
    clock: (): number => 0,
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
}

function leadsToDuel(exit: ZoneExit): boolean {
  return (CONTENT.zones.get(exit.to)?.duel ?? null) !== null;
}

void test('a shared world keeps its leader out of a duel and says why, alone or with a party', (): void => {
  for (const joined of [false, true]) {
    const world: World = worldIn(CONTENT, 'hideout', SEED);
    if (joined) joinParty(world, null, world.player.pos);
    const sent: Command[] = [];
    const game: CopyGame = gameSending(world, sent);
    const duel: ZoneExit = must(world.zone.exits.find(leadsToDuel), 'way to a duel');
    assert.deepEqual(game.step(world, [{ type: 'travel', exit: duel.id }]), [{ type: 'exit_locked', exit: duel.id, hint: 'This duel is for one hero. Leave your party copy to fight it.' }]);
    assert.deepEqual(sent, []);
    const open: Command = { type: 'travel', exit: must(world.zone.exits.find((exit: ZoneExit): boolean => !leadsToDuel(exit)), 'another way').id };
    assert.deepEqual(game.step(world, [open]), []);
    assert.deepEqual(sent, [open]);
  }
});
