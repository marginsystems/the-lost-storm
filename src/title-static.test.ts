import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { sealPage } from '../tools/portal.ts';
import { applyServer } from './launch/page-html.ts';
import type { StaticText } from './title-static.ts';
import { staticSource, TITLE_STATIC } from './title-static.ts';

const PAGE: string = readFileSync(new URL('../play/index.html', import.meta.url), 'utf8');

function entryFor(selector: string): StaticText {
  const entry: StaticText | undefined = TITLE_STATIC.find((candidate: StaticText): boolean => candidate.selector === selector);
  assert.ok(entry !== undefined, selector);
  return entry;
}

function tagTexts(block: string, tag: string): string[] {
  return [...block.matchAll(new RegExp(`<${tag}>([^<]*)</${tag}>`, 'g'))].map((match: RegExpMatchArray): string => (match[1] ?? '').trim());
}

void test('every static text the title translates is written in the page as it is listed', (): void => {
  for (const entry of TITLE_STATIC) {
    for (const text of entry.texts) {
      const written: string = entry.attribute === 'text' ? `>${text}<` : `${entry.attribute}="${text}"`;
      assert.ok(PAGE.includes(written), `${entry.selector}: ${text}`);
    }
  }
});

void test('the Supporter Packs link opens beside the game and is marked to stay out of a build with no server and of a portal build', (): void => {
  const link: string = /<a\b[^>]*\btitle-support\b[^>]*>/.exec(PAGE)?.[0] ?? '';
  for (const part of ['href="/support/"', 'target="_blank"', 'rel="noopener"', ' data-server', ' data-outside']) assert.ok(link.includes(part), part);
  const id: string = 'Supporter Packs</span></a>';
  assert.ok(PAGE.includes(id));
  assert.ok(!applyServer(PAGE, false).includes(id));
  assert.ok(applyServer(PAGE, true).includes(id));
});

void test('the title says who built the game and links there beside the game, and a sealed build keeps the words without the link', (): void => {
  const credit: string = /<a\b[^>]*\bid="title-maker"[^>]*>[^<]*<\/a>/.exec(PAGE)?.[0] ?? '';
  const asked: string = 'keep the credit on the title screen, and add your own name beside it';
  assert.ok(credit.endsWith('>Built by Mergestorm</a>'), asked);
  for (const part of ['href="https://mergestorm.ai/?utm_source=the-lost-storm&amp;utm_medium=game&amp;utm_campaign=built-by"', 'target="_blank"', 'rel="noopener"']) assert.ok(credit.includes(part), `${asked}: ${part}`);
  assert.ok(sealPage(applyServer(PAGE, false).replaceAll('%LINK_SITE%', '')).includes('<span class="title-maker" id="title-maker">Built by Mergestorm</span>'), asked);
});

void test('the touch controls list holds exactly the listed rows', (): void => {
  const start: number = PAGE.indexOf('title-keys-touch');
  const block: string = PAGE.slice(start, PAGE.indexOf('</dl>', start));
  assert.deepEqual(tagTexts(block, 'dt'), entryFor('#title .title-keys-touch dt').texts);
  assert.deepEqual(tagTexts(block, 'dd'), entryFor('#title .title-keys-touch dd').texts);
});

void test('only a listed English text is replaced, so a second pass leaves translated text alone', (): void => {
  const links: StaticText = entryFor('#title .title-foot-legal a');
  assert.equal(staticSource(links, '  Privacy '), 'Privacy');
  assert.equal(staticSource(links, 'Datenschutz'), null);
});

void test('the title loads dropdown styles before the HUD can mount', (): void => {
  const head = PAGE.split('</head>')[0] ?? '';
  assert.match(head, /<link rel="stylesheet" href="\/src\/hud\/dropdown\.css" \/>/);
});
