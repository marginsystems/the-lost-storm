import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { ShoreProp } from '../../sim/content/story-types.ts';
import { must } from '../../test/support.ts';
import { addBirdParts, BIRD_PERCH, BIRD_VERTEX, dipOf } from './bird-perch.ts';
import { LIFE } from './life-data.ts';
import { placesFor } from './life-kinds.ts';
import type { BirdKind, LifeGroup, Perch } from './life-kinds.ts';
import type { Creature, Hero } from './life-motion.ts';
import { spawnGroup, stepCreature } from './life-motion.ts';

const DT: number = 1 / 60;
const FAR: Hero = { x: 500, z: 500 };
const FLOCK: LifeGroup = { kind: 'crow', x: 0, y: 0, z: 0, count: 6, spread: 1, habit: 'perch', flee: 9, perches: [[1, 2.5, 0], [-1, 2, 0]] };
const PROP_REACH: number = 2.5;

function crow(): BirdKind {
  const kind = must(LIFE.kinds.get('crow'), 'crow');
  if (kind.form !== 'bird') throw new Error('expected a bird');
  return kind;
}

void test('a sitting crow has its wings folded, turns and pecks without a jump, and never leaves its place', (): void => {
  const bird: Creature = must(spawnGroup(crow(), FLOCK, 1, 1)[0], 'bird');
  let pecked: number = 0;
  for (let time: number = 0; time < 40; time += DT) {
    const before: { readonly yaw: number; readonly dip: number } = { yaw: bird.yaw, dip: dipOf(bird) };
    stepCreature(bird, FAR, time, DT);
    assert.ok(Math.abs(bird.yaw - before.yaw) < 0.12);
    assert.ok(Math.abs(dipOf(bird) - before.dip) < 0.12);
    pecked = Math.max(pecked, dipOf(bird));
  }
  assert.equal(bird.flap, BIRD_PERCH.sit.folded);
  assert.ok(pecked > 0.4);
  assert.deepEqual(bird.pos, bird.home);
});

void test('one startled crow takes the whole flock with it, one after another', (): void => {
  const birds: Creature[] = spawnGroup(crow(), FLOCK, 1, 1);
  const hero: Hero = { x: must(birds[0], 'first').pos.x + 8.9, z: 0 };
  const left: number[] = birds.map((): number => Number.POSITIVE_INFINITY);
  for (let time: number = 0; time < 1; time += DT) {
    birds.forEach((bird: Creature, index: number): void => {
      stepCreature(bird, hero, time, DT);
      if (bird.birdMode === 'flying') left[index] = Math.min(left[index] ?? time, time);
    });
  }
  assert.ok(Math.max(...left) < 0.7);
  assert.ok(new Set<number>(left).size > 3);
  assert.ok(birds.every((bird: Creature): boolean => bird.flap > 0.3));
});

void test('crows sit on the places a group names first, and the rest stand on the ground around it', (): void => {
  const birds: Creature[] = spawnGroup(crow(), FLOCK, 1, 1);
  assert.deepEqual(birds.slice(0, 2).map((bird: Creature): Perch => [bird.home.x, bird.home.y, bird.home.z]), FLOCK.perches);
  assert.ok(birds.slice(2).every((bird: Creature): boolean => bird.home.y === 0));
  assert.equal(spawnGroup(crow(), FLOCK, 0.5, 1).length, 3);
});

void test('every crow that sits up high on the shore has something under it', (): void => {
  const props: readonly ShoreProp[] = loadContent().zones.get('between')?.void?.shore?.props ?? [];
  const perches: Perch[] = placesFor(LIFE, 'between', 'shore').flatMap((group: LifeGroup): readonly Perch[] => group.perches ?? []);
  assert.ok(perches.length > 0);
  for (const [x, , z] of perches) assert.ok(props.some((prop: ShoreProp): boolean => Math.hypot(prop.x - x, prop.z - z) < PROP_REACH), `nothing under the crow at ${x}, ${z}`);
});

void test('a sitting crow stands on its feet, and the numbers of its pose reach the shader', (): void => {
  assert.doesNotMatch(BIRD_VERTEX, /\$/);
  const feet: number[] = [];
  addBirdParts((a: Perch, b: Perch, c: Perch, limbs?: Perch): void => {
    if (limbs === undefined) return;
    for (const [index, point] of [a, b, c].entries()) if (limbs[index] === -1) feet.push(point[1]);
  });
  const lift: number = BIRD_PERCH.stand.lift;
  assert.ok(feet.length > 0 && feet.every((height: number): boolean => height + lift === 0));
});
