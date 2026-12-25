import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { DepthLaw } from '../../sim/content/run-table-types.ts';
import type { Content } from '../../sim/content/types.ts';
import type { DeathLesson, RunLesson } from '../../sim/world/death-lesson.ts';
import { must } from '../../test/support.ts';
import type { AdviceKind, AdviceLine } from './death-advice.ts';
import { adviceLines, DEATH_ADVICE, fallLines } from './death-advice.ts';

const content: Content = loadContent();
const LAW: DepthLaw = must(content.runTable.laws?.find((law: DepthLaw): boolean => law.id === 'burning_road'), 'a law');
const RUN: RunLesson = { powers: ['hulking', 'brutal'], law: LAW.id, share: 0.3, cost: 15, late: false, hoardLost: false };
const FALL: DeathLesson = { blow: 'swing', lifeShare: 0, drinkLeft: true, heroLevel: 73, foeLevel: 80, run: RUN };

function kinds(lines: readonly AdviceLine[]): AdviceKind[] {
  return lines.map((line: AdviceLine): AdviceKind => line.kind);
}

function said(lesson: DeathLesson, kind: AdviceKind): string {
  return fallLines(content, lesson).filter((line: AdviceLine): boolean => line.kind === kind).map((line: AdviceLine): string => line.text).join(' | ');
}

void test('a fall in the campaign says exactly what it said before', (): void => {
  for (const lesson of [null, { ...FALL, run: null }, { ...FALL, run: null, blow: null }, { blow: 'ring', lifeShare: 0, drinkLeft: false, heroLevel: 9, foeLevel: 9 }] satisfies readonly (DeathLesson | null)[]) {
    const lines: readonly AdviceLine[] = fallLines(content, lesson);
    assert.deepEqual(lines.map((line: AdviceLine): string => line.text), adviceLines(lesson));
    assert.ok(kinds(lines).every((kind: AdviceKind): boolean => kind === 'lesson'));
  }
});

void test('a fall in a run names the powers, the law and its rule, one thing to try and what it cost', (): void => {
  assert.deepEqual(kinds(fallLines(content, FALL)), ['powers', 'law', 'rule', 'lesson', 'toll']);
  assert.equal(said(FALL, 'powers'), 'Its powers: Hulking · Brutal');
  assert.equal(said(FALL, 'law'), `Law of this depth: ${LAW.name}`);
  assert.equal(said(FALL, 'rule'), LAW.text);
  assert.equal(said(FALL, 'toll'), 'This fall took 15 s from the clock.');
});

void test('a heavy blow teaches how to dodge it, and many light ones point at the drink that was left', (): void => {
  const dodge: string = must(adviceLines({ ...FALL, foeLevel: null, drinkLeft: false })[0], 'a line for the blow');
  assert.equal(said(FALL, 'lesson'), dodge);
  const light: RunLesson = { ...RUN, share: DEATH_ADVICE.lightBlow / 2 };
  assert.match(said({ ...FALL, run: light }, 'lesson'), /Life Flask/);
  assert.equal(said({ ...FALL, drinkLeft: false, run: light }, 'lesson'), dodge);
});

void test('a blow with no lesson of its own falls back on the power that struck', (): void => {
  const lesson: DeathLesson = { ...FALL, blow: null, drinkLeft: false };
  assert.equal(said(lesson, 'lesson'), must(content.monsterMods.get('hulking'), 'hulking').line);
  assert.equal(said({ ...lesson, run: { ...RUN, powers: [] } }, 'lesson'), '');
});

void test('a lost hoard and an empty clock are told, and the lines never outgrow the panel', (): void => {
  const worst: DeathLesson = { ...FALL, run: { ...RUN, late: true, hoardLost: true } };
  assert.equal(said(worst, 'toll'), 'The clock has run out. No new depth opens.');
  assert.doesNotMatch(said(worst, 'toll'), /loot|keep/);
  assert.match(said(worst, 'hoard'), /hoard is lost/);
  assert.equal(fallLines(content, worst).length, DEATH_ADVICE.runLines);
  assert.deepEqual(kinds(fallLines(content, { ...FALL, run: { ...RUN, cost: 0, law: null } })), ['powers', 'lesson']);
});
