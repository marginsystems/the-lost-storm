import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { distance } from '../../sim/math.ts';
import { lineWalkable } from '../../sim/nav/grid.ts';
import { emptyArena } from '../../sim/rl/arena.ts';
import { spawnPackNear } from '../../sim/world/monsters.ts';
import { startSkill } from '../../sim/world/skills.ts';
import { must } from '../../test/support.ts';
import { evadeSlam, firingPositions, rangedPacks } from './encounters.ts';

const content = loadContent();
const arena = (): ReturnType<typeof emptyArena> => emptyArena(content, 31426, 50);

void test('the pilot reacts to a visible slam, releases a held skill and chooses a reachable escape', (): void => {
  const world = emptyArena(content, 51, 36);
  const hero = world.player;
  const boss = must(spawnPackNear(world, 'first_to_stop', 1, { x: hero.pos.x + 3, z: hero.pos.z })[0], 'boss');
  const slam = must(content.skills.get('first_everything_stops'), 'slam');
  assert.ok(slam.delivery.type === 'nova');
  startSkill(world, boss, slam, { x: -1, z: 0 });
  assert.equal(evadeSlam(world, boss, []), null);
  assert.ok(boss.action !== null);
  boss.action.timeLeft -= 0.4;
  hero.held.push(0);
  const commands = evadeSlam(world, boss, []);
  assert.deepEqual(commands?.[0], { type: 'hold', slot: 0, down: false });
  const step = commands[1];
  assert.ok(step?.type === 'skill' || step?.type === 'move');
  const aim = step.type === 'move' ? step.dest : step.aim;
  assert.ok(distance(boss.pos, aim) > slam.delivery.radius + hero.radius);
  assert.ok(lineWalkable(world.grid, hero.pos, aim));
});

void test('outside a slam the pilot keeps a safe shot but stops a melee chase', (): void => {
  const world = arena();
  const hero = world.player;
  const boss = must(spawnPackNear(world, 'first_to_stop', 1, { x: hero.pos.x + 10, z: hero.pos.z })[0], 'boss');
  const slam = must(content.skills.get('first_everything_stops'), 'slam');
  startSkill(world, boss, slam, { x: -1, z: 0 });
  assert.ok(boss.action !== null);
  boss.action.timeLeft -= 0.4;
  const shot = { type: 'skill', slot: 0, aim: boss.pos, targetId: boss.id } as const;
  hero.skills[0] = must(content.skills.get('quarrel'), 'bolt');
  assert.equal(evadeSlam(world, boss, [shot]), null);
  hero.skills[0] = must(content.skills.get('cleave'), 'blade');
  assert.deepEqual(evadeSlam(world, boss, [shot]), []);
  hero.intent = { type: 'attack', slot: 0, targetId: boss.id };
  assert.deepEqual(evadeSlam(world, boss, []), [{ type: 'stop' }]);
});

void test('six ranged targets occupy three distinct firing positions on the arena floor', (): void => {
  const spots = firingPositions(arena(), 3);
  assert.deepEqual(spots, firingPositions(arena(), 3));
  for (const [index, at] of spots.entries()) {
    assert.ok(spots.slice(0, index).every((other): boolean => distance(at, other) > 4));
  }
  const enemies = rangedPacks(arena(), 'storm_drake', 6);
  assert.equal(enemies.length, 6);
  assert.equal(new Set(enemies.map((enemy): number => enemy.packId)).size, 3);
});
