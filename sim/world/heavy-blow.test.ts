import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arena, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { BossPhase, Content, MonsterDef, SkillDef } from '../content/types.ts';
import type { HeavyBlow } from './heavy-blow.ts';
import { heavyBlowOf, heavyRadius } from './heavy-blow.ts';
import { startSkill, stepAction } from './skills.ts';
import type { MonsterState, World } from './types.ts';

const EDGE: number = 0.01;
const STEP: number = 0.05;
const content: Content = loadContent();
const boss: MonsterDef = must(content.monsters.get('timekeeper_gatekeeper'), 'gatekeeper');
const reckoning: SkillDef = must(content.skills.get('reckoner_reckoning'), 'reckoning');

interface Gathering {
  readonly world: World;
  readonly monster: MonsterState;
}

function gathering(skill: SkillDef, gap: number): Gathering {
  const world: World = arena(7, content);
  const monster: MonsterState = place(world, boss.id, { x: 14, z: 14 });
  world.player.pos = { x: monster.pos.x + gap, z: monster.pos.z };
  startSkill(world, monster, skill, { x: 0, z: 1 });
  return { world, monster };
}

function landedOn(skill: SkillDef, gap: number): boolean {
  const { world, monster } = gathering(skill, gap);
  while (monster.action?.phase === 'windup') stepAction(world, monster, STEP);
  return world.events.some((event): boolean => event.type === 'damage' && event.targetId === world.player.id);
}

void test('the warning says the hero is reached exactly where the blow really hits', (): void => {
  const radius: number = must(heavyRadius(reckoning), 'ring') + arena(7, content).player.radius;
  for (const gap of [1, radius - EDGE, radius + EDGE]) {
    const { world, monster } = gathering(reckoning, gap);
    const blow: HeavyBlow = must(heavyBlowOf(world, monster), 'heavy blow');
    assert.equal(blow.reached, gap < radius, `${gap} m`);
    assert.equal(landedOn(reckoning, gap), blow.reached, `${gap} m`);
  }
});

void test('the warning counts the whole windup and ends when the blow lands', (): void => {
  const { world, monster } = gathering(reckoning, 3);
  const seen: number[] = [];
  while (monster.action?.phase === 'windup') {
    seen.push(must(heavyBlowOf(world, monster), 'heavy blow').progress);
    stepAction(world, monster, STEP);
  }
  assert.equal(seen[0], 0);
  assert.ok(must(seen.at(-1), 'last') > 1 - (2 * STEP) / reckoning.windup);
  assert.deepEqual(seen, seen.toSorted((a: number, b: number): number => a - b));
  assert.equal(heavyBlowOf(world, monster), null);
});

void test('a small ring, a dead boss, a dead hero and a Warden of the Descent give no warning', (): void => {
  const small: Gathering = gathering(must(content.skills.get('gate_ring'), 'gate ring'), 3);
  assert.equal(heavyBlowOf(small.world, small.monster), null);
  const { world, monster } = gathering(reckoning, 3);
  assert.notEqual(heavyBlowOf(world, monster), null);
  world.player.alive = false;
  assert.equal(heavyBlowOf(world, monster), null);
  world.player.alive = true;
  world.runTrial = { zone: world.zone.id, depth: 1, progress: 0, goal: 1, wardenId: monster.id, wardenName: null, cleared: false };
  assert.equal(heavyBlowOf(world, monster), null);
  world.runTrial = null;
  monster.alive = false;
  assert.equal(heavyBlowOf(world, monster), null);
});

void test('every blow a boss opens a phase with that takes a share of life is one the warning knows', (): void => {
  const openers: readonly SkillDef[] = [...content.monsters.values()].flatMap((def: MonsterDef): readonly BossPhase[] => def.boss?.phases ?? []).flatMap((phase: BossPhase): readonly SkillDef[] => (phase.opener === null ? [] : [must(content.skills.get(phase.opener), phase.opener)]));
  assert.ok(openers.includes(reckoning));
  for (const opener of openers) if (opener.lifeStrike > 0) assert.notEqual(heavyRadius(opener), null, opener.id);
});
