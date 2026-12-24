import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arena, ARENA_CONTENT, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import type { BossPhase, SkillDef } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { placeArea } from './areas.ts';
import { stepBosses } from './boss.ts';
import type { Offence } from './combat.ts';
import { applyHit, offenceOf } from './combat.ts';
import { placeHazard } from './hazards.ts';
import { spawnMonster } from './spawn.ts';
import { stepWorld } from './step.ts';
import type { MonsterState, ProjectileState, World, WorldEvent } from './types.ts';

const DT: number = 1 / 60;
const AT: Vec2 = { x: 14, z: 14 };
const HERO: Vec2 = { x: 16, z: 14 };
const NEAR: Vec2 = { x: 14, z: 17 };
const SECONDS: number = 60;
const HARDY: number = 1e6;
const OTHER_PACK: number = 77;

interface Fight {
  readonly world: World;
  readonly boss: MonsterState;
}

function skillOf(id: string): SkillDef {
  return must(ARENA_CONTENT.skills.get(id), id);
}

function fight(id: string = 'timekeeper_reclaimer'): Fight {
  const world: World = arena(7);
  const boss: MonsterState = place(world, id, AT);
  world.player.pos = { ...HERO };
  world.player.stats.maxLife = HARDY;
  world.player.life = HARDY;
  return { world, boss };
}

function soldier({ world, boss }: Fight, summonerId: number | null, at: Vec2): MonsterState {
  const packId: number = summonerId === null ? OTHER_PACK : boss.packId;
  const monster: MonsterState = spawnMonster(world, must(ARENA_CONTENT.monsters.get('timekeeper_rank'), 'soldier'), packId, at, { summonerId, scatter: 0, revived: false, level: boss.level });
  monster.spawnTime = 0;
  monster.aggro = true;
  world.events = [];
  return monster;
}

function threaten(world: World, offence: Offence): void {
  const shot: ProjectileState = { id: world.nextId, ownerId: offence.sourceId, from: { ...AT }, ...offence, skill: skillOf('ledger_line'), pos: { ...AT }, direction: { x: 1, z: 0 }, distanceLeft: 9, pierceLeft: 0, hitIds: [], echo: false };
  world.nextId += 1;
  world.projectiles.push(shot);
  world.shots.push({ timeLeft: 0.3, projectile: { ...shot, id: world.nextId, hitIds: [] } });
  world.nextId += 1;
  world.echoes.push({ ownerId: offence.sourceId, ...offence, skill: skillOf('ledger_hour'), origin: { ...AT }, direction: { x: 1, z: 0 }, target: null, follows: false, timeLeft: 0.5 });
  placeHazard(world, offence, skillOf('test_mark'), HERO);
  placeArea(world, offence, skillOf('storm_fence_segment'), HERO);
}

function fell({ world, boss }: Fight): readonly WorldEvent[] {
  world.events = [];
  boss.life = 1;
  applyHit(world, { ...offenceOf(world.player), damageMin: HARDY, damageMax: HARDY }, boss, skillOf('cleave'), { x: -1, z: 0 });
  assert.equal(boss.alive, false);
  stepBosses(world);
  return [...world.events];
}

function harmAfter(world: World, sourceId: number, frames: number): number {
  let harm: number = 0;
  for (let frame: number = 0; frame < frames; frame += 1) {
    for (const event of stepWorld(world, [], DT)) if (event.type === 'damage' && event.sourceId === sourceId && event.targetId === world.player.id) harm += 1;
  }
  return harm;
}

function deaths(events: readonly WorldEvent[], id: number): number {
  return events.filter((event: WorldEvent): boolean => event.type === 'death' && event.actorId === id).length;
}

function xpOf(events: readonly WorldEvent[]): readonly number[] {
  return events.flatMap((event: WorldEvent): number[] => (event.type === 'xp' ? [event.amount] : []));
}

