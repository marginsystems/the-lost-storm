import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import type { DeathLesson } from '../../sim/world/death-lesson.ts';
import type { AdviceLine } from './death-advice.ts';
import { fallLines } from './death-advice.ts';

const content: Content = loadContent();
const FALL: DeathLesson = { blow: 'ground', lifeShare: 0, drinkLeft: false, heroLevel: 60, foeLevel: 80, run: { powers: ['volatile'], law: null, share: 0.5, cost: 0, late: false, hoardLost: true } };

void test('a fall after the Warden is beaten names the lost hoard and takes no time from a clock that has stopped', (): void => {
  assert.deepEqual(fallLines(content, FALL), [
    { kind: 'powers', text: 'Its powers: Volatile' },
    { kind: 'lesson', text: 'Do not stay on marked ground.' },
    { kind: 'hoard', text: 'The hoard is lost.' },
  ] satisfies readonly AdviceLine[]);
});
