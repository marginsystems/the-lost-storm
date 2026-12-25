import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LightSeek } from './types.ts';
import { LIGHT_SEEKS, seeksHero, startSeek, stepSeek } from './light-seek.ts';

const STEP: number = 1 / 60;
const PACE: number = 6 / 60;

function walk(seek: LightSeek, seconds: number, pace: number): LightSeek {
  let now: LightSeek = seek;
  for (let step: number = 0; step < Math.round(seconds / STEP); step += 1) now = stepSeek(now, now.away + pace, STEP);
  return now;
}

void test('walking that brings the hero closer never counts, and a short step aside does not take that back', (): void => {
  const nearer: LightSeek = walk(startSeek(60, 5), 4, -PACE);
  assert.equal(nearer.lost, 5);
  const aside: LightSeek = walk(nearer, LIGHT_SEEKS.turned / 2, 0);
  assert.ok(Math.abs(aside.lost - 5 - LIGHT_SEEKS.turned / 2) < STEP);
});

void test('two short steps aside with a pause between them are not a turn away', (): void => {
  const nearer: LightSeek = walk(startSeek(60, 0), 3, -PACE);
  const step: number = LIGHT_SEEKS.turned * 0.7;
  const paused: LightSeek = stepSeek(walk(nearer, step, 0), nearer.away, 0);
  const again: LightSeek = walk(paused, step, 0);
  assert.ok(Math.abs(again.lost - step * 2) < STEP * 2);
  assert.ok(Math.abs(walk(again, LIGHT_SEEKS.turned, 0).lost - step * 2 - LIGHT_SEEKS.turned - 3) < STEP * 3);
});

void test('a hero who turns away again has all of his walking counted', (): void => {
  const turned: LightSeek = walk(walk(startSeek(60, 0), 3, -PACE), 1, PACE);
  assert.ok(Math.abs(turned.lost - 4) < STEP);
  const brief: LightSeek = walk(walk(startSeek(60, 0), 0.4, -PACE), 0.4, PACE);
  assert.ok(Math.abs(brief.lost - 0.8) < STEP);
});

void test('being near starts the time again, and the light comes only on a step that leads away from it', (): void => {
  assert.equal(stepSeek(startSeek(LIGHT_SEEKS.near + 0.05, 7), LIGHT_SEEKS.near - 0.05, STEP).lost, 0);
  const due: LightSeek = startSeek(30, LIGHT_SEEKS.after);
  assert.equal(seeksHero(stepSeek(due, 30.1, STEP), STEP), true);
  assert.equal(seeksHero(stepSeek(due, 29.9, STEP), STEP), false);
  assert.equal(seeksHero(stepSeek(due, 30, 0), 0), false);
});
