import { stunMonster } from './stun.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cast, dummy, offset, run, shapeArena, shapeSkill, SHAPE_DT } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { distance } from '../math.ts';
import { lineWalkable } from '../nav/grid.ts';
import { shadeBrain } from '../rl/shade-mind.ts';
import { offenceOf } from './combat.ts';
import type { MinionState } from './minion-types.ts';
import { resolveBlink } from './shapes.ts';
import type { World, WorldEvent } from './types.ts';

function squad(): World {
  const world: World = shapeArena(['echo_company']);
  world.minionBrain = shadeBrain((_obs: Float32Array, mask: Uint8Array): number => mask[1] === 1 ? 1 : mask[2] === 1 ? 2 : 0);
  cast(world, 0, offset(3, 0));
  run(world, 1);
  assert.equal(world.minions.length, 4);
  return world;
}

function blink(world: World, x: number): void {
  const skill = shapeSkill('mist_step');
  if (skill.delivery.type !== 'blink') throw new Error('expected a blink');
  resolveBlink(world, world.player, world.player.pos, skill, { ...skill.delivery, radius: 0 }, offset(x, 0), offenceOf(world.player));
}

function checkSpace(world: World): void {
  for (const a of world.minions) {
    for (const b of world.minions) {
      if (a === b) continue;
      assert.ok(distance(a.pos, b.pos) >= a.def.radius + b.def.radius, `slots ${a.slot} and ${b.slot} overlap`);
    }
  }
}

void test('chained blinks abort stale windups, preserve cooldown and lifetime and land on open ground', (): void => {
  const world: World = squad();
  const old = dummy(world, offset(-4, 0));
  run(world, 1);
  const fighter: MinionState = must(world.minions[0], 'first');
  fighter.targetId = old.id;
  fighter.strikeLeft = SHAPE_DT;
  fighter.cooldown = 0.5;
  const left: number = fighter.timeLeft;
  blink(world, 999);
  assert.equal(fighter.strikeLeft, SHAPE_DT);
  for (const x of [6, 0, 6, 0, 6]) {
    blink(world, x);
    assert.equal(world.player.pos.x, offset(x, 0).x);
    checkSpace(world);
    for (const echo of world.minions) {
      assert.ok(distance(echo.pos, world.player.pos) < 3);
      assert.ok(lineWalkable(world.grid, world.player.pos, echo.pos));
      assert.equal(echo.strikeLeft, 0);
      assert.equal(echo.targetId, null);
    }
  }
  assert.equal(fighter.cooldown, 0.5);
  assert.equal(fighter.timeLeft, left);
  const nearby = dummy(world, offset(7, 0));
  const events: WorldEvent[] = run(world, 1);
  assert.ok(events.some((event: WorldEvent): boolean => event.type === 'minion_strike' && event.targetId === nearby.id));
  assert.ok(!events.some((event: WorldEvent): boolean => event.type === 'damage' && event.targetId === old.id));
});

void test('a crowded attack separates even exact overlaps and switches to an enemy at the hero', (): void => {
  const world: World = squad();
  const old = dummy(world, offset(6, 0));
  stunMonster(world, old, 5);
  for (const fighter of world.minions) fighter.pos = offset(5, 0);
  run(world, 1);
  checkSpace(world);
  assert.ok(world.minions.some((fighter: MinionState): boolean => fighter.targetId === old.id));
  const threat = dummy(world, offset(-1, 0));
  const events: WorldEvent[] = run(world, 1.6);
  assert.ok(events.some((event: WorldEvent): boolean => event.type === 'minion_strike' && event.targetId === threat.id));
  assert.ok(world.minions.every((fighter: MinionState): boolean => fighter.targetId === threat.id));
  checkSpace(world);
});
