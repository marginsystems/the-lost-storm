import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GUIDE_PAGES } from '../guide/site.ts';
import { ANSWERS, answersFor } from './answers.ts';
import { indexedPages, NOINDEX_APP_PAGES, STORY_PATH } from './crawl.ts';
import { absolute, SITE } from './head.ts';
import { llmsTxt } from './llms.ts';
import { CHANGELOG_PATH } from '../changelog/page.ts';

void test('llms.txt opens with the name and a one-line summary, then links the game, the changelog, the guide and the code', (): void => {
  const text: string = llmsTxt(true);
  const lines: readonly string[] = text.split('\n');
  assert.equal(lines[0], `# ${SITE.name}`);
  assert.equal(lines[2], `> ${SITE.description}`);
  assert.ok(text.includes(`(${absolute(SITE.playPath)})`));
  assert.ok(text.includes(`(${absolute(STORY_PATH)})`));
  for (const page of GUIDE_PAGES) assert.ok(text.includes(`(${absolute(page.href)})`), page.href);
  for (const path of indexedPages()) assert.ok(text.includes(`(${absolute(path)})`), path);
  for (const path of NOINDEX_APP_PAGES) assert.ok(!text.includes(`(${absolute(path)})`), path);
  assert.ok(text.includes(`(${absolute(CHANGELOG_PATH)})`));
  assert.match(text, /\(https:\/\/github\.com\/[^)]+\): MIT licence/);
  for (const entry of ANSWERS) assert.ok(text.includes(entry.answer), entry.question);
});

void test('llms.txt claims co-op only when the server is there', (): void => {
  assert.match(llmsTxt(true), /co-op/i);
  assert.doesNotMatch(llmsTxt(false), /co-op/i);
  for (const entry of answersFor(false)) assert.ok(llmsTxt(false).includes(entry.question));
});

void test('llms.txt links only absolute addresses', (): void => {
  for (const match of llmsTxt(true).matchAll(/\]\(([^)]*)\)/g)) assert.match(match[1] ?? '', /^https:\/\//);
});
