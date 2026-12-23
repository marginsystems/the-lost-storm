import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PorterDuty } from './porter-hire.ts';
import { porterDuty } from './porter-hire.ts';

const HOUR: number = 3600000;

void test('a porter at work counts down in whole minutes and never asks for gold', (): void => {
  assert.deepEqual(porterDuty(HOUR, 0, 0, 100), { minutes: 60, short: false } satisfies PorterDuty);
  assert.deepEqual(porterDuty(HOUR, HOUR - 1, 0, 100), { minutes: 1, short: false } satisfies PorterDuty);
});

void test('a porter for hire says when the purse cannot pay', (): void => {
  assert.deepEqual(porterDuty(HOUR, HOUR, 99, 100), { minutes: null, short: true } satisfies PorterDuty);
  assert.deepEqual(porterDuty(0, HOUR, 100, 100), { minutes: null, short: false } satisfies PorterDuty);
});
