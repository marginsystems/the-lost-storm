import assert from 'node:assert/strict';
import { test } from 'node:test';
import { indexedPages, latestSiteDate, NOINDEX_APP_PAGES, sitemapXml } from './crawl.ts';

const ISO_DATE: RegExp = /^\d{4}-\d{2}-\d{2}$/;

void test('every URL in sitemap.xml carries a valid ISO lastmod date', (): void => {
  const date: string = latestSiteDate();
  assert.match(date, ISO_DATE);
  const xml: string = sitemapXml();
  const entries: readonly RegExpMatchArray[] = [...xml.matchAll(/<url><loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod><\/url>/g)];
  assert.equal(entries.length, indexedPages().length);
  for (const entry of entries) {
    assert.equal(entry[2], date);
  }
});

void test('sitemapXml accepts an explicit ISO lastmod date and rejects malformed dates', (): void => {
  const xml: string = sitemapXml(['/'], '2026-12-20');
  assert.ok(xml.includes('<url><loc>https://theloststorm.com/</loc><lastmod>2026-12-20</lastmod></url>'));
  assert.throws((): string => sitemapXml(['/'], 'not-a-date'), /invalid sitemap lastmod/);
  assert.throws((): string => sitemapXml(['/'], '2026-02-30'), /invalid sitemap lastmod/);
});

void test('CSR app shells stay out of indexedPages and sitemapXml', (): void => {
  assert.deepEqual(NOINDEX_APP_PAGES, ['/armory/', '/auction/']);
  for (const path of NOINDEX_APP_PAGES) {
    assert.ok(!indexedPages().includes(path), path);
    assert.ok(!sitemapXml().includes(path), path);
  }
});
