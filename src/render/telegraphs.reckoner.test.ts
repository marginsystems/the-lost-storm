import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Group, Mesh, ShaderMaterial } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { MONSTER_FINISHES } from '../../sim/content/encounter-looks.ts';
import { startSkill } from '../../sim/world/skills.ts';
import { arena, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import { createTelegraphs } from './telegraphs.ts';
import { ZONE_LIGHT_BAKES } from './zone-light-bake.ts';

void test('The Reckoning counts hours on the moving front and leaves its full hit boundary fixed', (): void => {
  const world = arena(23, loadContent());
  const boss = place(world, 'timekeeper_gatekeeper', { x: 13, z: 15 });
  const finish = must(MONSTER_FINISHES.get(boss.def.id), 'gatekeeper finish');
  assert.ok(finish.zoneLight && finish.clockHand && ZONE_LIGHT_BAKES.zones['keepers_gate']?.directions === true);
  const parent = new Group();
  const tells = createTelegraphs(parent, new Color());
  const aim = { x: 0, z: 1 };
  for (const id of ['reckoner_reckoning', 'reckoner_step', 'gate_ring']) {
    const skill = must(world.content.skills.get(id), id);
    assert.equal(skill.delivery.type, 'nova');
    startSkill(world, boss, skill, aim);
    const action = must(boss.action, 'windup');
    const at = action.target ?? boss.pos;
    tells.start(boss.id, 'actor', at, aim, skill, action.windup, new Color(), 0, world);
    const shape = must(parent.children[0], 'strike');
    assert.equal(shape.position.x, at.x);
    assert.equal(shape.position.z, at.z);
    const [edge, wave] = shape.children;
    assert.ok(edge instanceof Mesh && wave instanceof Mesh);
    assert.ok(edge.material instanceof ShaderMaterial && wave.material instanceof ShaderMaterial);
    assert.equal(wave.material.defines['HOUR_MARKS'], id === 'reckoner_reckoning' ? 1 : undefined);
    for (const share of [0.25, 0.5, 0.75]) {
      action.timeLeft = action.windup * (1 - share);
      tells.update(0.1, world);
      assert.equal(edge.material.uniforms['uRadius']?.value, skill.delivery.radius + world.player.radius);
      assert.equal(edge.material.uniforms['uFront']?.value, 1);
      const front: unknown = wave.material.uniforms['uFront']?.value;
      assert.ok(typeof front === 'number' && Math.abs(front - share) < 1e-6);
    }
    tells.clear();
  }
});
