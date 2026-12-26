import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gateView } from './frame.ts';

void test('the live gate keeps the tall poster at exactly seven by ten', (): void => {
  assert.equal(gateView(699, 1000).name, 'tall');
  assert.equal(gateView(700, 1000).name, 'tall');
  assert.equal(gateView(701, 1000).name, 'wide');
});
