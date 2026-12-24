import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RING, ringContent, ringWorld } from '../../test/rival-support.ts';
import { must, worldIn, zoneOf } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, ZoneExit } from '../content/types.ts';
import { frameFor, freshSent } from '../copy/frame.ts';
import { rivalOf, startRivalDuel } from '../rl/rival.ts';
import type { RivalDuel } from '../rl/rival.ts';
import { joinParty } from './party-join.ts';
import { stepWorld } from './step.ts';
import type { PlayerState, World } from './types.ts';
import { travelThrough } from './zones.ts';

const CONTENT: Content = ringContent(loadContent());
const SEED: number = 11;
const LEVEL: number = 8;
const TICK: number = 1 / 30;

function idsOf(world: World): readonly number[] {
  return world.heroes.map((hero: PlayerState): number => hero.id);
}

void test('a party that walks out of the proving ground leaves together, and each hero still gets a frame', (): void => {
  const world: World = worldIn(CONTENT, 'proving_ground', SEED);
  const mate: PlayerState = joinParty(world, null, world.player.pos);
  const home: ZoneExit = must(world.zone.exits.find((exit: ZoneExit): boolean => exit.to === RING.home.zone), 'way home');
  travelThrough(world, home);
  assert.equal(world.zone.id, zoneOf(CONTENT, RING.home.zone).id);
  assert.deepEqual(idsOf(world), [world.player.id, mate.id]);
  for (const id of idsOf(world)) assert.equal(frameFor(world, id, freshSent()).hero, id);
});

void test('the rival stays behind when a duel ends, for one hero and for a party', (): void => {
  for (const joined of [false, true]) {
    const world: World = ringWorld(CONTENT, SEED, LEVEL);
    const mates: readonly number[] = joined ? [joinParty(world, null, world.player.pos).id] : [];
    const duel: RivalDuel = must(startRivalDuel(world, SEED), 'duel');
    assert.ok(rivalOf(duel, world) !== null);
    stepWorld(world, [{ type: 'leave_duel' }], TICK);
    assert.equal(world.zone.id, RING.home.zone);
    assert.equal(rivalOf(duel, world), null);
    assert.deepEqual(idsOf(world), [world.player.id, ...mates]);
  }
});
