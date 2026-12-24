import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Color } from 'three';
import type { SkillDef } from '../../sim/content/types.ts';
import { offenceOf } from '../../sim/world/combat.ts';
import type { Actor, BurnState, MonsterState, World } from '../../sim/world/types.ts';
import { dummy, offset, shapeArena, SHAPE_CONTENT } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import type { BodyFlames } from './body-flames.ts';
import { BODY_FLAMES, bodySize, burnFierceness, burnLeft, burnsHot, createBodyFlames } from './body-flames.ts';
import type { Tongue } from './flame-tongues.ts';

const STEP: number = 1 / 60;
const LICKS: number = BODY_FLAMES.licks.desktop.length;

interface Watched {
  readonly flames: BodyFlames;
  readonly drawn: Tongue[];
  readonly sparks: number[];
  step(world: World, frames?: number): readonly Tongue[];
}

function watch(): Watched {
  const drawn: Tongue[] = [];
  const sparks: number[] = [];
  const flames: BodyFlames = createBodyFlames({ hold: (tongue: Readonly<Tongue>): void => void drawn.push({ ...tongue }) }, (_x: number, y: number, _z: number, _color: Color, count: number): void => void sparks.push(y, count), (): number => 0.5);
  return {
    flames,
    drawn,
    sparks,
    step(world: World, frames: number = 1): readonly Tongue[] {
      for (let frame: number = 0; frame < frames; frame += 1) {
        drawn.length = 0;
        flames.update(STEP, world);
      }
      return drawn;
    },
  };
}

function burning(world: World, id: string): SkillDef {
  const skill: SkillDef = must(world.content.skills.get(id) ?? SHAPE_CONTENT.skills.get(id), id);
  assert.ok(skill.burn !== null, id);
  return skill;
}

function light(world: World, target: Actor, skill: SkillDef, perTick: number = 1, ticks: number = 8): BurnState {
  const burn: BurnState = { source: skill.id, skill, offence: offenceOf(world.player), perTick, tickLeft: skill.burn?.tick ?? 0, ticksLeft: ticks };
  target.burn = burn;
  return burn;
}

function fireOf(world: World): SkillDef {
  const plain: SkillDef = must(world.content.skills.values().next().value, 'a skill');
  return { ...plain, id: 'test_flame', burn: { kind: 'fire', duration: 2, tick: 0.25, share: 0.1 } };
}

function venomOf(world: World): SkillDef {
  return { ...fireOf(world), id: 'test_venom', burn: { kind: 'venom', duration: 2, tick: 0.5, share: 0.1 } };
}

function ground(): { readonly world: World; readonly foe: MonsterState } {
  const world: World = shapeArena(['test_fork']);
  return { world, foe: dummy(world, offset(4, 0)) };
}

void test('any skill that sets a body on fire puts flames on it, and venom puts none', (): void => {
  const { world, foe } = ground();
  const watched: Watched = watch();
  light(world, foe, venomOf(world));
  assert.equal(watched.step(world, 5).length, 0);
  assert.equal(burnsHot(foe.burn), false);
  light(world, foe, fireOf(world));
  assert.equal(watched.step(world).length, LICKS);
  assert.equal(watched.flames.count, 1);
});

void test('the flames sit about the body between its feet and a little over its head', (): void => {
  const { world, foe } = ground();
  const watched: Watched = watch();
  light(world, foe, fireOf(world), 100, 40);
  const { height, radius } = bodySize(world.content, foe);
  for (const tongue of watched.step(world, 40)) {
    assert.ok(Math.hypot(tongue.x - foe.pos.x, tongue.z - foe.pos.z) <= radius);
    assert.ok(tongue.y >= 0 && tongue.y + tongue.height <= height * 1.6);
  }
});

void test('the flames follow the body and lean back as it runs', (): void => {
  const { world, foe } = ground();
  const watched: Watched = watch();
  light(world, foe, fireOf(world), 1, 40);
  const still: number = must(watched.step(world, 10)[0], 'a lick').x - foe.pos.x;
  let shown: readonly Tongue[] = [];
  for (let frame: number = 0; frame < 20; frame += 1) {
    foe.pos.x += 5 * STEP;
    shown = watched.step(world);
  }
  const lick: Tongue = must(shown[0], 'a lick');
  assert.ok(Math.abs(lick.x - foe.pos.x - still) < 1e-9);
  assert.ok(lick.leanX < 0 && lick.leanX >= -BODY_FLAMES.leanMost * lick.height - 1e-9);
  foe.pos.x += 9;
  const before: number = lick.leanX;
  assert.ok(must(watched.step(world)[0], 'a lick').leanX > before);
});

