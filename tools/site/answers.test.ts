import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Answer } from './answers.ts';
import { ANSWERS, answersFor, answersHtml, faqPage } from './answers.ts';
import type { JsonObject } from './head.ts';

void test('a page without the server never answers with co-op', (): void => {
  const offline: readonly Answer[] = answersFor(false);
  assert.ok(offline.length > 0);
  assert.ok(offline.every((entry: Answer): boolean => !/co-op/i.test(`${entry.question} ${entry.answer}`)));
  assert.equal(answersFor(true).length, ANSWERS.length);
  assert.ok(answersFor(true).some((entry: Answer): boolean => /co-op/i.test(entry.question)));
});

void test('the questions are asked the way people search for the game', (): void => {
  const questions: string = ANSWERS.map((entry: Answer): string => entry.question).join('\n');
  for (const asked of [/Diablo-like/, /Path of Exile/, /co-op RPG/i, /free/i, /phone/i, /open source/i]) assert.match(questions, asked);
  for (const entry of ANSWERS) {
    assert.match(entry.question, /\?$/);
    assert.ok(entry.answer.length > 40 && entry.answer.length < 400, entry.question);
  }
});

void test('the visible answers and the FAQPage carry the same text', (): void => {
  const entries: readonly Answer[] = answersFor(true);
  const html: string = answersHtml(entries);
  const page: JsonObject = faqPage(entries, 'https://theloststorm.com/');
  assert.equal(page['@type'], 'FAQPage');
  const main: unknown = page['mainEntity'];
  assert.ok(Array.isArray(main));
  assert.equal(main.length, entries.length);
  assert.equal((html.match(/<div class="faq-item">/g) ?? []).length, entries.length);
  assert.ok(!html.includes('data-faq'));
});

void test('answers are escaped in the page', (): void => {
  const html: string = answersHtml([{ question: 'Is <b> safe?', answer: 'Yes & no, "quoted".', needsServer: false }]);
  assert.ok(html.includes('Is &lt;b&gt; safe?'));
  assert.ok(html.includes('Yes &amp; no, &quot;quoted&quot;.'));
});