void test('the echo, mark, shots and ground a boss has sent out hurt the hero while he lives, and end with him', (): void => {
  const living: Fight = fight();
  living.boss.spawnTime = 100;
  threaten(living.world, offenceOf(living.boss));
  assert.ok(harmAfter(living.world, living.boss.id, SECONDS * 3) >= 3);
  const over: Fight = fight();
  threaten(over.world, offenceOf(over.boss));
  const events: readonly WorldEvent[] = fell(over);
  const { world, boss } = over;
  assert.deepEqual([world.echoes.length, world.hazards.length, world.projectiles.length, world.shots.length, world.areas.length], [0, 0, 0, 0, 0]);
  assert.equal(events.filter((event: WorldEvent): boolean => event.type === 'projectile_end' && !event.hit).length, 1);
  assert.equal(events.filter((event: WorldEvent): boolean => event.type === 'area' && event.stage === 'end').length, 1);
  assert.equal(harmAfter(world, boss.id, SECONDS * 3), 0);
});

void test('those a boss called fall with him and pay the hero once, and a stranger keeps fighting', (): void => {
  const over: Fight = fight();
  const { world, boss } = over;
  const called: readonly MonsterState[] = [soldier(over, boss.id, NEAR), soldier(over, boss.id, { x: 11, z: 14 })];
  const stranger: MonsterState = soldier(over, null, { x: 14, z: 11 });
  threaten(world, offenceOf(stranger));
  const kills: number = world.player.kills;
  const events: readonly WorldEvent[] = fell(over);
  assert.deepEqual(called.map((monster: MonsterState): boolean => monster.alive), [false, false]);
  assert.equal(world.player.kills, kills + 3);
  for (const monster of called) assert.equal(deaths(events, monster.id), 1);
  assert.ok(called.every((monster: MonsterState): boolean => monster.credited.includes(world.player.id)));
  assert.equal(stranger.alive, true);
  assert.deepEqual([world.echoes.length, world.hazards.length, world.projectiles.length, world.areas.length], [1, 1, 1, 1]);
  const xp: number = world.player.xp;
  const level: number = world.player.level;
  stranger.spawnTime = 100;
  stepWorld(world, [], DT);
  assert.deepEqual([world.player.kills, world.player.xp, world.player.level], [kills + 3, xp, level]);
});

void test('a fallen helper pays the xp the hero would get by hunting it down afterwards', (): void => {
  const falls: Fight = fight();
  soldier(falls, falls.boss.id, NEAR);
  const together: readonly number[] = xpOf(fell(falls));
  const hunt: Fight = fight();
  const left: MonsterState = soldier(hunt, null, NEAR);
  const boss: readonly number[] = xpOf(fell(hunt));
  hunt.world.events = [];
  applyHit(hunt.world, { ...offenceOf(hunt.world.player), damageMin: HARDY, damageMax: HARDY }, left, skillOf('cleave'), { x: 0, z: 1 });
  assert.equal(together.length, boss.length + 1);
  assert.deepEqual(together, [...boss, ...xpOf(hunt.world.events)]);
});

void test('a Warden of the Descent keeps its own ending, and a boss keeps the burst that belongs to his death', (): void => {
  const warden: Fight = fight();
  warden.world.runTrial = { zone: warden.world.zone.id, depth: 1, progress: 0, goal: 1, wardenId: warden.boss.id, wardenName: null, cleared: false };
  const clock: MonsterState = soldier(warden, warden.boss.id, NEAR);
  threaten(warden.world, offenceOf(warden.boss));
  fell(warden);
  assert.equal(clock.alive, true);
  assert.equal(warden.world.hazards.length, 1);
  const stone: Fight = fight('sluice_warden');
  placeHazard(stone.world, offenceOf(stone.boss), skillOf(must(stone.boss.def.deathSkill, 'death skill')), AT);
  fell(stone);
  assert.equal(stone.world.hazards.length, 1);
});

void test('no boss uses his death skill during the fight, so a mark that outlives him is always the one he leaves on purpose', (): void => {
  for (const { id, boss, deathSkill } of ARENA_CONTENT.monsters.values()) {
    if (boss === null || deathSkill === null) continue;
    assert.ok(!boss.phases.some((phase: BossPhase): boolean => phase.opener === deathSkill || phase.measure.includes(deathSkill) || phase.skills.some((option): boolean => option.skill === deathSkill)), id);
  }
});
