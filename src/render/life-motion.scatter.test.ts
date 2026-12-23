import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { LIFE } from './life-data.ts';
import type { BirdKind, LifeGroup } from './life-kinds.ts';
import { spawnGroup, stepCreature } from './life-motion.ts';
import type { Creature, Hero } from './life-motion.ts';

const DT: number = 1 / 60;
const FIGHT: { readonly clear: number; readonly away: number; readonly long: number; readonly rest: number } = { clear: 10, away: 2.5, long: 40, rest: 40 };
const FLOCK: LifeGroup = { kind: 'crow', x: 0, y: 0, z: 0, count: 6, spread: 1.6, habit: 'perch' };

function crow(): BirdKind {
  const kind = must(LIFE.kinds.get('crow'), 'crow');
  if (kind.form !== 'bird') throw new Error('expected a bird');
  return kind;
}

function gap(bird: Creature, hero: Hero): number {
  return Math.hypot(bird.pos.x - hero.x, bird.pos.z - hero.z);
}

void test('crows a hero startles leave the fight and stay away from it for as long as it lasts', (): void => {
  for (const bird of spawnGroup(crow(), FLOCK, 1, 3)) {
    const hero: Hero = { x: 3, z: 2 };
    for (let time: number = 0; time < FIGHT.long; time += DT) {
      stepCreature(bird, hero, time, DT);
      if (time > FIGHT.away) assert.ok(gap(bird, hero) > FIGHT.clear, `${gap(bird, hero).toFixed(1)} m from the hero after ${time.toFixed(1)} s`);
    }
    assert.equal(bird.birdMode, 'flying');
  }
});

void test('crows keep their distance from a hero who walks after them, and never jump', (): void => {
  for (const bird of spawnGroup(crow(), FLOCK, 1, 5)) {
    const hero: { x: number; z: number } = { x: 3, z: 0 };
    let nearest: number = Number.POSITIVE_INFINITY;
    for (let time: number = 0; time < FIGHT.long; time += DT) {
      const before: { readonly x: number; readonly z: number } = { x: bird.pos.x, z: bird.pos.z };
      hero.x -= 2.5 * DT;
      stepCreature(bird, hero, time, DT);
      assert.ok(Math.hypot(bird.pos.x - before.x, bird.pos.z - before.z) <= crow().speed * DT * 1.01);
      if (time > FIGHT.away) nearest = Math.min(nearest, gap(bird, hero));
    }
    assert.ok(nearest > crow().flee, `${nearest.toFixed(1)} m`);
  }
});

void test('crows settle on their old place once the hero is far off', (): void => {
  for (const bird of spawnGroup(crow(), FLOCK, 1, 7)) {
    const home: { readonly x: number; readonly z: number } = { x: bird.home.x, z: bird.home.z };
    let time: number = 0;
    for (; time < FIGHT.away; time += DT) stepCreature(bird, { x: 1, z: 1 }, time, DT);
    for (; time < FIGHT.away + FIGHT.rest; time += DT) stepCreature(bird, { x: 200, z: 200 }, time, DT);
    assert.equal(bird.birdMode, 'perched');
    assert.deepEqual({ x: bird.pos.x, z: bird.pos.z }, home);
  }
});

void test('a flock told to keep further off never comes home to a place it would leave again at once', (): void => {
  const wary: LifeGroup = { ...FLOCK, flee: 10 };
  for (const bird of spawnGroup(crow(), wary, 1, 9)) {
    const beside: Hero = { x: bird.home.x + 8, z: bird.home.z };
    for (let time: number = 0; time < FIGHT.away; time += DT) stepCreature(bird, { x: 1, z: 1 }, time, DT);
    for (let time: number = FIGHT.away; time < FIGHT.away + FIGHT.rest; time += DT) {
      stepCreature(bird, beside, time, DT);
      assert.notEqual(bird.birdMode, 'perched');
    }
  }
});