void test('the flames ease in, burn down as the burn runs out and are gone soon after it ends', (): void => {
  const { world, foe } = ground();
  const watched: Watched = watch();
  const burn: BurnState = light(world, foe, fireOf(world));
  const first: number = must(watched.step(world)[0], 'a lick').level;
  assert.ok(first > 0 && first < 0.3);
  const full: number = must(watched.step(world, 40)[0], 'a lick').level;
  assert.ok(full > 0.95);
  burn.ticksLeft = 1;
  burn.tickLeft = 0.1;
  assert.ok(must(watched.step(world, 30)[0], 'a lick').level < full * 0.5);
  foe.burn = null;
  assert.ok(watched.step(world).length > 0);
  watched.step(world, 120);
  assert.equal(watched.flames.count, 0);
  assert.equal(watched.drawn.length, 0);
});

void test('a fierce burn stands taller and hotter than a faint one', (): void => {
  const faint = ground();
  const fierce = ground();
  const few: Watched = watch();
  const many: Watched = watch();
  light(faint.world, faint.foe, fireOf(faint.world), 1);
  light(fierce.world, fierce.foe, fireOf(fierce.world), fierce.foe.maxLife);
  const small: Tongue = { ...must(few.step(faint.world, 60)[0], 'a lick') };
  const tall: Tongue = { ...must(many.step(fierce.world, 60)[0], 'a lick') };
  assert.ok(tall.height > small.height * 1.3);
  assert.ok(tall.heat > small.heat);
  assert.equal(burnFierceness(must(fierce.foe.burn, 'burn'), fierce.foe.maxLife), 1);
});

void test('what is left of a burn counts the tick under way and the ones after it', (): void => {
  const { world, foe } = ground();
  const burn: BurnState = light(world, foe, fireOf(world), 1, 4);
  assert.equal(burnLeft(burn), 1);
  burn.tickLeft = 0.1;
  assert.ok(Math.abs(burnLeft(burn) - 0.85) < 1e-9);
  burn.ticksLeft = 0;
  assert.equal(burnLeft(burn), 0);
});

void test('a body that dies lets its flames die down, and a whole crowd keeps within the cap', (): void => {
  const world: World = shapeArena(['test_fork']);
  const watched: Watched = watch();
  const crowd: MonsterState[] = Array.from({ length: BODY_FLAMES.most.desktop + 8 }, (_: unknown, index: number): MonsterState => dummy(world, offset(index % 8, Math.floor(index / 8))));
  for (const foe of crowd) light(world, foe, fireOf(world));
  assert.equal(watched.step(world).length, BODY_FLAMES.most.desktop * LICKS);
  for (const foe of crowd) {
    foe.alive = false;
    foe.burn = null;
  }
  watched.step(world, 150);
  assert.equal(watched.flames.count, 0);
});

void test('a burning body throws a few embers from its own height', (): void => {
  const { world, foe } = ground();
  const watched: Watched = watch();
  light(world, foe, fireOf(world), 1, 40);
  watched.step(world, 60);
  const { height, lift } = bodySize(world.content, foe);
  assert.ok(watched.sparks.length >= 8 && watched.sparks.length <= 16);
  for (let index: number = 0; index < watched.sparks.length; index += 2) assert.ok((watched.sparks[index] ?? 0) > lift && (watched.sparks[index] ?? 0) < lift + height);
});

void test('every burning skill of the game draws flames of its own colour, the one venom excepted', (): void => {
  const { world, foe } = ground();
  const cold: string[] = [];
  for (const skill of SHAPE_CONTENT.skills.values()) {
    if (skill.burn === null) continue;
    light(world, foe, burning(world, skill.id));
    if (!burnsHot(foe.burn)) cold.push(skill.id);
  }
  assert.ok(cold.every((id: string): boolean => SHAPE_CONTENT.skills.get(id)?.burn?.kind === 'venom'));
});
