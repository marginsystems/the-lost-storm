import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Points } from 'three';
import type { AreaState, World } from '../../sim/world/types.ts';
import { offset, run, shapeArena } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import type { AuraRibbonSet } from './aura-ribbons.ts';
import { AURA_RIBBONS, createAuraRibbons, createAuraRibbonSet } from './aura-ribbons.ts';
import type { Spray } from './spark-spray.ts';

const TINT: Color = new Color('#ffbe5c');
const STEP: number = 1 / 60;

interface Worn {
  readonly world: World;
  readonly auras: AuraRibbonSet;
  readonly embers: { readonly x: number; readonly z: number; readonly count: number }[];
  readonly sparks: number[];
}

function wear(skill: string): Worn {
  const world: World = shapeArena([skill]);
  run(world, 0.8, [{ type: 'skill', slot: 0, aim: offset(1, 0), targetId: null }]);
  const area: AreaState = must(world.areas[0], skill);
  const embers: Worn['embers'] = [];
  const sparks: number[] = [];
  const throwEmbers: Spray = (x: number, _y: number, z: number, _color: Color, count: number): void => void embers.push({ x, z, count });
  const auras: AuraRibbonSet = createAuraRibbonSet({
    add: (): void => undefined,
    addObject: (): void => undefined,
    spray: (_x: number, _y: number, _z: number, _color: Color, count: number): void => void sparks.push(count),
    embers: throwEmbers,
    flashLight: (): void => undefined,
  });
  assert.equal(auras.start(area, TINT), true);
  return { world, auras, embers, sparks };
}

function climbing(fiery: boolean): number {
  const aura = createAuraRibbons(TINT, (): number => 0.5, fiery);
  const glints = must(aura.group.children.find((child): child is Points => child instanceof Points), 'glints');
  const kinds = glints.geometry.getAttribute('kind');
  let count: number = 0;
  for (let index: number = 0; index < kinds.count; index += 1) count += kinds.getX(index);
  return count;
}

void test('a fire aura carries no round climbing dots, and every other aura keeps its sparks', (): void => {
  assert.equal(climbing(true), 0);
  assert.equal(climbing(false), AURA_RIBBONS.sparks);
});

void test('Hearth Aura bursts open in embers and sheds them about the hero while it burns', (): void => {
  const { world, auras, embers, sparks } = wear('hearth_aura');
  assert.deepEqual(sparks, []);
  assert.deepEqual(embers.map(({ count }): number => count), [AURA_RIBBONS.onsetSparks]);
  embers.length = 0;
  for (let frame: number = 0; frame < 120; frame += 1) auras.update(STEP, world);
  assert.ok(embers.length > AURA_RIBBONS.emberRate && embers.length <= AURA_RIBBONS.emberRate * 2);
  const { x, z } = must(world.areas[0], 'aura').pos;
  for (const ember of embers) assert.ok(Math.hypot(ember.x - x, ember.z - z) <= AURA_RIBBONS.emberSpread);
});

void test('an aura that is not fire throws no embers', (): void => {
  const { world, auras, embers, sparks } = wear('umbra');
  assert.deepEqual(sparks, [AURA_RIBBONS.onsetSparks]);
  for (let frame: number = 0; frame < 60; frame += 1) auras.update(STEP, world);
  assert.deepEqual(embers, []);
});
