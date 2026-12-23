import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { LIFE } from './life-data.ts';
import type { BirdKind, LifeGroup } from './life-kinds.ts';
import type { Hero } from './life-motion.ts';
import { spawnGroup, stepCreature } from './life-motion.ts';

const DT: number = 1 / 60;
const SECONDS: number = 12;
const VIEW: Readonly<Record<'near' | 'tallest', number>> = { near: 9, tallest: 5 };
const FLOCK: LifeGroup = { kind: 'crow', x: 0, y: 0, z: 0, count: 8, spread: 2, habit: 'perch' };

function crow(): BirdKind {
  const kind = must(LIFE.kinds.get('crow'), 'crow');
  if (kind.form !== 'bird') throw new Error('expected a bird');
  return kind;
}

void test('a startled crow leaves low, so it never fills the picture in front of the camera, and climbs once it is clear', (): void => {
  const hero: Hero = { x: 2, z: 2 };
  for (const bird of spawnGroup(crow(), FLOCK, 1, 11)) {
    let highest: number = 0;
    for (let time: number = 0; time < SECONDS; time += DT) {
      stepCreature(bird, hero, time, DT);
      if (Math.hypot(bird.pos.x - hero.x, bird.pos.z - hero.z) < VIEW.near) assert.ok(bird.pos.y < VIEW.tallest, `${bird.pos.y.toFixed(1)} m up`);
      highest = Math.max(highest, bird.pos.y);
    }
    assert.ok(highest > VIEW.tallest, `${highest.toFixed(1)} m`);
  }
});

void test('a hero who walks under circling crows brings them down out of the camera', (): void => {
  const hero: { x: number; z: number } = { x: 2, z: 2 };
  for (const bird of spawnGroup(crow(), FLOCK, 1, 13)) {
    for (let time: number = 0; time < SECONDS; time += DT) stepCreature(bird, hero, time, DT);
    const before: number = bird.pos.y;
    const beneath: Hero = { x: bird.pos.x, z: bird.pos.z };
    for (let time: number = SECONDS; time < SECONDS + 1; time += DT) stepCreature(bird, beneath, time, DT);
    assert.ok(bird.pos.y < before, `${bird.pos.y.toFixed(1)} m`);
  }
});
