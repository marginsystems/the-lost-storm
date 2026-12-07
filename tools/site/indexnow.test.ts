import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { shipsInPortal } from '../portal.ts';
import { indexedPages } from './crawl.ts';
import { absolute, SITE } from './head.ts';
import type { IndexNowBody } from './indexnow.ts';
import { INDEXNOW_KEY, indexNowBody, indexNowKeyPath } from './indexnow.ts';
import { LLMS_PATH } from './llms.ts';

void test('the site serves its IndexNow key from the root', (): void => {
  assert.match(INDEXNOW_KEY, /^[0-9a-f]{32}$/);
  assert.equal(readFileSync(`public${indexNowKeyPath()}`, 'utf8'), INDEXNOW_KEY);
});

void test('the IndexNow key stays on the site and out of the portal builds', (): void => {
  assert.equal(shipsInPortal(indexNowKeyPath().slice(1)), false);
});

void test('an IndexNow submission names this host, its key file and every indexed page', (): void => {
  const body: IndexNowBody = indexNowBody();
  assert.equal(body.host, new URL(SITE.origin).host);
  assert.equal(body.key, INDEXNOW_KEY);
  assert.equal(body.keyLocation, absolute(indexNowKeyPath()));
  assert.deepEqual(body.urlList, [...indexedPages(), LLMS_PATH].map(absolute));
  assert.ok(body.urlList.every((url: string): boolean => url.startsWith(`${SITE.origin}/`)));
});
