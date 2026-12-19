import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene } from 'three';
import { arena, ARENA_CENTRE, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { SkillDef } from '../../sim/content/types.ts';
import { placeArea } from '../../sim/world/areas.ts';
import { offenceOf } from '../../sim/world/combat.ts';
import { placeHazard } from '../../sim/world/hazards.ts';
import type { WorldEvent } from '../../sim/world/types.ts';
import { createSpellTrails } from './spell-trails.ts';

function release(skill: SkillDef, actorId: number): WorldEvent {
  return { type: 'skill_impact', skill, actorId, team: 'monster', origin: ARENA_CENTRE, direction: { x: 1, z: 0 }, hits: 1, echo: false };
}

void test('every shipped skill produces finite airborne trails and leaves the batch empty after expiry', (): void => {
  const world = arena(1, loadContent());
  const trails = createSpellTrails(new Scene());
  const boss = place(world, 'unfinished_colossus', ARENA_CENTRE);
  for (const skill of world.content.skills.values()) {
    if (skill.delivery.type === 'area') {
      const area = must(placeArea(world, offenceOf(boss), skill, ARENA_CENTRE), skill.id);
      trails.take({ type: 'area', area, stage: 'start', hits: 0 }, world);
    } else trails.take(release(skill, boss.id), world);
    trails.update(0.24, false);
    assert.equal(trails.mesh.visible, true, skill.id);
    const geometry = trails.mesh.geometry;
    for (const attr of Object.values(geometry.attributes)) assert.ok(attr.array.every(Number.isFinite), skill.id);
    trails.update(1, false);
    assert.equal(geometry.drawRange.count, 0);
  }
});

void test('a delayed mark waits for detonation and a boss displaces ordinary hits in a full mobile batch', (): void => {
  const world = arena(2, loadContent());
  const boss = place(world, 'unfinished_colossus', ARENA_CENTRE);
  const skill = must([...world.content.skills.values()].find((s: SkillDef): boolean => s.delivery.type === 'mark'), 'mark');
  const hazard = must(placeHazard(world, offenceOf(boss), skill, ARENA_CENTRE), 'hazard');
  const trails = createSpellTrails(new Scene());
  trails.take({ type: 'hazard', hazard, burst: false, hits: 0 }, world);
  trails.update(0.15, false);
  assert.equal(trails.mesh.visible, false);
  for (let i = 0; i < 40; i++) trails.take({ type: 'projectile_end', id: i, skill, hit: true, pos: { x: 100, z: 100 } }, world);
  trails.take({ type: 'hazard', hazard, burst: true, hits: 1 }, world);
  trails.update(0.25, true);
  const geometry = trails.mesh.geometry;
  assert.ok(geometry.getAttribute('position').getX(0) < 50);
  assert.equal(geometry.drawRange.count, 44 * 12 * 6);
  trails.clear();
  trails.update(0.01, false);
  assert.equal(trails.mesh.visible, false);
});

void test('boss chain, blink and projectile arrivals take priority over ordinary impacts, then release ownership', (): void => {
  const world = arena(3, loadContent());
  const boss = place(world, 'unfinished_colossus', ARENA_CENTRE);
  const skill = must(world.content.skills.get('storm_bolt'), 'bolt');
  const trails = createSpellTrails(new Scene());
  const pos = ARENA_CENTRE;
  const end: WorldEvent = { type: 'projectile_end', id: 81, hit: true, skill, pos };
  const spawn: WorldEvent = { type: 'projectile_spawn', projectile: {
    id: 81, ownerId: boss.id, from: pos, team: 'monster', faction: null, skill, damageMin: 1, damageMax: 1,
    damagePercent: 1, critChance: 0, critMultiplier: 1, pos, direction: { x: 1, z: 0 }, distanceLeft: 4, pierceLeft: 0, hitIds: [], echo: false,
  } };
  const hits: WorldEvent[] = [
    { type: 'blink', actorId: boss.id, skill, from: world.player.pos, to: pos },
    { type: 'chain', actorId: boss.id, skill, team: 'monster', points: [world.player.pos, pos] },
    end,
  ];
  for (const hit of hits) {
    for (let i = 0; i < 20; i++) trails.take({ ...end, id: i, pos: { x: 100, z: 100 } }, world);
    if (hit.type === 'projectile_end') trails.take(spawn, world);
    trails.take(hit, world);
    trails.update(0.25, true);
    assert.ok(trails.mesh.geometry.getAttribute('position').getX(0) < 50);
    trails.update(1, false);
  }
  trails.take(end, world);
  trails.update(0.25, false);
  assert.equal(trails.mesh.geometry.drawRange.count, 3 * 12 * 6);
});

void test('local and remote Quarrel generate the same trail vertices despite different bar ids', (): void => {
  const world = arena(4, loadContent());
  const form = must(world.content.skills.get('quarrel'), 'quarrel');
  const local = createSpellTrails(new Scene());
  const remote = createSpellTrails(new Scene());
  local.take(release({ ...form, id: 'cleave' }, world.player.id), world);
  remote.take(release(form, world.player.id), world);
  local.update(0.12, false);
  remote.update(0.12, false);
  assert.ok(local.mesh.visible);
  assert.deepEqual(remote.mesh.geometry.drawRange, local.mesh.geometry.drawRange);
  assert.deepEqual(remote.mesh.geometry.getAttribute('position').array, local.mesh.geometry.getAttribute('position').array);
});
