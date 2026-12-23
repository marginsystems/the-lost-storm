import assert from 'node:assert/strict';
import { test } from 'node:test';
import air from '../../data/cave-air.json' with { type: 'json' };
import { readCaveAir } from './cave-air.ts';
import { loadContent } from './content.ts';

void test('every cave air belongs to a shipped zone', (): void => {
  const { zones } = loadContent();
  const looks = readCaveAir(air);
  assert.ok(looks.size > 0);
  for (const id of looks.keys()) assert.ok(zones.has(id), id);
});

void test('air with fewer than no drips is refused', (): void => {
  const sample = air[0];
  assert.ok(sample);
  assert.throws((): void => { readCaveAir([{ ...sample, drips: -1 }]); });
});
