import assert from 'node:assert/strict';
import { test } from 'node:test';
import walls from '../../data/cave-walls.json' with { type: 'json' };
import { readCaveWalls } from './cave-walls.ts';
import { loadContent } from './content.ts';

void test('every cave wall belongs to a shipped zone and wears a known surface', (): void => {
  const content = loadContent();
  const looks = readCaveWalls(walls);
  assert.ok(looks.size > 0);
  for (const look of looks.values()) {
    assert.ok(content.zones.has(look.id), look.id);
    assert.ok(content.surfaces.has(look.surface), look.surface);
    assert.ok(look.tall > look.low, look.id);
  }
});

void test('a wall with no height is refused', (): void => {
  const sample = walls[0];
  assert.ok(sample);
  assert.throws((): void => { readCaveWalls([{ ...sample, tall: 0 }]); });
});
