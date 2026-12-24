import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, SkillDef } from '../content/types.ts';
import type { ReadonlyVec2, Vec2 } from '../math.ts';
import { isWalkable, lineOfSight, lineWalkable } from '../nav/grid.ts';
import { heavyRadius } from './heavy-blow.ts';
import { startSkill, stepAction } from './skills.ts';
import type { MonsterState, World } from './types.ts';
import { steadyWayOut, wayOut } from './way-out.ts';

const STEP: number = 1.5;
const DT: number = 0.05;
const NEAR: number = 1.2;
const IN_TIME: number = 0.6;
const content: Content = loadContent();
const reckoning: SkillDef = must(content.skills.get('reckoner_reckoning'), 'reckoning');

interface Hall {
  readonly world: World;
  readonly boss: MonsterState;
  readonly radius: number;
}

function gate(): Hall {
  const world: World = worldIn(content, 'keepers_gate', 1);
  const boss: MonsterState = must(world.monsters.find((monster: MonsterState): boolean => monster.def.id === 'timekeeper_gatekeeper'), 'gatekeeper');
  return { world, boss, radius: must(heavyRadius(reckoning), 'ring') + world.player.radius };
}

function spotsIn({ world, boss, radius }: Hall): readonly Vec2[] {
  const spots: Vec2[] = [];
  for (let x: number = -radius; x <= radius; x += STEP) {
    for (let z: number = -radius; z <= radius; z += STEP) {
      const spot: Vec2 = { x: boss.pos.x + x, z: boss.pos.z + z };
      const gap: number = Math.hypot(x, z);
      if (gap > NEAR && gap <= radius && isWalkable(world.grid, spot.x, spot.z) && lineOfSight(world.grid, boss.pos, spot)) spots.push(spot);
    }
  }
  return spots;
}

function gapOf(a: ReadonlyVec2, b: ReadonlyVec2): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

void test('from every spot in the ring of the Reckoning the way out ends on open ground the hero reaches in time', (): void => {
  const hall: Hall = gate();
  const { world, boss, radius } = hall;
  const spots: readonly Vec2[] = spotsIn(hall);
  assert.ok(spots.length > 50, `${spots.length} spots`);
  for (const spot of spots) {
    const out: Vec2 = must(wayOut(world.grid, boss.pos, radius, spot), 'way out');
    assert.ok(gapOf(out, boss.pos) > radius);
    assert.ok(lineWalkable(world.grid, spot, out));
    assert.ok(gapOf(out, spot) / world.player.stats.moveSpeed < reckoning.windup * IN_TIME, `${gapOf(out, spot).toFixed(1)} m`);
  }
});

void test('the way out stays where it is while it is open, and moves as soon as a wall stands in it', (): void => {
  const hall: Hall = gate();
  const { world, boss, radius } = hall;
  const spots: readonly Vec2[] = spotsIn(hall);
  let blocked: number = 0;
  let steady: number = 0;
  for (const before of spots) {
    const kept: Vec2 = must(wayOut(world.grid, boss.pos, radius, before), 'way out');
    assert.equal(steadyWayOut(world.grid, boss.pos, radius, before, kept), kept);
    for (const now of spots) {
      if (gapOf(before, now) > STEP * 2) continue;
      const out: Vec2 = must(steadyWayOut(world.grid, boss.pos, radius, now, kept), 'way out');
      assert.ok(gapOf(out, boss.pos) > radius && lineWalkable(world.grid, now, out));
      if (!lineWalkable(world.grid, now, kept)) blocked += 1;
      else if (now !== before && out === kept) steady += 1;
    }
  }
  assert.ok(blocked > 0 && steady > 0, `${blocked} blocked, ${steady} steady`);
});

void test('an open way out is kept when a new search finds none', (): void => {
  const { world, boss, radius } = gate();
  const from: Vec2 = must(spotsIn({ world, boss, radius })[0], 'spot');
  const kept: Vec2 = must(wayOut(world.grid, boss.pos, radius, from), 'way out');
  const far: number = 400;
  assert.equal(wayOut(world.grid, { x: boss.pos.x, z: boss.pos.z - far }, 1, from), null);
  assert.equal(steadyWayOut(world.grid, { x: boss.pos.x, z: boss.pos.z - far }, 1, from, kept), kept);
  assert.equal(steadyWayOut(world.grid, boss.pos, radius * 3, from, kept), wayOut(world.grid, boss.pos, radius * 3, from));
});

void test('a hero who follows the way out is not hit when the blow lands', (): void => {
  const { world, boss, radius } = gate();
  const from: Vec2 = must(spotsIn({ world, boss, radius })[0], 'spot');
  world.player.pos = must(wayOut(world.grid, boss.pos, radius, from), 'way out');
  boss.spawnTime = 0;
  startSkill(world, boss, reckoning, { x: 0, z: 1 });
  while (boss.action?.phase === 'windup') stepAction(world, boss, DT);
  assert.equal(world.events.some((event): boolean => event.type === 'skill_impact' && event.actorId === boss.id), true);
  assert.equal(world.events.some((event): boolean => event.type === 'damage'), false);
});
