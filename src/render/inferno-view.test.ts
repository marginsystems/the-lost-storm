import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { Color, Mesh } from 'three';
import { offset, run, SHAPE_DT, shapeArena, shapeSkill } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import type { AreaDelivery, ChannelPress } from '../../sim/content/shape-types.ts';
import type { SkillDef } from '../../sim/content/types.ts';
import { stepWorld } from '../../sim/world/step.ts';
import type { AreaState, World, WorldEvent } from '../../sim/world/types.ts';
import { createInfernoSet, infernoGlow, infernoTongues, isInferno } from './inferno-view.ts';
import type { InfernoKit } from './inferno-view.ts';

interface Recorded {
  readonly kit: InfernoKit;
  readonly objects: Object3D[];
  readonly sprays: number[];
  readonly rings: number[];
  readonly ringXs: number[];
}

function recorder(): Recorded {
  const objects: Object3D[] = [];
  const sprays: number[] = [];
  const rings: number[] = [];
  const ringXs: number[] = [];
  return {
    objects,
    sprays,
    rings,
    ringXs,
    kit: {
      embers: (_x: number, _y: number, _z: number, _color: Color, count: number): void => void sprays.push(count),
      flame: (_x: number, _y: number, _z: number, _color: Color, count: number): void => void sprays.push(count),
      flashLight: (): void => undefined,
      ring: (x: number, _z: number, radius: number): void => {
        rings.push(radius);
        ringXs.push(x);
      },
      addObject: (object: Object3D): void => void objects.push(object),
      trauma: (): void => undefined,
    },
  };
}

function letGo(world: World, set: ReturnType<typeof createInfernoSet>, area: AreaState): void {
  const events: WorldEvent[] = [...stepWorld(world, [{ type: 'hold', slot: 0, down: false }], SHAPE_DT)];
  assert.ok(set.drop(area.id));
  events.push(...stepWorld(world, [], SHAPE_DT));
  for (const event of events) if (event.type === 'skill_impact') set.released(event.actorId, event.skill.id);
}

const PRESSED: SkillDef = shapeSkill('inferno');
const PRESSED_AREA: AreaDelivery = must(PRESSED.delivery.type === 'area' ? PRESSED.delivery : undefined, 'area');
const PRESS: ChannelPress = { type: 'channel', interval: 0.5, max: 120, move: 0.45, strafe: true, passThrough: false, hint: null };
const HELD: AreaDelivery = { ...PRESSED_AREA, duration: 120, stoke: { perPulse: 0.12, max: 1.2, grow: 0.75 }, hold: { release: 'inferno_flare', least: 0.4 } };
const HELD_INFERNO: SkillDef = { ...PRESSED, manaCost: 4, cooldown: 0, category: 'channel', press: PRESS, delivery: HELD };

function burning(seconds: number): World {
  const world: World = shapeArena(['inferno', 'banked_fire']);
  world.player.skills = [HELD_INFERNO, shapeSkill('banked_fire')];
  world.player.stats = { ...world.player.stats, maxMana: 1000, manaRegen: 0 };
  world.player.mana = 1000;
  stepWorld(world, [{ type: 'hold', slot: 0, down: true }, { type: 'skill', slot: 0, aim: offset(3, 0), targetId: null }], SHAPE_DT);
  run(world, seconds);
  return world;
}

function fire(world: World): AreaState {
  return must(world.areas.find((area: AreaState): boolean => area.skill.id === 'inferno'), 'inferno');
}

function floorScale(objects: readonly Object3D[]): number {
  const floor: Object3D = must(objects.find((object: Object3D): boolean => object instanceof Mesh), 'floor');
  return floor.scale.x;
}

void test('only a fire that widens around its caster is drawn as an inferno', (): void => {
  const world: World = shapeArena(['inferno', 'banked_fire']);
  world.player.mana = 1000;
  stepWorld(world, [{ type: 'skill', slot: 0, aim: offset(3, 0), targetId: null }], SHAPE_DT);
  run(world, 0.6);
  assert.ok(isInferno(fire(world)));
  stepWorld(world, [{ type: 'skill', slot: 1, aim: offset(0, 0), targetId: null }], SHAPE_DT);
  run(world, 0.4);
  const banked: AreaState | undefined = world.areas.find((area: AreaState): boolean => area.skill.id === 'banked_fire');
  if (banked !== undefined) assert.equal(isInferno(banked), false);
});

