import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Answer, Question } from '../../site/answers.ts';
import { ANSWERS } from '../../site/answers.ts';
import { guideData } from '../data.ts';
import { esc } from '../html.ts';
import type { NavEntry } from '../layout.ts';
import type { GuidePage } from '../site.ts';
import { fillShell, GUIDE_PAGES, guidePage, MAIN_NAV, renderGuideBody, shellHtml } from '../site.ts';
import type { AnswerPage } from './answers.ts';
import { ANSWER_PAGES } from './answers.ts';

function html(key: string): string {
  return renderGuideBody(guideData(), guidePage(key)).html;
}

void test('answer pages are built with the guide, stay out of its tabs, and lead to getting started', (): void => {
  for (const page of ANSWER_PAGES) {
    assert.ok(GUIDE_PAGES.some((entry: GuidePage): boolean => entry.href === page.href), page.key);
    assert.ok(!MAIN_NAV.some((entry: NavEntry): boolean => entry.href === page.href), page.key);
    assert.ok(html(page.key).includes('<nav class="next" aria-label="Next page"><a href="/guide/start/">'), page.key);
    assert.ok(html(page.key).includes('href="/play/"'), page.key);
  }
  const lastBuild: GuidePage | undefined = GUIDE_PAGES.findLast((page: GuidePage): boolean => page.key.startsWith('builds/'));
  assert.ok(lastBuild !== undefined);
  assert.ok(!html(lastBuild.key).includes('aria-label="Next page"'));
});

void test('the guide home lists every answer page', (): void => {
  const home: string = html('home');
  for (const page of ANSWER_PAGES) assert.ok(home.includes(`href="${page.href}"`), page.key);
});

void test('the questions a reader sees are the questions the page data carries', (): void => {
  for (const page of ANSWER_PAGES) {
    const entries: readonly Question[] = page.render(guideData()).answers ?? [];
    assert.ok(entries.length >= 3, page.key);
    const filled: string = fillShell(shellHtml(page.key));
    assert.ok(filled.includes('"@type":"FAQPage"'), page.key);
    for (const entry of entries) {
      assert.match(entry.question, /\?$/);
      assert.ok(filled.includes(`<h3>${esc(entry.question)}</h3>\n<p>${esc(entry.answer)}</p>`), entry.question);
      assert.ok(filled.includes(JSON.stringify(entry.answer)), entry.question);
    }
  }
  assert.ok(!fillShell(shellHtml('start')).includes('"@type":"FAQPage"'));
});

void test('the numbers come from the game', (): void => {
  const content = guideData().content;
  assert.ok(html('free-browser-action-rpg').includes(`${content.skillTree.length.toLocaleString('en-US')} places`));
  assert.ok(html('games-like-diablo').includes(`gives you ${content.chart.pointsPerLevel} points`));
  assert.ok(html('play-with-friends').includes('Up to 4 players'));
});

void test('home page answers lead only to pages the guide has', (): void => {
  const linked: readonly string[] = ANSWERS.flatMap((entry: Answer): readonly string[] => (entry.more === undefined ? [] : [entry.more.href]));
  assert.deepEqual(linked.toSorted(), ANSWER_PAGES.map((page: AnswerPage): string => page.href).toSorted());
});
