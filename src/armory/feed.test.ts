import assert from 'node:assert/strict';
import { test } from 'node:test';
import { age, extend, goldLimit } from './feed.ts';
import type { Feed } from './feed.ts';

interface Row {
  readonly id: string;
}

function feed(ids: string, page: number, more: boolean): Feed<Row> {
  return { rows: ids.split('').map((id: string): Row => ({ id })), page, more };
}

void test('the next page is added below the rows, without repeating a listing that moved between pages', (): void => {
  assert.deepEqual(extend(feed('abc', 1, true), feed('cde', 2, true)), feed('abcde', 2, true));
  assert.deepEqual(extend(feed('abc', 1, true), feed('cdde', 2, true)), feed('abcde', 2, true));
  assert.deepEqual(extend(feed('abc', 2, true), feed('', 3, false)), feed('abc', 3, false));
});

void test('paging stops at the last page the server answers', (): void => {
  assert.equal(extend(feed('a', 98, true), feed('b', 99, true)).more, true);
  assert.equal(extend(feed('a', 99, true), feed('b', 100, true)).more, false);
});

void test('the gold limit reads typed digits and treats nothing or zero as no limit', (): void => {
  assert.equal(goldLimit(''), null);
  assert.equal(goldLimit('0'), null);
  assert.equal(goldLimit('gold'), null);
  assert.equal(goldLimit('1,250'), 1250);
  assert.equal(goldLimit('9999999'), 1000000);
});

void test('a listing age is one short unit and never negative', (): void => {
  const now: number = Date.parse('2026-12-19T12:00:00Z');
  assert.equal(age('2026-12-19T12:05:00Z', now), 'now');
  assert.equal(age('2026-12-19T11:59:30Z', now), 'now');
  assert.equal(age('2026-12-19T11:18:00Z', now), '42m');
  assert.equal(age('2026-12-19T07:00:00Z', now), '5h');
  assert.equal(age('2026-12-14T09:00:00Z', now), '5d');
});
