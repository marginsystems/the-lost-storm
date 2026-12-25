import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fillChangelogPage, PAGE_MARK } from './page.ts';
import type { ChangelogEntry } from '../../src/changelog/entry.ts';

const FULL: ChangelogEntry = {
  date: '2026-12-25',
  version: '1.8',
  stage: 'beta',
  title: 'A clear road',
  summary: 'The first levels are a road.',
  highlights: [{ title: 'A road', text: 'Four short steps.', image: null }],
  sections: [
    { heading: 'Fights', lines: ['Rings end where the hit ends.'] },
    { heading: 'Loot', lines: ['One find in five is rare.'] },
  ],
  tech: ['The next area is prepared ahead.'],
};

const PLAIN: ChangelogEntry = { ...FULL, date: '2026-12-15', version: '0.6', stage: 'alpha', summary: null, highlights: [], sections: [{ heading: null, lines: ['Rain.'] }], tech: [] };

function groups(entries: readonly ChangelogEntry[]): readonly string[] {
  return fillChangelogPage(`<title>x</title>${PAGE_MARK}`, entries)
    .split('<div class="update-sections">')
    .slice(1)
    .map((part: string): string => part.slice(0, part.indexOf('</div>')));
}

void test('every update holds its sections and its tech notes in one group, so a wide window can lay them side by side', (): void => {
  const counts: readonly number[] = groups([FULL, PLAIN]).map((group: string): number => (group.match(/<section class="update-section/g) ?? []).length);
  assert.deepEqual(counts, [3, 1]);
});

void test('the group leaves the summary and the highlights outside', (): void => {
  const [first] = groups([FULL]);
  assert.ok(first !== undefined);
  assert.ok(!first.includes('update-summary'));
  assert.ok(!first.includes('update-pick'));
});
