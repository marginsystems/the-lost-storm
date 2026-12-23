import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import { must, worldIn } from '../../test/support.ts';
import { HOLD } from './hit-hold.ts';
import { strikeHolds } from './strike-holds.ts';

const content: Content = loadContent();
const world: World = worldIn(content, 'hall_of_time', 1);

function blowOnHero(killed: boolean, targetId: number = world.player.id): WorldEvent {
  return { type: 'damage', targetId, sourceId: world.player.id + 2, targetTeam: 'player', amount: 6, dealt: 6, crit: false, killed, pos: { x: 0, z: 0 }, direction: { x: 1, z: 0 }, skill: must(content.skills.get('cleave'), 'cleave'), burn: false, shoveGraced: false };
}

void test('the blow that fells the hero holds the body for a moment, then lets it fall at full speed', (): void => {
  const strikes = strikeHolds();
  strikes.handle([blowOnHero(true)], world);
  assert.equal(strikes.rate(world.player.id), HOLD.floor);
  strikes.step(HOLD.fall + HOLD.release);
  assert.equal(strikes.rate(world.player.id), 1);
});

function heavyBlowByHero(): WorldEvent {
  return { type: 'damage', targetId: world.player.id + 2, sourceId: world.player.id, targetTeam: 'monster', amount: 6, dealt: 6, crit: false, killed: false, pos: { x: 0, z: 0 }, direction: { x: 1, z: 0 }, skill: must(content.skills.get('thunderhead'), 'thunderhead'), burn: false, shoveGraced: false };
}

void test('the fall is held in full even when the hero has just landed a heavy blow of his own', (): void => {
  for (const since of [HOLD.max + HOLD.release / 2, HOLD.again - HOLD.release / 2]) {
    const strikes = strikeHolds();
    strikes.handle([heavyBlowByHero()], world);
    assert.equal(strikes.rate(world.player.id), HOLD.floor);
    strikes.step(since);
    assert.ok(strikes.rate(world.player.id) > HOLD.floor);
    strikes.handle([blowOnHero(true)], world);
    strikes.step(HOLD.fall * 0.9);
    assert.equal(strikes.rate(world.player.id), HOLD.floor, `killed ${since} s after his own blow`);
  }
});

void test('a blow the hero survives never slows the hero down', (): void => {
  const strikes = strikeHolds();
  strikes.handle([blowOnHero(false)], world);
  assert.equal(strikes.rate(world.player.id), 1);
});

void test('a friend who falls beside the hero does not hold the hero', (): void => {
  const strikes = strikeHolds();
  strikes.handle([blowOnHero(true, world.player.id + 1)], world);
  assert.equal(strikes.rate(world.player.id), 1);
});
