import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RAW_CONTENT } from '../../sim/content/content.ts';
import type { RawContent } from '../../sim/content/parse.ts';
import { isFields } from '../../sim/content/read.ts';
import { balanceFingerprint } from './fingerprint.ts';

type Patch = (minion: Readonly<Record<string, unknown>>) => Record<string, unknown>;

function withShade(patch: Patch): RawContent {
  const minions: unknown = RAW_CONTENT.minions;
  assert.ok(Array.isArray(minions));
  return { ...RAW_CONTENT, minions: minions.map((minion: unknown): unknown => (isFields(minion) && minion['id'] === 'shade' ? patch(minion) : minion)) };
}

function print(raw: RawContent): string {
  return balanceFingerprint(raw, {}, {});
}

const SHIPPED: string = print(RAW_CONTENT);

void test('a new look for a shade leaves the measured numbers standing', (): void => {
  assert.equal(print(withShade((minion: Readonly<Record<string, unknown>>): Record<string, unknown> => ({ ...minion, name: 'Wraith', look: { rig: null, color: '#000000', mix: 0.1, opacity: 1, scale: 2, strike: 'other' } }))), SHIPPED);
});

void test('a change to how a shade fights moves the fingerprint', (): void => {
  assert.notEqual(print(withShade((minion: Readonly<Record<string, unknown>>): Record<string, unknown> => ({ ...minion, attackEvery: 9 }))), SHIPPED);
});
