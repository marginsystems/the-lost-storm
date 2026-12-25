import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import { readSave, toSave } from '../save.ts';
import { createWorld } from './create.ts';
import { depthAdvance, depthLevel, depthPressure, maxUnlockedDepth } from './run-state.ts';
import { stepWorld } from './step.ts';
import { kill } from './combat.ts';
import { goThrough, openPortal, portalEndHere } from './portal.ts';
import { setOut } from './run-table.ts';
import { earnedMarks } from './run-temper.ts';
import type { MonsterState, World, WorldEvent } from './types.ts';

const content: Content = loadContent();
const CAVE: string = 'under_hall';

function descentWorld(seed: number = 6, bestDepth: number = 0): World {
  const world: World = worldIn(content, content.world.town, seed);
  world.player.level = content.runTable.minLevel;
  world.player.gold = 100000;
  world.player.waypoints.push(CAVE, 'storm_eye');
  world.player.visited.push(CAVE, 'storm_eye');
  world.run.bestDepth = bestDepth;
  world.run.clears = bestDepth;
  world.service = { kind: 'descent', owner: 'descent_table', anchor: { x: 0, z: 0 } };
  return world;
}

function groundGold(world: World): number {
  return world.ground.reduce((sum: number, ground): number => sum + (ground.content.kind === 'gold' ? ground.content.amount : 0), 0);
}

void test('clearing trial progress spawns a rare-leader Depth Warden from the zone, and killing it clears the Descent and unlocks the next Depth', (): void => {
  const world: World = descentWorld(12, 0);
  setOut(world, { zone: CAVE, depth: 1, pins: [] });
  assert.notEqual(world.runTrial, null);
  const trial = must(world.runTrial, 'trial');
  assert.equal(trial.depth, 1);
  assert.ok(trial.goal > 0);
  assert.equal(trial.wardenId, null);

  world.events = [];
  const initial: readonly MonsterState[] = world.monsters.slice();
  for (const monster of initial) {
    if (world.runTrial?.wardenId !== null) break;
    if (!monster.alive) continue;
    kill(world, monster, { x: 1, z: 0 });
  }

  assert.notEqual(trial.wardenId, null);
  const wardenEvent = world.events.find((event: WorldEvent): boolean => event.type === 'descent_warden');
  assert.notEqual(wardenEvent, undefined);
  const warden: MonsterState = must(world.monsters.find((monster: MonsterState): boolean => monster.id === trial.wardenId), 'warden');
  assert.equal(warden.alive, true);
  assert.equal(warden.aggro, true);
  assert.equal(warden.level, 60);
  const rank = must(warden.def.rank, 'warden rank');
  assert.equal(rank.id, 'rare');
  assert.equal(rank.leader, true);

  const goldBefore: number = groundGold(world);
  world.events = [];
  kill(world, warden, { x: 1, z: 0 });

  assert.equal(world.run.active, null);
  assert.equal(world.run.bestDepth, 1);
  assert.equal(world.run.clears, 1);
  assert.equal(trial.cleared, true);
  assert.ok(groundGold(world) > goldBefore);
  const ended = world.events.find((event: WorldEvent): event is Extract<WorldEvent, { readonly type: 'run_ended' }> => event.type === 'run_ended');
  const gold: number = must(ended?.gold, 'the gold of the victory');
  assert.ok(world.ground.some((ground): boolean => ground.content.kind === 'gold' && ground.content.amount === gold));
  assert.deepEqual(ended, {
    type: 'run_ended',
    zone: CAVE,
    depth: 1,
    end: 'cleared',
    elapsed: 0,
    gold,
    unlockedDepth: 6,
    marksGained: earnedMarks(content.runTable.temper, 1, 1),
  });
});

void test('trial progress and spawned Depth Warden survive a Thread Home round trip', (): void => {
  const world: World = descentWorld(15, 0);
  setOut(world, { zone: CAVE, depth: 1, pins: [] });
  const trial = must(world.runTrial, 'trial');
  const killed: MonsterState[] = world.monsters.slice(0, 5);
  for (const monster of killed) kill(world, monster, { x: 1, z: 0 });
  const beforeProgress: number = trial.progress;
  assert.ok(beforeProgress > 0);

  openPortal(world, 2);
  goThrough(world, must(portalEndHere(world), 'to town'));
  assert.equal(world.zone.id, content.world.town);
  assert.equal(world.runTrial?.progress, beforeProgress);

  stepWorld(world, [], 0.05);
  goThrough(world, must(portalEndHere(world), 'back to run'));
  assert.equal(world.run.elapsed, 0.05);
  assert.equal(world.zone.id, CAVE);
  assert.equal(must(world.runTrial, 'restored trial').progress, beforeProgress);
});

