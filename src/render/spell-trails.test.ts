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
import type { Vec2 } from '../../sim/math.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import type { SpellTrails } from './spell-trails.ts';
import { createSpellTrails, throwsLight } from './spell-trails.ts';

function release(skill: SkillDef, actorId: number): WorldEvent {
  return { type: 'skill_impact', skill, actorId, team: 'monster', origin: ARENA_CENTRE, direction: { x: 1, z: 0 }, hits: 1, echo: false };
}

function land(trails: SpellTrails, world: World, skill: SkillDef, ownerId: number, id: number, pos: Vec2): void {
  trails.take({ type: 'projectile_spawn', projectile: {
    id, ownerId, from: pos, team: 'monster', faction: null, skill, damageMin: 1, damageMax: 1,
    damagePercent: 1, critChance: 0, critMultiplier: 1, pos, direction: { x: 1, z: 0 }, distanceLeft: 4, pierceLeft: 0, hitIds: [], echo: false,
  } }, world);
  trails.take({ type: 'projectile_end', id, skill, hit: true, pos }, world);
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
    trails.update(skill.delivery.type === 'arc' && !throwsLight(skill) ? 0.075 : 0.24, false);
    assert.equal(trails.mesh.visible, true, skill.id);
    const geometry = trails.mesh.geometry;
    for (const attr of Object.values(geometry.attributes)) assert.ok(attr.array.every(Number.isFinite), skill.id);
    trails.update(1, false);
    assert.equal(geometry.drawRange.count, 0);
  }
});

void test('a physical boss sweep leaves one low edge and clears before the next recovery step', (): void => {
  const world = arena(6, loadContent());
  const trails = createSpellTrails(new Scene());
  const boss = place(world, 'unfinished_colossus', ARENA_CENTRE);
  const skill = must(world.content.skills.get('gate_replay'), 'sweep');
  trails.take(release(skill, boss.id), world);
  trails.update(0.075, false);
  const { geometry } = trails.mesh;
  assert.equal(geometry.drawRange.count, 12 * 6);
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < 26; i++) assert.ok(positions.getY(i) > 0.5 && positions.getY(i) < 1);
  trails.update(0.09, false);
  assert.equal(trails.mesh.visible, false);
});

void test('a delayed mark waits for detonation and a boss displaces ordinary hits in a full mobile batch', (): void => {
  const world = arena(2, loadContent());
  const boss = place(world, 'unfinished_colossus', ARENA_CENTRE);
  const skill = must([...world.content.skills.values()].find((s: SkillDef): boolean => s.delivery.type === 'mark' && throwsLight(s)), 'mark');
  const hazard = must(placeHazard(world, offenceOf(boss), skill, ARENA_CENTRE), 'hazard');
  const trails = createSpellTrails(new Scene());
  trails.take({ type: 'hazard', hazard, burst: false, hits: 0 }, world);
  trails.update(0.15, false);
  assert.equal(trails.mesh.visible, false);
  const common = place(world, 'cinder_mite', ARENA_CENTRE);
  for (let i = 0; i < 40; i++) land(trails, world, skill, common.id, i, { x: 100, z: 100 });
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
  const common = place(world, 'cinder_mite', ARENA_CENTRE);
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
    for (let i = 0; i < 20; i++) land(trails, world, skill, common.id, i, { x: 100, z: 100 });
    if (hit.type === 'projectile_end') trails.take(spawn, world);
    trails.take(hit, world);
    trails.update(0.25, true);
    assert.ok(trails.mesh.geometry.getAttribute('position').getX(0) < 50);
    trails.update(1, false);
  }
  trails.take(end, world);
  trails.update(0.25, false);
  assert.equal(trails.mesh.visible, false);
});

void test('a hero cast draws no strands in the air, whatever the skill, and the spell of an ordinary monster still does', (): void => {
  const world = arena(4, loadContent());
  const monster = place(world, 'cinder_mite', ARENA_CENTRE);
  const trails = createSpellTrails(new Scene());
  for (const skill of world.content.skills.values()) trails.take(release(skill, world.player.id), world);
  trails.update(0.12, false);
  assert.equal(trails.mesh.visible, false);
  trails.take(release(must(world.content.skills.get('grave_hex'), 'grave_hex'), monster.id), world);
  trails.update(0.12, false);
  assert.equal(trails.mesh.visible, true);
});
