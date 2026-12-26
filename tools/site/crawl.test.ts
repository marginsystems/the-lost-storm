import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GuidePage } from '../guide/site.ts';
import { GUIDE_PAGES } from '../guide/site.ts';
import { CLOSED_PATHS, FORUMS_PATH, HEROES_PATH, HIDDEN_PAGES, indexedPages, NOINDEX_APP_PAGES, robotsTxt, SITEMAP_PATH, sitemapXml, STORY_PATH, SUPPORT_PATH } from './crawl.ts';
import { absolute } from './head.ts';
import { CHANGELOG_PATH } from '../changelog/page.ts';

function locations(xml: string): readonly string[] {
  return [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match: RegExpMatchArray): string => match[1] ?? '');
}

void test('the sitemap lists the home page, the game, the changelog and every guide page once, at their canonical addresses', (): void => {
  const xml: string = sitemapXml();
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  const urls: readonly string[] = locations(xml);
  const expected: readonly string[] = [absolute('/'), absolute('/play/'), absolute(HEROES_PATH), absolute(FORUMS_PATH), absolute(SUPPORT_PATH), absolute(STORY_PATH), absolute(CHANGELOG_PATH), ...GUIDE_PAGES.map((page: GuidePage): string => absolute(page.href))];
  assert.deepEqual(urls, expected);
  assert.equal(new Set(urls).size, urls.length);
});

void test('a new guide page reaches the sitemap without being named', (): void => {
  const urls: readonly string[] = locations(sitemapXml([...indexedPages(), '/guide/new-page/']));
  assert.ok(urls.includes(absolute('/guide/new-page/')));
});

void test('the sitemap leaves out the pages kept from search', (): void => {
  for (const path of [...HIDDEN_PAGES, ...NOINDEX_APP_PAGES]) assert.ok(!locations(sitemapXml()).includes(absolute(path)), path);
});

void test('robots.txt allows the site, closes the API and asset folders, and names the sitemap', (): void => {
  const lines: readonly string[] = robotsTxt().split('\n');
  assert.equal(lines[0], 'User-agent: *');
  assert.ok(lines.includes('Allow: /'));
  for (const path of CLOSED_PATHS) assert.ok(lines.includes(`Disallow: ${path}`), path);
  assert.ok(CLOSED_PATHS.includes('/v1/'));
  assert.ok(!lines.includes('Disallow: /assets/'), 'pages need their styles and scripts to render');
  for (const path of indexedPages()) assert.ok(!CLOSED_PATHS.some((closed: string): boolean => path.startsWith(closed)), path);
  assert.ok(lines.includes(`Sitemap: ${absolute(SITEMAP_PATH)}`));
});
