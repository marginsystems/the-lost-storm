import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LivePlayer } from '../backend/live-protocol.ts';
import { createSupporterMarks } from './supporter-marks.ts';

function player(id: string, tier: 'wayfarer' | 'stormkeeper' | 'warden' | null): LivePlayer {
  const bare: LivePlayer = { id, name: id, username: null, hero: null, worn: {}, x: 0, z: 0, facing: 0 };
  return tier === null ? bare : { ...bare, supporter: { tier, beta: true } };
}

void test('the players present carry the mark they came with, and a new look can give or take it', (): void => {
  const marks = createSupporterMarks();
  marks.handle({ type: 'joined', player: player('wren', 'warden') });
  marks.handle({ type: 'joined', player: player('ash', null) });
  assert.equal(marks.reaches('wren', 'warden'), true);
  assert.equal(marks.reaches('ash', 'wayfarer'), false);
  marks.handle({ type: 'look', id: 'ash', name: null, hero: null, worn: {}, supporter: { tier: 'stormkeeper', beta: false } });
  assert.equal(marks.reaches('ash', 'stormkeeper'), true);
  assert.equal(marks.reaches('ash', 'warden'), false);
  marks.handle({ type: 'look', id: 'wren', name: null, hero: null, worn: {} });
  assert.equal(marks.reaches('wren', 'wayfarer'), false);
  marks.handle({ type: 'left', id: 'ash' });
  assert.equal(marks.reaches('ash', 'wayfarer'), false);
});

void test('leaving the Hideout forgets the others and keeps the own mark', (): void => {
  const marks = createSupporterMarks();
  marks.handle({ type: 'supporter', supporter: { tier: 'warden', beta: true } });
  marks.handle({ type: 'joined', player: player('wren', 'warden') });
  marks.handle({ type: 'away' });
  assert.equal(marks.reaches('wren', 'wayfarer'), false);
  assert.equal(marks.owns('warden'), true);
  marks.handle({ type: 'supporter', supporter: null });
  assert.equal(marks.owns('wayfarer'), false);
  assert.equal(marks.owns(null), true);
});