void test('a hotter inferno glows brighter and throws more flame tongues', (): void => {
  const cool = infernoGlow(0);
  const hot = infernoGlow(1);
  assert.ok(hot.floor > cool.floor && hot.core > cool.core && hot.rim > cool.rim && hot.light > cool.light);
  assert.ok(infernoTongues(1) > infernoTongues(0) * 2);
});

void test('the drawn floor follows the fire as it widens, and fades out after the fire ends', (): void => {
  const world: World = burning(0.2);
  const { kit, objects, sprays, rings } = recorder();
  const set = createInfernoSet(kit, (): number => 0.5);
  assert.ok(set.start(fire(world), new Color('#ff6a1c')));
  set.update(SHAPE_DT, world);
  const first: number = floorScale(objects);
  for (let step: number = 0; step < 240; step += 1) {
    stepWorld(world, [], SHAPE_DT);
    set.update(SHAPE_DT, world);
  }
  assert.ok(floorScale(objects) > first * 1.4, `${floorScale(objects)} against ${first}`);
  assert.ok(sprays.length > 0);
  const ended: AreaState = fire(world);
  letGo(world, set, ended);
  assert.ok(rings.length > 0, 'a hot fire flares as it ends');
  set.update(SHAPE_DT, world);
  assert.ok(set.pulse(ended, 0), 'still fading');
  for (let step: number = 0; step < 120; step += 1) set.update(SHAPE_DT, world);
  assert.equal(set.pulse(ended, 0), false);
});

void test('a fire let go before it caught ends without a flare', (): void => {
  const world: World = burning(0.2);
  const { kit, rings } = recorder();
  const set = createInfernoSet(kit, (): number => 0.5);
  const area: AreaState = fire(world);
  assert.ok(set.start(area, new Color('#ff6a1c')));
  set.update(SHAPE_DT, world);
  letGo(world, set, area);
  assert.equal(rings.length, 0);
});

void test('a hot fire whose hero falls ends without a flare', (): void => {
  const world: World = burning(3.5);
  const { kit, rings } = recorder();
  const set = createInfernoSet(kit, (): number => 0.5);
  const area: AreaState = fire(world);
  assert.ok(set.start(area, new Color('#ff6a1c')));
  for (let step: number = 0; step < 10; step += 1) set.update(SHAPE_DT, world);
  world.player.alive = false;
  world.player.life = 0;
  const events: WorldEvent[] = [...stepWorld(world, [], SHAPE_DT)];
  assert.ok(set.drop(area.id));
  events.push(...stepWorld(world, [], SHAPE_DT));
  for (const event of events) if (event.type === 'skill_impact') set.released(event.actorId, event.skill.id);
  assert.equal(rings.length, 0);
});

void test('a release flares the fire that was let go, not an older one still fading', (): void => {
  const world: World = burning(3.5);
  const { kit, ringXs } = recorder();
  const set = createInfernoSet(kit, (): number => 0.5);
  const older: AreaState = fire(world);
  const newer: AreaState = { ...older, id: older.id + 1000, pos: { x: older.pos.x + 6, z: older.pos.z } };
  assert.ok(set.start(older, new Color('#ff6a1c')));
  assert.ok(set.start(newer, new Color('#ff6a1c')));
  world.areas.push(newer);
  for (let step: number = 0; step < 10; step += 1) set.update(SHAPE_DT, world);
  world.areas = world.areas.filter((area: AreaState): boolean => area.id !== older.id);
  assert.ok(set.drop(older.id));
  set.update(SHAPE_DT, world);
  world.areas = world.areas.filter((area: AreaState): boolean => area.id !== newer.id);
  assert.ok(set.drop(newer.id));
  assert.ok(set.released(older.ownerId, 'inferno_flare'));
  assert.ok(ringXs.length > 0);
  for (const x of ringXs) assert.ok(Math.abs(x - newer.pos.x) < 1e-6, `${x} against ${newer.pos.x}`);
  assert.equal(set.released(older.ownerId, 'inferno_flare'), false);
});
