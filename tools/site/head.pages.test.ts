import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applyLinks } from '../../src/launch/links.ts';
import { guideData } from '../guide/data.ts';
import { esc } from '../guide/html.ts';
import type { GuidePage } from '../guide/site.ts';
import { fillShell, GUIDE_PAGES, shellHtml } from '../guide/site.ts';
import { sealPage } from '../portal.ts';
import type { Question } from './answers.ts';
import { SUPPORT_ANSWERS, SUPPORT_FAQ_MARK } from './answers.ts';
import { absolute, fillSitePage, FORUMS_LD_MARK, HEROES_LD_MARK, PLAY_LD_MARK, SITE, SITE_PAGES, STORY_LD_MARK, SUPPORT_LD_MARK } from './head.ts';

type Fields = Readonly<Record<string, unknown>>;

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function graph(html: string): readonly Fields[] {
  const match: RegExpExecArray | null = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(match !== null, 'no JSON-LD');
  const parsed: unknown = JSON.parse(match[1] ?? '');
  assert.ok(isFields(parsed));
  const nodes: unknown = parsed['@graph'];
  assert.ok(Array.isArray(nodes));
  return nodes.filter(isFields);
}

function node(nodes: readonly Fields[], type: string): Fields {
  const found: Fields | undefined = nodes.find((entry: Fields): boolean => entry['@type'] === type);
  assert.ok(found !== undefined, `no ${type}`);
  return found;
}

void test('play page carries VideoGame, WebApplication and BreadcrumbList JSON-LD on site builds and strips cleanly when sealed', (): void => {
  const source: string = readFileSync('play/index.html', 'utf8');
  assert.ok(source.includes(PLAY_LD_MARK));
  assert.ok(source.includes('<noscript>'));
  const filled: string = fillSitePage(source, true);
  assert.ok(!filled.includes('data-ld="play"'));
  const nodes: readonly Fields[] = graph(filled);
  assert.equal(node(nodes, 'VideoGame')['name'], SITE.name);
  assert.equal(node(nodes, 'WebApplication')['url'], absolute(SITE_PAGES.play.path));
  assert.equal(node(nodes, 'BreadcrumbList')['@type'], 'BreadcrumbList');
  const sealed: string = sealPage(applyLinks(source, null));
  assert.ok(!sealed.includes('data-ld="play"'));
  assert.doesNotMatch(sealed, /https?:\/\//);
});

void test('story, support, forums and heroes carry structured JSON-LD and support renders matching visible FAQs', (): void => {
  const storyRaw: string = readFileSync('story/index.html', 'utf8');
  assert.ok(storyRaw.includes(STORY_LD_MARK));
  const storyNodes: readonly Fields[] = graph(fillSitePage(storyRaw));
  assert.equal(node(storyNodes, 'Article')['headline'], SITE_PAGES.story.title);
  assert.equal(node(storyNodes, 'BreadcrumbList')['@type'], 'BreadcrumbList');

  const supportRaw: string = readFileSync('support/index.html', 'utf8');
  assert.ok(supportRaw.includes(SUPPORT_LD_MARK));
  assert.ok(supportRaw.includes(SUPPORT_FAQ_MARK));
  const supportHtml: string = fillSitePage(supportRaw);
  assert.ok(!supportHtml.includes('data-support-faq'));
  const supportNodes: readonly Fields[] = graph(supportHtml);
  assert.equal(node(supportNodes, 'WebPage')['url'], absolute(SITE_PAGES.support.path));
  assert.equal(node(supportNodes, 'BreadcrumbList')['@type'], 'BreadcrumbList');
  const faq: Fields = node(supportNodes, 'FAQPage');
  const entities: unknown = faq['mainEntity'];
  assert.ok(Array.isArray(entities) && entities.length === SUPPORT_ANSWERS.length);
  for (const entry of SUPPORT_ANSWERS) {
    assert.ok(supportHtml.includes(`<h3>${esc(entry.question)}</h3>`), entry.question);
    assert.ok(supportHtml.includes(`<p>${esc(entry.answer)}</p>`), entry.question);
    assert.ok(JSON.stringify(entities).includes(JSON.stringify(entry.answer)), entry.question);
  }

  for (const [file, mark, meta] of [
    ['forums/index.html', FORUMS_LD_MARK, SITE_PAGES.forums],
    ['heroes/index.html', HEROES_LD_MARK, SITE_PAGES.heroes],
  ] as const) {
    const raw: string = readFileSync(file, 'utf8');
    assert.ok(raw.includes(mark), file);
    const nodes: readonly Fields[] = graph(fillSitePage(raw));
    assert.equal(node(nodes, 'WebPage')['name'], meta.title);
    assert.equal(node(nodes, 'WebPage')['url'], absolute(meta.path));
    assert.equal(node(nodes, 'BreadcrumbList')['@type'], 'BreadcrumbList');
  }
});

void test('the skill tree guide and all five build guides render visible Q&As matching their FAQPage JSON-LD', (): void => {
  const data = guideData();
  const targets: readonly GuidePage[] = GUIDE_PAGES.filter((page: GuidePage): boolean => page.key === 'tree' || page.key.startsWith('builds/'));
  assert.equal(targets.length, 6);
  for (const page of targets) {
    const answers: readonly Question[] = page.render(data).answers ?? [];
    assert.ok(answers.length >= 3, page.key);
    const html: string = fillShell(shellHtml(page.key), data);
    const nodes: readonly Fields[] = graph(html);
    const faq: Fields = node(nodes, 'FAQPage');
    const entities: unknown = faq['mainEntity'];
    assert.ok(Array.isArray(entities) && entities.length === answers.length, page.key);
    for (const entry of answers) {
      assert.ok(html.includes(`<h3>${esc(entry.question)}</h3>\n<p>${esc(entry.answer)}</p>`), `${page.key}: ${entry.question}`);
      assert.ok(JSON.stringify(entities).includes(JSON.stringify(entry.answer)), `${page.key}: ${entry.question}`);
    }
  }
});

void test('nginx enables edge caching on static guides, landing and crawl files while keeping dynamic apps no-cache', (): void => {
  const conf: string = readFileSync('tools/docker/nginx.conf', 'utf8');
  const cache: string = 'add_header Cache-Control "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400";';
  assert.ok(conf.includes('location = / {'));
  assert.ok(conf.includes('location = /index.html {'));
  assert.ok(conf.includes('location ^~ /guide/ {'));
  assert.ok(conf.includes('location ~ ^/(story|changelog)(/|$) {'));
  assert.ok(conf.includes('location ~ ^/(sitemap\\.xml|robots\\.txt|llms\\.txt|site\\.webmanifest|privacy\\.html|terms\\.html)$ {'));
  assert.equal(conf.split(cache).length - 1, 5);
  assert.ok(conf.includes('add_header Cache-Control "public, max-age=31536000, immutable";'));
  assert.ok(conf.includes('add_header Cache-Control "no-cache";'));
  assert.ok(!conf.includes('support|forums|heroes'));
});