void test('items dropped in higher-depth Descents stay clamped to player maxLevel for server verification', (): void => {
  const world: World = descentWorld(21, 5);
  setOut(world, { zone: 'storm_eye', depth: 6, pins: [{ condition: 'marked', pick: null }] });
  assert.equal(world.monsters[0]?.level, 70);
  for (const monster of [...world.monsters].slice(0, 40)) {
    if (!monster.alive) continue;
    kill(world, monster, { x: 1, z: 0 });
  }
  const dropped = world.ground.filter((ground): boolean => ground.content.kind === 'item');
  for (const entry of dropped) {
    if (entry.content.kind === 'item') assert.ok(entry.content.item.level <= content.player.xp.maxLevel, `item level ${entry.content.item.level}`);
  }
});

void test('speed thresholds are strict, including fractional frame drift', (): void => {
  assert.deepEqual([0, 119.99, 120, 239.99, 240, 359.99, 360, 479.99, 480, 600].map(depthAdvance), [5, 5, 3, 3, 2, 2, 1, 1, 0, 0]);
  let seconds = 0;
  for (let frame = 0; frame < 60 * 120; frame += 1) seconds += 1 / 60;
  assert.equal(depthAdvance(seconds), 3);
});

function beat(depth: number, seconds: number, unlocked: number = depth): World {
  const world = descentWorld(6, depth - 1);
  world.run.unlocked = unlocked;
  world.run.clears = Math.ceil((depth - 1) / 5);
  setOut(world, { zone: CAVE, depth, pins: [] });
  for (const monster of world.monsters.slice()) {
    if (world.runTrial?.wardenId !== null) break;
    if (monster.alive) kill(world, monster, { x: 1, z: 0 });
  }
  const warden = must(world.monsters.find((monster): boolean => monster.id === world.runTrial?.wardenId), 'warden');
  world.run.elapsed = seconds;
  const before = groundGold(world);
  kill(world, warden, { x: 1, z: 0 });
  assert.ok(groundGold(world) > before);
  assert.equal(world.run.elapsed, undefined);
  return world;
}

void test('skips survive saves without granting phantom clears or reducing a previous unlock', (): void => {
  const fast = beat(6, 119);
  const saved = must(readSave(content, toSave(fast)), 'saved');
  assert.equal(saved.run.clears, 2);
  assert.equal(saved.run.bestDepth, 6);
  assert.equal(maxUnlockedDepth(content, saved.run), 11);
  assert.equal(maxUnlockedDepth(content, beat(3, 120).run), 6);
  assert.equal(maxUnlockedDepth(content, beat(3, 360, 7).run), 7);
  const late = beat(1, 480);
  assert.equal(maxUnlockedDepth(content, must(readSave(content, toSave(late)), 'late').run), 1);
  assert.equal(maxUnlockedDepth(content, beat(98, 20).run), 100);
  assert.equal(maxUnlockedDepth(content, beat(100, 20).run), 100);
});

void test('each real death costs 15 seconds and the clock survives save and restore', (): void => {
  const world = descentWorld();
  setOut(world, { zone: CAVE, depth: 1, pins: [] });
  stepWorld(world, [], 0.05);
  kill(world, world.player, { x: 1, z: 0 });
  assert.equal(world.run.elapsed, 15.05);
  const save = must(readSave(content, toSave(world)), 'save');
  const copy = createWorld(content, { save, seed: 83, opening: false });
  assert.equal(copy.run.elapsed, 15.05);
});

void test('depths scale beyond the level cap and the ladder stops at 100', (): void => {
  const depths = content.runTable.depths;
  assert.equal(content.player.xp.maxLevel, 80);
  assert.equal(depths.max, 100);
  assert.equal(depthLevel(depths, 10), 78);
  assert.equal(depthLevel(depths, 100), 80);
  for (let i = 2; i <= depths.max; i += 1) {
    const prev = depthPressure(depths, i - 1);
    const next = depthPressure(depths, i);
    assert.ok(next.life > prev.life && next.damage > prev.damage);
  }
});

void test('a pre-timer run gets a fresh clock once and earns skips based on play after resume', (): void => {
  const world = descentWorld();
  setOut(world, { zone: CAVE, depth: 1, pins: [] });
  const old = toSave(world);
  delete old.run.elapsed;
  const resumed = createWorld(content, { save: must(readSave(content, old), 'old'), seed: 6, opening: false });
  assert.equal(resumed.run.elapsed, 0);
  resumed.run.elapsed = 120;
  const again = createWorld(content, { save: must(readSave(content, toSave(resumed)), 'new'), seed: 6, opening: false });
  assert.equal(again.run.elapsed, 120);
  for (const monster of again.monsters.slice()) {
    if (again.runTrial?.wardenId !== null) break;
    if (monster.alive) kill(again, monster, { x: 1, z: 0 });
  }
  const warden = must(again.monsters.find((monster): boolean => monster.id === again.runTrial?.wardenId), 'warden');
  kill(again, warden, { x: 1, z: 0 });
  assert.equal(maxUnlockedDepth(content, again.run), 4);
});
