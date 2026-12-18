import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RAW_CONTENT, loadContent } from './content.ts';
import { regionSources, withRegions } from './regions.ts';
import type { RawContent } from './parse.ts';
import { readSave, toSave } from '../save.ts';
import { played } from '../../test/save-support.ts';

const id: string = 'expedition_sample';
const sample = { host: 'under_hall', place: { x: 615, y: 540 }, zone: { id }, quest: { id }, exit: { id, to: id }, props: [] };

void test('regional data adds a door without mutating the shared base', (): void => {
  assert.equal(regionSources([sample]).get(id), sample.host);
  assert.equal(withRegions(RAW_CONTENT, []), RAW_CONTENT);
  const added: RawContent = withRegions(RAW_CONTENT, [sample]);
  assert.equal(added.zones.length, RAW_CONTENT.zones.length + 1);
  assert.deepEqual(added.zones.at(-1), sample.zone);
  assert.throws((): RawContent => withRegions(RAW_CONTENT, [sample, sample]), /duplicate host exit/);
  assert.throws((): RawContent => withRegions(RAW_CONTENT, [{ ...sample, host: 'unknown' }]), /unknown host/);
  assert.throws((): RawContent => withRegions(RAW_CONTENT, [{ ...sample, quest: {} }]), /matching expedition/);
});

void test('a missing expedition is unreadable instead of silently losing progress', (): void => {
  const save = toSave(played());
  const content = loadContent();
  assert.ok(readSave(content, save));
  assert.equal(readSave(content, { ...save, zone: id }), null);
  assert.equal(readSave(content, { ...save, visited: [id] }), null);
  assert.equal(readSave(content, { ...save, quests: { [id]: 1 } }), null);
});
