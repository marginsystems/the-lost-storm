import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dummy, offset, run, SHAPE_DT, shapeArena, shapeSkill } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import type { AreaDelivery } from '../content/shape-types.ts';
import type { SkillDef } from '../content/types.ts';
import { distance } from '../math.ts';
import type { Vec2 } from '../math.ts';
import { areaReach } from './areas.ts';
import { stepWorld } from './step.ts';
import type { AreaState, MonsterState, World } from './types.ts';

const INFERNO: SkillDef = shapeSkill('inferno');
const FIRE: AreaDelivery = must(INFERNO.delivery.type === 'area' ? INFERNO.delivery : undefined, 'area');
const STOKE = must(FIRE.stoke ?? undefined, 'stoke');
const FULL: number = (STOKE.max / STOKE.perPulse) * FIRE.pulse;

function caster(): World {
  const world: World = shapeArena(['inferno', 'banked_fire']);
  world.player.stats = { ...world.player.stats, maxMana: 1000, manaRegen: 0 };
  world.player.mana = 1000;
  return world;
}

function cast(world: World, slot: number): void {
  stepWorld(world, [{ type: 'skill', slot, aim: offset(3, 0), targetId: null }], SHAPE_DT);
}

function infernos(world: World): AreaState[] {
  return world.areas.filter((area: AreaState): boolean => area.skill.id === INFERNO.id);
}

void test('Inferno is one press with a cooldown, never a hold', (): void => {
  assert.equal(INFERNO.press, null);
  assert.equal(FIRE.hold, undefined);
  assert.equal(FIRE.anchor, 'caster');
  assert.ok(FIRE.duration >= 3 && FIRE.duration <= 8, `${FIRE.duration}`);
  assert.ok(INFERNO.cooldown > FIRE.duration, `${INFERNO.cooldown}`);
  assert.ok(STOKE.grow > 0 && FULL < FIRE.duration, `${FULL}`);
});

void test('one press lights one fire that follows the hero at full speed and goes out on its own', (): void => {
  const world: World = caster();
  cast(world, 0);
  run(world, INFERNO.windup + INFERNO.recovery + 0.1);
  const fire: AreaState = must(infernos(world)[0], 'the fire');
  assert.equal(world.player.action, null);
  const from: Vec2 = { x: world.player.pos.x, z: world.player.pos.z };
  const facing: number = world.player.facing;
  run(world, 1.5, [{ type: 'move', held: true, dest: offset(-9, 0) }]);
  const walked: number = distance(from, world.player.pos);
  const control: World = caster();
  control.player.facing = facing;
  run(control, 1.5, [{ type: 'move', held: true, dest: offset(-9, 0) }]);
  assert.ok(walked > 0 && Math.abs(distance(from, control.player.pos) - walked) < 1e-6, `${walked}`);
  assert.ok(distance(fire.pos, world.player.pos) < 1e-9);
  run(world, FIRE.duration);
  assert.equal(infernos(world).length, 0);
});

void test('another skill can be cast while the fire burns', (): void => {
  const world: World = caster();
  cast(world, 0);
  run(world, INFERNO.windup + INFERNO.recovery + 0.1);
  cast(world, 1);
  run(world, 0.6);
  assert.equal(infernos(world).length, 1);
  assert.ok(world.areas.some((area: AreaState): boolean => area.skill.id === 'banked_fire'), 'Banked Fire was cast beside it');
});

void test('the fire widens and strikes harder once it is hot', (): void => {
  const world: World = caster();
  world.player.stats = { ...world.player.stats, damageMin: 100, damageMax: 100, critChance: 0 };
  const foe: MonsterState = dummy(world, offset(1.5, 0));
  cast(world, 0);
  run(world, INFERNO.windup + 0.05);
  const catching: number = foe.maxLife - foe.life;
  const early: number = areaReach(must(infernos(world)[0], 'the fire'), FIRE);
  run(world, FULL);
  foe.life = foe.maxLife;
  run(world, FIRE.pulse * 0.99);
  const hot: number = foe.maxLife - foe.life;
  assert.ok(catching > 0, 'the opening pulse hit');
  assert.ok(hot > catching * 1.6, `${hot} against ${catching}`);
  assert.ok(areaReach(must(infernos(world)[0], 'the fire'), FIRE) > early * 1.3);
});

void test('a second press waits for the cooldown', (): void => {
  const world: World = caster();
  cast(world, 0);
  run(world, FIRE.duration * 0.5);
  cast(world, 0);
  run(world, 0.5);
  assert.equal(infernos(world).length, 1);
  run(world, INFERNO.cooldown);
  cast(world, 0);
  run(world, INFERNO.windup + 0.1);
  assert.equal(infernos(world).length, 1);
});
