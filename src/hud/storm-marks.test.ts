import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { KeyValueStore } from '../backend/backend.ts';
import { createMemoryStore } from '../backend/memory.ts';
import { earnMark, markRecord } from './storm-marks.ts';

const tonight: Date = new Date(2026, 11, 31, 23, 59);
const tomorrow: Date = new Date(2027, 0, 1);

void test('only a resolved moment shared by the hero advances the daily mark', (): void => {
  const store: KeyValueStore = createMemoryStore();
  assert.equal(earnMark(store, tonight, 'expired', [1], 1), null);
  assert.equal(earnMark(store, tonight, 'resolved', [2], 1), null);
  assert.equal(earnMark(store, tonight, 'resolved', [2, 1], 1), 'Daily Storm Mark · 1/3 moments');
  assert.match(markRecord(store, tomorrow), /0\/3 moments/);
});

void test('one mark per local day survives midnight and skipped days without banking partial progress', (): void => {
  const store: KeyValueStore = createMemoryStore();
  const clear = (date: Date): string | null => earnMark(store, date, 'resolved', [1], 1);
  clear(tonight);
  clear(tonight);
  assert.equal(clear(tonight), 'Storm Mark earned · Collect another tomorrow');
  assert.equal(clear(tonight), null);
  assert.match(markRecord(store, tomorrow), /0\/3 moments · Marks on this device: 1/);
  clear(tomorrow);
  clear(tomorrow);
  clear(tomorrow);
  assert.match(markRecord(store, new Date(2027, 0, 5)), /0\/3 moments · Marks on this device: 2/);
});

void test('unavailable storage never announces an unsaved mark', (): void => {
  const store: KeyValueStore = { ...createMemoryStore(), write: (): boolean => false };
  assert.equal(earnMark(store, tonight, 'resolved', [1], 1), null);
});

void test('correcting a future device date keeps earned marks and reopens today', (): void => {
  const store: KeyValueStore = createMemoryStore();
  for (let i: number = 0; i < 3; i += 1) earnMark(store, tomorrow, 'resolved', [1], 1);
  assert.equal(earnMark(store, tonight, 'resolved', [1], 1), 'Daily Storm Mark · 1/3 moments');
  assert.match(markRecord(store, tonight), /Marks on this device: 1/);
});
