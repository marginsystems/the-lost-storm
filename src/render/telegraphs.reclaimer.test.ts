import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Group, Mesh, ShaderMaterial } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { MONSTER_FINISHES } from '../../sim/content/encounter-looks.ts';
import { offenceOf } from '../../sim/world/combat.ts';
import { arena, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import { createTelegraphs } from './telegraphs.ts';
import { ZONE_LIGHT_BAKES } from './zone-light-bake.ts';

void test('Reclaimer warnings include the hero footprint without changing shared skills', (): void => {
  const world = arena(9, loadContent());
  const boss = place(world, 'timekeeper_reclaimer', { x: 13, z: 15 });
  const rank = place(world, 'timekeeper_rank', { x: 17, z: 15 });
  assert.equal(MONSTER_FINISHES.get(boss.def.id)?.zoneLight, true);
  assert.equal(ZONE_LIGHT_BAKES.zones['under_hall_3']?.directions, true);
  const parent = new Group();
  const tells = createTelegraphs(parent, new Color());
  for (const id of ['keeper_volley', 'keeper_field', 'reclaimer_reclaim', 'reclaimer_step', 'gate_replay', 'gate_ring', 'keeper_bind']) {
    const skill = must(world.content.skills.get(id), id);
    const delivery = skill.delivery;
    assert.ok(delivery.type === 'arc' || delivery.type === 'nova' || delivery.type === 'field' || delivery.type === 'projectile');
    const radius = delivery.type === 'arc' ? delivery.reach : delivery.radius;
    for (const actor of [boss, rank]) {
      tells.start(actor.id, 'actor', actor.pos, { x: 0, z: 1 }, skill, skill.windup, new Color(), 0, world);
      const lights = must(parent.children[0], 'shape').children;
      const timed: boolean = actor === boss && (delivery.type === 'arc' || delivery.type === 'nova');
      assert.equal(lights.length, delivery.type === 'projectile' ? delivery.count : timed ? 2 : 1);
      for (const light of lights) {
        assert.ok(light instanceof Mesh && light.material instanceof ShaderMaterial);
        assert.equal(light.material.uniforms['uRadius']?.value, radius + (actor === boss ? world.player.radius : 0));
      }
      tells.clear();
    }
    if (skill.echo <= 0) continue;
    world.echoes = [{ ...offenceOf(boss), ownerId: boss.id, skill, origin: boss.pos, direction: { x: 0, z: 1 }, target: null, follows: false, timeLeft: skill.echo / 2 }];
    tells.update(0.1, world);
    const [edge, clock] = must(parent.children[0], 'echo').children;
    assert.ok(edge instanceof Mesh && clock instanceof Mesh);
    assert.ok(edge.material instanceof ShaderMaterial && clock.material instanceof ShaderMaterial);
    assert.equal(edge.material.uniforms['uFront']?.value, 1);
    assert.equal(clock.material.uniforms['uFront']?.value, 0.5);
    tells.clear();
  }
});
