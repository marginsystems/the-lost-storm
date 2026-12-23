import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arena, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import type { WardenKind } from '../content/run-table-types.ts';
import type { SkillDef } from '../content/types.ts';
import { stepWardenKind } from './warden-attack.ts';
import { wardenKindOf } from './warden-kind.ts';
import type { MonsterState, World } from './types.ts';

interface Duel {
  readonly world: World;
  readonly warden: MonsterState;
  readonly kind: WardenKind;
}

function duel(depth: number, base: string = 'thunder_horn', gap: number = 2): Duel {
  const world: World = arena(42);
  const ground: string = must(world.content.runTable.levels[0], 'ground');
  world.zone = { ...world.zone, id: ground };
  world.run.active = { zone: ground, depth, pins: [] };
  const warden: MonsterState = place(world, base, { x: world.player.pos.x + gap, z: world.player.pos.z });
  warden.spawnTime = 0;
  warden.aggro = true;
  world.runTrial = { zone: ground, depth, progress: 1, goal: 1, wardenId: warden.id, wardenName: warden.def.name, cleared: false };
  return { world, warden, kind: must(wardenKindOf(world, warden), 'kind') };
}

function started(world: World): string | null {
  world.events = [];
  stepWardenKind(world);
  const event = world.events.find((entry): boolean => entry.type === 'skill_start');
  return event?.type === 'skill_start' ? event.skill.id : null;
}

void test('each kind warns with its own attacks in turn, never before its first wait is over', (): void => {
  for (let depth: number = 1; depth <= 6; depth += 1) {
    const { world, warden, kind } = duel(depth);
    assert.equal(started(world), null);
    const seen: string[] = [];
    for (const _ of kind.attacks) {
      world.time = must(world.runTrial?.nextAttack, 'next');
      seen.push(must(started(world), kind.id));
      assert.ok(must(warden.action, 'action').windup >= 0.7);
      assert.equal(started(world), null);
      warden.action = null;
      assert.equal(started(world), null);
    }
    assert.deepEqual(seen, kind.attacks);
  }
});

void test('the big attack comes once, at half life, and a longer warning comes with it', (): void => {
  for (let depth: number = 1; depth <= 6; depth += 1) {
    const { world, warden, kind } = duel(depth);
    warden.life = Math.ceil(warden.maxLife * kind.big.below) + 1;
    assert.equal(started(world), null);
    warden.life = Math.floor(warden.maxLife * kind.big.below);
    assert.equal(started(world), kind.big.skill);
    assert.ok(must(warden.action, 'action').windup >= 2);
    warden.action = null;
    assert.equal(started(world), null);
  }
});

void test('a stunned or busy Warden waits, and an attack that cannot reach is passed over', (): void => {
  const { world, warden } = duel(1);
  stepWardenKind(world);
  world.time = must(world.runTrial?.nextAttack, 'next');
  warden.tempo = 0;
  warden.tempoTime = 1;
  assert.equal(started(world), null);
  warden.tempo = 1;
  warden.tempoTime = 0;
  assert.notEqual(started(world), null);
  const far: Duel = duel(1, 'thunder_horn', 8);
  const near: SkillDef[] = far.kind.attacks.flatMap((id: string): SkillDef[] => {
    const skill: SkillDef | undefined = far.world.content.skills.get(id);
    return skill !== undefined && skill.engageRange >= 8 ? [skill] : [];
  });
  stepWardenKind(far.world);
  for (let turn: number = 0; turn < 3; turn += 1) {
    far.world.time = must(far.world.runTrial?.nextAttack, 'next');
    const skill: string = must(started(far.world), 'attack');
    assert.ok(near.some((entry: SkillDef): boolean => entry.id === skill), skill);
    far.warden.action = null;
  }
});

void test('a turn passed over for its range comes first once it reaches again', (): void => {
  const { world, warden, kind } = duel(6);
  const [far, near] = kind.attacks.map((id: string): SkillDef => must(world.content.skills.get(id), id));
  assert.ok(must(far, 'far').engageRange > 7 && must(near, 'near').engageRange < 7);
  stepWardenKind(world);
  const seen: string[] = [2, 7, 7, 2, 2].map((gap: number): string => {
    warden.pos = { x: world.player.pos.x + gap, z: warden.pos.z };
    world.time = must(world.runTrial?.nextAttack, 'next');
    const skill: string = must(started(world), 'attack');
    warden.action = null;
    return skill;
  });
  assert.deepEqual(seen, [far?.id, far?.id, far?.id, near?.id, far?.id]);
});

void test('the big attack waits until its target is within its range', (): void => {
  const { world, warden, kind } = duel(1);
  const big: SkillDef = must(world.content.skills.get(kind.big.skill), 'big');
  const short: Map<string, SkillDef> = new Map<string, SkillDef>(world.content.skills);
  short.set(big.id, { ...big, engageRange: 4 });
  Object.assign(world, { content: { ...world.content, skills: short } });
  warden.life = warden.maxLife * kind.big.below;
  warden.pos = { x: world.player.pos.x + 6, z: world.player.pos.z };
  assert.equal(started(world), null);
  assert.notEqual(world.runTrial?.bigSpent, true);
  warden.pos = { x: world.player.pos.x + 3, z: world.player.pos.z };
  assert.equal(started(world), big.id);
});

void test('a big attack that could not start is kept for the next step', (): void => {
  const { world, warden, kind } = duel(1);
  const big: SkillDef = must(world.content.skills.get(kind.big.skill), 'big');
  const refused: SkillDef = { ...big, trail: { skill: 'smouldering_wake', every: 1, limit: 0, stopAtLimit: true, from: 'feet', range: 1, span: 0 } };
  const known: Map<string, SkillDef> = new Map<string, SkillDef>(world.content.skills);
  warden.life = warden.maxLife * kind.big.below;
  known.set(big.id, refused);
  const barred: World = Object.assign(world, { content: { ...world.content, skills: known } });
  assert.equal(started(barred), null);
  assert.notEqual(barred.runTrial?.bigSpent, true);
  known.set(big.id, big);
  assert.equal(started(barred), big.id);
  assert.equal(barred.runTrial?.bigSpent, true);
});

void test('a body without the attack\'s own motion plays the motion it has', (): void => {
  for (const base of ['wolf', 'cave_serpent', 'thunder_horn', 'mended']) {
    const { world, warden, kind } = duel(2, base);
    warden.life = warden.maxLife * kind.big.below;
    stepWardenKind(world);
    const animation: string = must(warden.action, 'action').skill.animation;
    assert.ok(world.content.rigs.get(warden.def.rig)?.clips.actions[animation] !== undefined, `${base} ${animation}`);
  }
});

void test('a Warden with no run, or one already beaten, makes no attack of a kind', (): void => {
  const { world, warden } = duel(1);
  stepWardenKind(world);
  world.time += 60;
  must(world.runTrial, 'trial').cleared = true;
  assert.equal(started(world), null);
  must(world.runTrial, 'trial').cleared = false;
  world.run.active = null;
  assert.equal(started(world), null);
  assert.equal(warden.action, null);
});
