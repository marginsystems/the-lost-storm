import { stepMonster } from './monsters.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARENA_CENTRE, ARENA_CONTENT, arena, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import type { RecoveryDef } from '../content/combat-types.ts';
import type { SkillDef } from '../content/types.ts';
import { applyHit, offenceOf } from './combat.ts';
import { stepWorld } from './step.ts';
import { stunMonster, stunned } from './stun.ts';
import type { MonsterState, World } from './types.ts';

const DT: number = 1 / 60;
const RECOVERY: RecoveryDef = ARENA_CONTENT.world.recovery;
const claw: SkillDef = must(ARENA_CONTENT.skills.get('mended_rhythm'), 'claw');
const AT = { x: ARENA_CENTRE.x, z: ARENA_CENTRE.z + 3 } as const;

function windingUp(monster: MonsterState): void {
  monster.action = { skill: claw, phase: 'windup', timeLeft: 0.5, windup: 1, recovery: 1, direction: { x: 0, z: -1 }, target: null, travelSpeed: 0, travelLeft: 0, slot: null, elapsed: 0.5, goal: null, turned: 0 , steeredAt: 0};
}

function stepFor(world: World, seconds: number): void {
  for (let elapsed: number = 0; elapsed < seconds; elapsed += DT) stepWorld(world, [], DT);
}

void test('bosses keep shared buildup between hits, count down the break in real time and resist repeat control', (): void => {
  const world = arena(5);
  const boss = place(world, 'unfinished_colossus', AT);
  windingUp(boss);
  const skill = { ...claw, stun: 10 };
  const strike = (sourceId: number): void => {
    applyHit(world, { ...offenceOf(world.player), sourceId }, boss, skill, { x: 0, z: 1 });
  };
  strike(world.player.id);
  assert.equal(boss.recovery.buildup, RECOVERY.maxGain);
  assert.equal(boss.action?.phase, 'windup');
  strike(999);
  assert.equal(boss.recovery.buildup, 0);
  assert.equal(stunned(boss), true);
  strike(world.player.id);
  assert.equal(boss.recovery.buildup, 0);
  assert.equal(boss.action, null);
  assert.equal(boss.tempoTime, 3);
  assert.equal(world.events.filter((event): boolean => event.type === 'stun').length, 1);
  assert.equal(world.events.filter((event): boolean => event.type === 'skill_interrupt').length, 1);
  stepMonster(world, boss, 1, 3);
  assert.equal(stunned(boss), false);
  stunMonster(world, boss, 1);
  assert.equal(boss.recovery.buildup, 0);
  stepFor(world, RECOVERY.stunRest + DT);
  stunMonster(world, boss, 1);
  assert.equal(boss.recovery.buildup, RECOVERY.stunBoss * RECOVERY.resistantGain);
  const earned = boss.recovery.buildup;
  stepFor(world, RECOVERY.breakRest);
  assert.equal(boss.recovery.buildup, earned);
});

void test('long holds are capped and cannot refresh with a second skill', (): void => {
  const world = arena(6);
  const monster = place(world, 'test_shambler', AT);
  const hit = (skill: SkillDef): void => {
    applyHit(world, offenceOf(world.player), monster, skill, { x: 0, z: 1 });
  };
  hit({ ...claw, hold: 8 });
  assert.equal(monster.tempoTime, RECOVERY.stunCap);
  stepFor(world, 0.5);
  const remaining = monster.tempoTime;
  hit({ ...claw, stun: 8 });
  assert.equal(monster.tempoTime, remaining);
  assert.equal(world.events.some((event): boolean => event.type === 'damage' && event.staggered === true), false);
});

void test('Millrace pushes a stunned enemy once and cannot chain the push during recovery', (): void => {
  const world = arena(7);
  const monster = place(world, 'test_shambler', AT);
  monster.maxLife = monster.life = 10000;
  const wave = must(world.content.skills.get('millrace'), 'Millrace');
  const strike = (): void => {
    applyHit(world, offenceOf(world.player), monster, wave, { x: 0, z: 1 });
  };
  windingUp(monster);
  strike();
  assert.equal(stunned(monster), true);
  assert.equal(monster.interrupts, 1);
  assert.ok(monster.stagger > 0);
  const push = monster.knock.z;
  assert.ok(push > 0);
  strike();
  assert.equal(monster.alive, true);
  assert.equal(monster.knock.z, push);
  assert.equal(monster.interrupts, 1);
});
