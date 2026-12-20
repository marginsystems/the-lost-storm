import { made } from '../../test/save-support.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { cast, damageTo, dummy, offset, run, shapeArena } from '../../test/shape-support.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import { shippedShadeBrain } from './shade-model.ts';

const MODEL: string = readFileSync('public/models/rl/shade-pilot.bin').toString('base64');

void test('Echo Company fights without hero attacks, changes targets and vanishes', (): void => {
  const world: World = shapeArena(['echo_company']);
  world.minionBrain = shippedShadeBrain(MODEL);
  const foe = dummy(world, offset(5, 0));
  cast(world, 0, foe.pos);
  const events: WorldEvent[] = run(world, 4);
  assert.equal(world.minions.length, 4);
  assert.equal(new Set(events.flatMap((event: WorldEvent): number[] => event.type === 'minion_strike' ? [event.minionId] : [])).size, 4);
  assert.ok(damageTo(events, foe.id).length > 0);
  foe.alive = false;
  const next = dummy(world, offset(-3, 0));
  assert.ok(damageTo(run(world, 5), next.id).length > 0);
  assert.equal(run(world, 8).filter((event: WorldEvent): boolean => event.type === 'minion_fade').length, 4);
  assert.equal(world.minions.length, 0);
});

void test('invalid weights cannot silently switch to scripted combat', (): void => {
  assert.throws((): void => { shippedShadeBrain(MODEL.slice(0, 120)); }, /weights/);
});

void test('the shipped model fires four crossbows at a distant foe', (): void => {
  const world = shapeArena(['echo_company']);
  world.minionBrain = shippedShadeBrain(MODEL);
  for (const [i, member] of world.player.company.entries()) member.gear.weapon = made('worn_crossbow', 'common', i + 1);
  const foe = dummy(world, offset(7, 0));
  cast(world, 0, foe.pos);
  const events = run(world, 3);
  const shots = events.flatMap((event) => event.type === 'projectile_spawn' && event.projectile.companionId !== undefined ? [event.projectile] : []);
  assert.equal(new Set(shots.map((shot) => shot.companionId)).size, 4);
  assert.ok(shots.every((shot): boolean => shot.skill.animation === 'shoot'));
  assert.ok(world.player.company.every((member): boolean => member.damage > 0));
});
