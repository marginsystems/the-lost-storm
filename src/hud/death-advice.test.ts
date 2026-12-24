import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BlowKind, DeathLesson } from '../../sim/world/death-lesson.ts';
import { adviceLines, DEATH_ADVICE } from './death-advice.ts';

const KINDS: readonly BlowKind[] = ['crush', 'ring', 'swing', 'leap', 'shot', 'ground', 'burn'];
const NONE: DeathLesson = { blow: null, lifeShare: 0, drinkLeft: false, heroLevel: 9, foeLevel: 9 };

void test('each kind of blow has a line of its own', (): void => {
  const lines: string[] = KINDS.flatMap((blow: BlowKind): readonly string[] => adviceLines({ ...NONE, blow }));
  assert.equal(lines.length, KINDS.length);
  assert.equal(new Set<string>(lines).size, KINDS.length);
});

void test('a blow that takes a share of the life bar says how much', (): void => {
  assert.match(adviceLines({ ...NONE, blow: 'crush', lifeShare: 0.6 }).join(' '), /60%/);
});

void test('the line about a burn is true with and without a drink left', (): void => {
  const empty: readonly string[] = adviceLines({ ...NONE, blow: 'burn' });
  assert.equal(empty.length, 1);
  assert.doesNotMatch(empty.join(' '), /still held/);
  assert.equal(adviceLines({ ...NONE, blow: 'burn', drinkLeft: true })[0], empty[0]);
});

void test('a drink left in the flask is named after the blow', (): void => {
  const lines: readonly string[] = adviceLines({ ...NONE, blow: 'ring', drinkLeft: true });
  assert.equal(lines.length, 2);
  assert.match(lines[1] ?? '', /Life Flask/);
});

void test('a foe far above the hero is named after the blow and takes the place of the drink', (): void => {
  const far: DeathLesson = { ...NONE, foeLevel: NONE.heroLevel + DEATH_ADVICE.levelGap };
  assert.match(adviceLines(far).join(' '), /level 12 .* level 9/);
  const all: readonly string[] = adviceLines({ ...far, blow: 'swing', drinkLeft: true });
  assert.equal(all.length, DEATH_ADVICE.lines);
  assert.equal(all[0], adviceLines({ ...NONE, blow: 'swing' })[0]);
  assert.match(all[1] ?? '', /level 12 .* level 9/);
});

void test('a foe near the level of the hero is not named', (): void => {
  assert.deepEqual(adviceLines({ ...NONE, foeLevel: NONE.heroLevel + DEATH_ADVICE.levelGap - 1 }), []);
});

void test('a fall with nothing to teach stays silent', (): void => {
  assert.deepEqual(adviceLines(null), []);
  assert.deepEqual(adviceLines(NONE), []);
});
