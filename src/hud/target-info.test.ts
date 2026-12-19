import assert from 'node:assert/strict';
import { test } from 'node:test';
import { baseHit } from './target-info.ts';

const swing = { type: 'physical', weaponPercent: 1.5, flatMin: 2, flatMax: 4 } as const;
const fire = { type: 'fire', share: 0.4, resist: 0.3 } as const;

void test('a mixed hit shows one total before mitigation and the split on inspection', (): void => {
  assert.deepEqual(baseHit(10, 20, swing, fire), { type: 'physical', label: 'Physical + Fire', range: '17–34', split: '60% Physical · 40% Fire' });
});

void test('pure hits show one type even with a matching or fully converted element', (): void => {
  assert.equal(baseHit(10, 20, swing, { ...fire, share: 0.7 })?.type, 'fire');
  assert.equal(baseHit(10, 20, swing, null)?.type, 'physical');
  assert.equal(baseHit(10, 20, swing, { ...fire, share: 1 })?.label, 'Fire');
  assert.equal(baseHit(10, 20, { ...swing, type: 'fire' }, fire)?.split, '');
});

void test('non-damaging actions omit the range and fixed hits show one number', (): void => {
  assert.equal(baseHit(0, 0, { ...swing, flatMin: 0, flatMax: 0 }, null), null);
  assert.equal(baseHit(0, 0, { ...swing, flatMax: 2 }, null)?.range, '2');
});
