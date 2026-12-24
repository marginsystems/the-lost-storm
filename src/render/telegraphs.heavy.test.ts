import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { Color, Group, Mesh, ShaderMaterial } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { SkillDef } from '../../sim/content/types.ts';
import { startSkill } from '../../sim/world/skills.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { arena, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import { programKeepers } from './effect-shapes.ts';
import { createTelegraphs, heavyGlow, TELEGRAPHS, telegraphGlow, warnsHeavily } from './telegraphs.ts';

const SHARES: readonly number[] = [0, 0.1, 0.25, 0.5];
const FAR: number = 1;

function bandOf(id: string, warden: boolean): unknown {
  const world: World = arena(5, loadContent());
  const boss: MonsterState = place(world, 'timekeeper_gatekeeper', { x: 14, z: 14 });
  if (warden) world.runTrial = { zone: world.zone.id, depth: 1, progress: 0, goal: 1, wardenId: boss.id, wardenName: null, cleared: false };
  const skill: SkillDef = must(world.content.skills.get(id), id);
  const parent: Group = new Group();
  startSkill(world, boss, skill, { x: 0, z: 1 });
  createTelegraphs(parent).start(boss.id, 'actor', boss.pos, { x: 0, z: 1 }, skill, skill.windup, new Color(), 0, world);
  const edge: Object3D = must(must(parent.children[0], 'warning').children[0], 'edge');
  assert.ok(edge instanceof Mesh && edge.material instanceof ShaderMaterial);
  return edge.material.uniforms['uBand']?.value;
}

void test('the edge of a heavy blow is at least twice as bright as an ordinary one through its first half, and still grows', (): void => {
  for (const share of SHARES) {
    const heavy: number = heavyGlow(share, FAR, 0) * TELEGRAPHS.heavyEdge.uBand;
    const plain: number = telegraphGlow(share, FAR, 0) * TELEGRAPHS.outlinedEdge.uBand;
    assert.ok(heavy >= plain * 2, `${share}: ${heavy.toFixed(2)} against ${plain.toFixed(2)}`);
  }
  assert.ok(heavyGlow(1, FAR, 0) > heavyGlow(0.5, FAR, 0) && heavyGlow(0.5, FAR, 0) > heavyGlow(0, FAR, 0));
});

void test('only the heavy blow of a boss outside the Descent takes the bright edge', (): void => {
  assert.equal(bandOf('reckoner_reckoning', false), TELEGRAPHS.heavyEdge.uBand);
  assert.equal(bandOf('reckoner_reckoning', true), TELEGRAPHS.outlinedEdge.uBand);
  assert.equal(bandOf('gate_ring', false), TELEGRAPHS.outlinedEdge.uBand);
  const skill: SkillDef = must(loadContent().skills.get('reckoner_reckoning'), 'reckoning');
  assert.equal(warnsHeavily('hazard', skill, 1, undefined), false);
  assert.equal(warnsHeavily('echo', skill, 1, undefined), false);
});

void test('the ground light with the hour marks is prepared with the other shaders, before any fight', (): void => {
  const marked: readonly Mesh[] = programKeepers(new Color()).filter((keeper: Mesh): boolean => keeper.material instanceof ShaderMaterial && keeper.material.defines['HOUR_MARKS'] === 1);
  assert.equal(marked.length, 1);
});
