import assert from 'node:assert/strict';
import { test } from 'node:test';
import profiles from '../../data/landscapes.json' with { type: 'json' };
import { loadContent } from './content.ts';
import { readLandscapes } from './landscapes.ts';

void test('landscape treatments cover all shipped zones and reject invalid spans and duplicate keys', (): void => {
  const landscapes = readLandscapes(profiles);
  assert.deepEqual([...landscapes.keys()].toSorted(), [...loadContent().zones.keys()].toSorted());
  const sample = profiles[0];
  assert.ok(sample);
  assert.throws((): void => { readLandscapes([{ ...sample, span: 0 }]); });
  assert.throws((): void => { readLandscapes([sample, sample]); });
});
