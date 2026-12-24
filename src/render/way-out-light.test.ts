import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { Group, Mesh, ShaderMaterial } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { SkillDef } from '../../sim/content/types.ts';
import { heavyRadius } from '../../sim/world/heavy-blow.ts';
import { startSkill } from '../../sim/world/skills.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { longestWayOut } from '../../sim/world/way-out.ts';
import { must, worldIn } from '../../test/support.ts';
import type { WayOutLight } from './way-out-light.ts';
import { createWayOutLight, stepAlong, stepGlow, WAY_OUT_LOOK } from './way-out-light.ts';

const FRAME: number = 1 / 60;
const SECOND: number = 60;

interface Shown {
  readonly world: World;
  readonly boss: MonsterState;
  readonly parent: Group;
  readonly light: WayOutLight;
}

function fight(skillId: string, still: boolean = false): Shown {
  const world: World = worldIn(loadContent(), 'keepers_gate', 1);
  const boss: MonsterState = must(world.monsters.find((monster: MonsterState): boolean => monster.def.id === 'timekeeper_gatekeeper'), 'gatekeeper');
  const parent: Group = new Group();
  startSkill(world, boss, must(world.content.skills.get(skillId), skillId), { x: 0, z: 1 });
  world.player.pos = { x: boss.pos.x + 3, z: boss.pos.z };
  return { world, boss, parent, light: createWayOutLight(parent, (): boolean => still) };
}

function run({ light, world }: Shown, frames: number): void {
  for (let frame: number = 0; frame < frames; frame += 1) light.update(FRAME, world);
}

function readings(parent: Group, name: string): readonly number[] {
  return must(parent.children[0], 'way out').children.map((part: Object3D): number => {
    assert.ok(part instanceof Mesh && part.material instanceof ShaderMaterial);
    const value: unknown = part.material.uniforms[name]?.value;
    assert.ok(typeof value === 'number');
    return value;
  });
}

function strengths(parent: Group): readonly number[] {
  return readings(parent, 'uStrength');
}

function places(shown: Shown): readonly number[] {
  return must(shown.parent.children[0], 'way out').children.map((part: Object3D): number => part.position.z);
}

void test('a hero inside a heavy blow sees light run from the feet to the nearest open edge, and it fades once the hero is clear', (): void => {
  const shown: Shown = fight('reckoner_reckoning');
  const { world, boss, parent } = shown;
  run(shown, 1);
  const first: readonly number[] = strengths(parent);
  run(shown, SECOND);
  const object: Object3D = must(parent.children[0], 'way out');
  assert.ok(Math.max(...first) < Math.max(...strengths(parent)) / 4);
  assert.deepEqual([object.position.x, object.position.z], [world.player.pos.x, world.player.pos.z]);
  assert.ok(Math.sin(object.rotation.y) > 0.9);
  world.player.pos = { x: boss.pos.x + 12, z: boss.pos.z };
  run(shown, 4);
  assert.equal(parent.children.length, 1);
  run(shown, SECOND);
  assert.equal(parent.children.length, 0);
});

void test('an ordinary ring and a Warden of the Descent show no way out', (): void => {
  const ring: Shown = fight('gate_ring');
  run(ring, SECOND);
  assert.equal(ring.parent.children.length, 0);
  const warden: Shown = fight('reckoner_reckoning');
  warden.world.runTrial = { zone: warden.world.zone.id, depth: 1, progress: 0, goal: 1, wardenId: warden.boss.id, wardenName: null, cleared: false };
  run(warden, SECOND);
  assert.equal(warden.parent.children.length, 0);
});

void test('the arrows move outward at a steady pace, stay evenly spaced and rest for a player who asked for less motion', (): void => {
  assert.ok(Math.abs(stepAlong(0, 0.1) - stepAlong(0, 0) - WAY_OUT_LOOK.pace * 0.1) < 1e-9);
  assert.ok(Math.abs(stepAlong(1, 0) - stepAlong(0, 0) - WAY_OUT_LOOK.gap) < 1e-9);
  assert.equal(stepGlow(0, 8), 0);
  assert.equal(stepGlow(8, 8), 0);
  assert.equal(stepGlow(4, 8), 1);
  for (const still of [true, false]) {
    const shown: Shown = fight('reckoner_reckoning', still);
    run(shown, 10);
    const before: readonly number[] = places(shown);
    const clock: readonly number[] = readings(shown.parent, 'uTime');
    run(shown, 10);
    assert.equal(readings(shown.parent, 'uTime').every((time: number, index: number): boolean => time === clock[index]), still);
    assert.equal(places(shown).every((place: number, index: number): boolean => place === before[index]), still);
  }
});

void test('the light is long enough for the longest way out of the widest heavy blow of any boss', (): void => {
  const world: World = worldIn(loadContent(), 'keepers_gate', 1);
  const widest: number = Math.max(...[...world.content.skills.values()].map((skill: SkillDef): number => heavyRadius(skill) ?? 0));
  assert.ok(widest >= 9);
  assert.ok(longestWayOut(widest + world.player.radius) <= WAY_OUT_LOOK.longest);
});

void test('the light fades when the hero falls, and when no way out is left', (): void => {
  const fallen: Shown = fight('reckoner_reckoning');
  run(fallen, SECOND);
  fallen.world.player.alive = false;
  run(fallen, SECOND);
  assert.equal(fallen.parent.children.length, 0);
  const shut: Shown = fight('reckoner_reckoning');
  run(shut, SECOND);
  shut.world.grid = { ...shut.world.grid, ground: new Uint8Array(shut.world.grid.ground.length) };
  run(shut, SECOND);
  assert.equal(shut.parent.children.length, 0);
  run(shut, SECOND);
  assert.equal(shut.parent.children.length, 0);
});

void test('clearing takes the light away at once', (): void => {
  const shown: Shown = fight('reckoner_reckoning');
  run(shown, SECOND);
  shown.light.clear();
  assert.equal(shown.parent.children.length, 0);
});
