import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { Color, Group, Mesh, ShaderMaterial } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { MONSTER_FINISHES } from '../../sim/content/encounter-looks.ts';
import type { BossDef, Content, SkillDef } from '../../sim/content/types.ts';
import type { Vec2 } from '../../sim/math.ts';
import { facingOf } from '../../sim/math.ts';
import { startSkill, stepAction, stepEchoes } from '../../sim/world/skills.ts';
import type { MonsterState, World, WorldEvent } from '../../sim/world/types.ts';
import { arena, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import type { Telegraphs } from './telegraphs.ts';
import { createTelegraphs } from './telegraphs.ts';

const DT: number = 1 / 60;
const NEARLY: number = 0.95;
const HAIR: number = 0.02;
const LONGEST: number = 10;
const AHEAD: Vec2 = { x: 1, z: 0 };
const LEAP_AIM: Vec2 = { x: 6, z: 0 };
const LEAPT: number = 3;
const FIRST_BOSSES: readonly string[] = ['timekeeper_gatekeeper', 'unfinished_colossus', 'stormcaller_rival', 'sundercoil', 'timekeeper_reclaimer', 'ledger_keeper'];
const content: Content = loadContent();

function reachOf({ delivery }: SkillDef): number | null {
  if (delivery.type === 'nova') return delivery.radius;
  return delivery.type === 'arc' ? delivery.reach : null;
}

function blowsOf(id: string): readonly SkillDef[] {
  const boss: BossDef = must(content.monsters.get(id)?.boss, id);
  const ids: Set<string> = new Set<string>();
  for (const phase of boss.phases) {
    if (phase.opener !== null) ids.add(phase.opener);
    for (const skillId of phase.measure) ids.add(skillId);
    for (const option of phase.skills) ids.add(option.skill);
  }
  return [...ids].map((skillId: string): SkillDef => must(content.skills.get(skillId), skillId)).filter((skill: SkillDef): boolean => reachOf(skill) !== null);
}

function uniform(light: Object3D | undefined, name: string): number {
  assert.ok(light instanceof Mesh && light.material instanceof ShaderMaterial);
  const value: unknown = light.material.uniforms[name]?.value;
  assert.ok(typeof value === 'number', name);
  return value;
}

interface Seen {
  readonly drawn: number;
  readonly front: number;
  readonly hit: boolean;
  readonly echoFront: number | null;
}

function harmed(world: World, boss: MonsterState): boolean {
  return world.events.some((event: WorldEvent): boolean => event.type === 'damage' && event.sourceId === boss.id && event.targetId === world.player.id);
}

function cast(id: string, skill: SkillDef, beyond: number): Seen {
  const world: World = arena(5, content);
  const boss: MonsterState = place(world, id, { x: 14, z: 14 });
  const reach: number = must(reachOf(skill), 'reach') + world.player.radius;
  world.player.pos = { x: boss.pos.x + 1.5, z: boss.pos.z };
  boss.facing = facingOf(AHEAD);
  startSkill(world, boss, skill, skill.leap === null ? AHEAD : LEAP_AIM);
  const from: number = boss.pos.x;
  const lands: Vec2 = skill.leap === null ? { ...boss.pos } : { ...must(boss.action?.target, 'landing') };
  const parent: Group = new Group();
  const tells: Telegraphs = createTelegraphs(parent, new Color());
  tells.start(boss.id, 'actor', lands, AHEAD, skill, must(boss.action, 'action').windup, new Color(), 0, world);
  const warning: Object3D = must(parent.children[0], 'warning');
  const [edge, clock] = warning.children;
  let front: number = 0;
  for (let time: number = 0; time < LONGEST && boss.action?.phase === 'windup'; time += DT) {
    tells.update(DT, world);
    front = uniform(clock, 'uFront');
    world.player.pos = { x: lands.x + reach + beyond, z: lands.z };
    stepAction(world, boss, DT);
  }
  const hit: boolean = harmed(world, boss);
  if (skill.leap !== null) assert.ok(boss.pos.x - from >= LEAPT, `${skill.id}: leapt ${boss.pos.x - from}`);
  assert.deepEqual([warning.position.x, warning.position.z], [boss.pos.x, boss.pos.z], `${skill.id}: warning lies where the blow lands`);
  const drawn: number = uniform(edge, 'uRadius');
  assert.equal(uniform(clock, 'uRadius'), drawn);
  if (skill.echo <= 0) return { drawn, front, hit, echoFront: null };
  let echoFront: number = 0;
  while (world.echoes.length > 0) {
    tells.update(DT, world);
    const shape: Object3D = must(parent.children.at(-1), 'echo');
    assert.equal(uniform(shape.children[0], 'uRadius'), drawn);
    echoFront = uniform(shape.children[1], 'uFront');
    stepEchoes(world, DT);
  }
  return { drawn, front, hit, echoFront };
}

void test('every boss a player meets up to level 30 has a warning of its own', (): void => {
  for (const id of FIRST_BOSSES) {
    assert.ok(MONSTER_FINISHES.has(id), id);
    assert.ok(blowsOf(id).length >= 2, id);
  }
});

for (const id of FIRST_BOSSES) {
  void test(`${id}: the drawn edge of every ring and fan is the reach of the hit, and the front arrives with the blow`, (): void => {
    for (const skill of blowsOf(id)) {
      const inside: Seen = cast(id, skill, -HAIR);
      const outside: Seen = cast(id, skill, HAIR);
      assert.equal(inside.drawn, must(reachOf(skill), 'reach') + 0.5, skill.id);
      assert.ok(inside.front >= NEARLY && inside.front <= 1, `${skill.id}: front at ${inside.front}`);
      if (inside.echoFront !== null) assert.ok(inside.echoFront >= NEARLY, `${skill.id}: echo front at ${inside.echoFront}`);
      assert.deepEqual([inside.hit, outside.hit], [true, false], skill.id);
    }
  });
}

void test('the shots of the other bosses keep their warning, and the timekeepers keep theirs', (): void => {
  const world: World = arena(5, content);
  const widthOf = (id: string, skillId: string): number => {
    const boss: MonsterState = place(world, id, { x: 14, z: 14 });
    const skill: SkillDef = must(content.skills.get(skillId), skillId);
    const parent: Group = new Group();
    createTelegraphs(parent).start(boss.id, 'actor', boss.pos, AHEAD, skill, skill.windup, new Color(), 0, world);
    return uniform(must(parent.children[0], 'warning').children[0], 'uRadius');
  };
  assert.equal(widthOf('unfinished_colossus', 'colossus_stone'), 0.7);
  assert.equal(widthOf('stormcaller_rival', 'rival_bolt'), 0.45);
  assert.equal(widthOf('ledger_keeper', 'ledger_line'), 0.6);
  assert.equal(widthOf('timekeeper_gatekeeper', 'keeper_bind'), 0.9);
});
