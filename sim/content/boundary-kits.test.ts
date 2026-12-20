import assert from 'node:assert/strict';
import { test } from 'node:test';
import raw from '../../data/boundary-kits.json' with { type: 'json' };
import { BOUNDARY_KITS, readBoundaryKits } from './boundary-kits.ts';
import { loadContent } from './content.ts';

const content = loadContent();

void test('every boundary kit is dressed in surfaces that exist', (): void => {
  for (const boundary of BOUNDARY_KITS.values()) {
    for (const surface of Object.values(boundary.kit.surfaces)) assert.ok(content.surfaces.has(surface), `${boundary.id}: ${surface}`);
  }
});

void test('a kit with no course, a repeated zone or a missing bank flag is refused', (): void => {
  const sample = raw[0];
  assert.ok(sample);
  const { weatheredBank, ...unmarked } = sample;
  assert.equal(weatheredBank, true);
  assert.throws((): void => { readBoundaryKits([{ ...sample, courses: [] }]); }, /at least one course/);
  assert.throws((): void => { readBoundaryKits([sample, sample]); }, /duplicate id/);
  assert.throws((): void => { readBoundaryKits([unmarked]); }, /weatheredBank/);
});
