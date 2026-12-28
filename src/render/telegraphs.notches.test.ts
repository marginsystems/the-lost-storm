import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Group, Mesh, ShaderMaterial } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { MONSTER_FINISHES } from '../../sim/content/encounter-looks.ts';
import { directionOf } from '../../sim/math.ts';
import { offenceOf } from '../../sim/world/combat.ts';
import { startSkill } from '../../sim/world/skills.ts';
import { arena, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import { createTelegraphs, TELEGRAPHS } from './telegraphs.ts';

void test('a replayed sweep changes from single to paired notches without moving the danger edge', (): void => {
  const world = arena(31, loadContent());
  const boss = place(world, 'timekeeper_gatekeeper', { x: 13, z: 15 });
  const finish = must(MONSTER_FINISHES.get(boss.def.id), 'finish');
  const skill = must(world.content.skills.get('gate_replay'), 'sweep');
  assert.equal(skill.delivery.type, 'arc');
  const radius = skill.delivery.reach + world.player.radius;
  const arc = skill.delivery.arcDegrees * Math.PI / 180;
  const direction = directionOf(boss.facing);
  const parent = new Group();
  const tells = createTelegraphs(parent, new Color());
  startSkill(world, boss, skill, direction);
  const action = must(boss.action, 'windup');
  tells.start(boss.id, 'actor', boss.pos, direction, skill, action.windup, new Color(), 0, world);
  action.timeLeft = action.windup / 4;
  tells.update(0.25, world);
  const check = (index: number, strokes: number, color: string, progress: number): void => {
    const lights = must(parent.children[index], 'sweep').children;
    assert.equal(lights.length, 2);
    for (const [i, light] of lights.entries()) {
      assert.ok(light instanceof Mesh && light.material instanceof ShaderMaterial);
      const uniforms = light.material.uniforms;
      assert.equal(uniforms['uNotches']?.value, strokes);
      assert.equal(uniforms['uRadius']?.value, radius);
      assert.equal(uniforms['uArc']?.value, arc);
      assert.equal(uniforms['uFront']?.value, i === 0 ? 1 : progress);
      assert.deepEqual(uniforms['uColor']?.value, new Color(i === 0 ? color : finish.echo));
      assert.equal(uniforms['uFill']?.value, i === 0 ? TELEGRAPHS.clockEdge.uFill : 0);
    }
  };
  const fill: number = TELEGRAPHS.clockEdge.uFill;
  assert.ok(fill > 0 && fill < TELEGRAPHS.outlinedEdge.uFill / 2);
  check(0, 1, finish.danger, 0.75);
  boss.action = null;
  world.echoes = [{ ...offenceOf(boss), ownerId: boss.id, skill, origin: boss.pos, direction, target: null, follows: false, timeLeft: skill.echo / 2 }];
  tells.update(TELEGRAPHS.settle / 2, world);
  check(0, 1, finish.danger, 0.75);
  check(1, 2, finish.echo, 0.5);
  tells.clear();
});

void test('a leap path, heavy blows and ordinary enemies keep their existing warnings', (): void => {
  const world = arena(17, loadContent());
  const boss = place(world, 'timekeeper_gatekeeper', { x: 13, z: 15 });
  const rank = place(world, 'timekeeper_rank', { x: 17, z: 15 });
  const parent = new Group();
  const tells = createTelegraphs(parent);
  for (const actor of [boss, rank]) {
    for (const id of ['reckoner_step', 'reckoner_reckoning', 'reclaimer_reclaim', 'gate_ring', 'keeper_bind']) {
      const skill = must(world.content.skills.get(id), id);
      tells.start(actor.id, 'actor', actor.pos, { x: 0, z: 1 }, skill, skill.windup, new Color(), 3, world);
      const lights = must(parent.children[0], 'warning').children;
      for (const light of lights) {
        assert.ok(light instanceof Mesh && light.material instanceof ShaderMaterial);
        const uniforms = light.material.uniforms;
        const etched = actor === boss && (id === 'reckoner_step' || id === 'gate_ring') && uniforms['uLane']?.value === 0;
        assert.equal(uniforms['uNotches']?.value, etched ? 1 : 0);
        if (id === 'reclaimer_reclaim' && actor === boss && uniforms['uLane']?.value === 0 && uniforms['uFill']?.value !== 0) assert.equal(uniforms['uFill']?.value, TELEGRAPHS.heavyEdge.uFill);
      }
      tells.clear();
    }
  }
});
