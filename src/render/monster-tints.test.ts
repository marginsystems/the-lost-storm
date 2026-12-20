import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Color } from 'three';
import { ARENA_CENTRE, arena, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { COUNT_LOOK, SEALED_COLOR } from './count-look.ts';
import { createMonsterTints, type MonsterTints, type ShadedRig } from './monster-tints.ts';
import { SOAK_COLOR } from './soak-look.ts';

const STEP: number = 1 / 60;

interface Shade {
  readonly color: number;
  readonly mix: number;
  readonly wetness: number;
}

interface Stage {
  readonly world: World;
  readonly monster: MonsterState;
  readonly tints: MonsterTints;
  readonly shades: Shade[];
  run(this: void, seconds: number): void;
}

function stage(): Stage {
  const world: World = arena(3);
  const monster: MonsterState = place(world, 'mended', ARENA_CENTRE);
  const tints: MonsterTints = createMonsterTints();
  const shades: Shade[] = [];
  const rig: ShadedRig = {
    setShade(color: Color, mix: number, _lit: boolean, wetness: number): void {
      shades.push({ color: color.getHex(), mix, wetness });
    },
  };
  return {
    world,
    monster,
    tints,
    shades,
    run(seconds: number): void {
      for (let elapsed: number = 0; elapsed < seconds; elapsed += STEP) tints.shade(world, monster, rig, STEP);
    },
  };
}

void test('a soaked monster turns wet, dries and is then left alone', (): void => {
  const { monster, tints, shades, run } = stage();
  run(0.2);
  assert.equal(shades.length, 0);
  tints.soak(monster.id, 1);
  run(0.9);
  const wet: Shade = must(shades.at(-1), 'a wet shade');
  assert.equal(wet.color, SOAK_COLOR.getHex());
  assert.ok(wet.wetness > 0.5);
  run(6);
  assert.equal(must(shades.at(-1), 'a dry shade').wetness, 0);
  const settled: number = shades.length;
  run(0.5);
  assert.equal(shades.length, settled);
});

void test('a sealed monster takes the sealed shade and loses it once unsealed', (): void => {
  const { monster, shades, run } = stage();
  monster.sealed = true;
  run(3);
  const held: Shade = must(shades.at(-1), 'a sealed shade');
  assert.equal(held.color, SEALED_COLOR.getHex());
  assert.ok(Math.abs(held.mix - COUNT_LOOK.sealedMix) < 0.01);
  monster.sealed = false;
  run(6);
  assert.equal(must(shades.at(-1), 'a cleared shade').mix, 0);
});

void test('water wins over the sealed shade while both are on', (): void => {
  const { monster, tints, shades, run } = stage();
  monster.sealed = true;
  tints.soak(monster.id, 5);
  run(1);
  assert.ok(shades.every((shade: Shade): boolean => shade.color === SOAK_COLOR.getHex()));
});

void test('a forgotten monster and a cleared zone keep no shade', (): void => {
  const { world, monster, tints, shades, run } = stage();
  tints.soak(monster.id, 5);
  tints.forget(monster.id);
  run(0.2);
  tints.soak(monster.id, 5);
  tints.clear();
  run(0.2);
  assert.equal(shades.length, 0);
  assert.equal(tints.sink(world, monster, 2, STEP), 0);
});
