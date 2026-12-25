import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, type Object3D } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ItemBaseDef } from '../../sim/content/types.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World } from '../../sim/world/types.ts';
import { worldIn } from '../../test/support.ts';
import { createFindReady, FIND_READY, heroFinds, type FindReady } from './find-ready.ts';

const CONTENT: Content = loadContent();
const STEP: number = 1 / 60;
const BLADE: string = 'rusted_blade';
const CROSSBOW: string = 'worn_crossbow';

interface Bench {
  readonly finds: FindReady;
  readonly loaded: Set<string>;
  readonly compiled: string[];
  readonly finish: (() => void)[];
  readonly fail: (() => void)[];
}

function bench(...loaded: readonly string[]): Bench {
  const made: Bench = { finds: createFindReady({ model: (_world: World, base: ItemBaseDef): Object3D | null => modelOf(base), compile: (model: Object3D): Promise<void> => compile(model) }), loaded: new Set<string>(loaded), compiled: [], finish: [], fail: [] };
  const modelOf = (base: ItemBaseDef): Object3D | null => {
    if (!made.loaded.has(base.id)) return null;
    const model: Group = new Group();
    model.name = base.id;
    return model;
  };
  const compile = (model: Object3D): Promise<void> => {
    made.compiled.push(model.name);
    return new Promise<void>((resolve: () => void, reject: (reason: Error) => void): void => {
      made.finish.push(resolve);
      made.fail.push((): void => reject(new Error('lost')));
    });
  };
  return made;
}

function opening(hero: string): World {
  const world: World = createWorld(CONTENT, { seed: 2, save: null, opening: true });
  world.player.hero = hero;
  return world;
}

function bases(hero: string): string[] {
  return heroFinds(opening(hero)).map((base: ItemBaseDef): string => base.id);
}

async function settle(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

void test('the weapon laid in the mist is prepared as soon as its model is there, once', async (): Promise<void> => {
  const world: World = opening('man');
  const { finds, loaded, compiled, finish } = bench();
  finds.step(world, STEP);
  assert.deepEqual(compiled, []);
  loaded.add(BLADE);
  finds.step(world, STEP);
  finds.step(world, STEP);
  assert.deepEqual(compiled, [BLADE]);
  assert.equal(finds.ready(BLADE), false);
  finish[0]?.();
  await settle();
  assert.equal(finds.ready(BLADE), true);
});

void test('only the weapon of the hero who woke is prepared', (): void => {
  assert.ok(bases('man').includes(BLADE) && !bases('man').includes(CROSSBOW));
  assert.ok(bases('woman').includes(CROSSBOW) && !bases('woman').includes(BLADE));
});

void test('a weapon that is never ready is shown all the same after a moment', (): void => {
  const world: World = opening('man');
  const { finds } = bench(BLADE);
  finds.step(world, STEP);
  finds.step(world, FIND_READY.longestHold - STEP);
  assert.equal(finds.ready(BLADE), false);
  finds.step(world, STEP * 2);
  assert.equal(finds.ready(BLADE), true);
});

void test('a failed preparation shows the weapon at once', async (): Promise<void> => {
  const world: World = opening('man');
  const { finds, fail } = bench(BLADE);
  finds.step(world, STEP);
  fail[0]?.();
  await settle();
  assert.equal(finds.ready(BLADE), true);
});

void test('another area starts over, and a place without finds prepares nothing', (): void => {
  const { finds, compiled } = bench(BLADE);
  finds.step(opening('man'), STEP);
  finds.step(worldIn(CONTENT, 'hall_of_time', 1), STEP);
  assert.deepEqual(compiled, [BLADE]);
  assert.equal(finds.ready(BLADE), true);
  finds.step(opening('man'), STEP);
  assert.deepEqual(compiled, [BLADE, BLADE]);
});
