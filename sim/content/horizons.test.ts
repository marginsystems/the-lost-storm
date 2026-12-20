import assert from 'node:assert/strict';
import { test } from 'node:test';
import raw from '../../data/horizons.json' with { type: 'json' };
import { loadContent } from './content.ts';
import { HORIZONS, readHorizons } from './horizons.ts';

const content = loadContent();

void test('every skyline belongs to a shipped zone and is dressed in surfaces that exist', (): void => {
  for (const [id, skyline] of HORIZONS) {
    assert.ok(content.zones.has(id), id);
    for (const horizon of skyline) {
      for (const surface of Object.values(horizon.surfaces)) assert.ok(content.surfaces.has(surface), `${id}: ${surface}`);
    }
  }
});

void test('a skyline turns by degrees and refuses a model with no size', (): void => {
  const sample = raw.still_reach[0];
  assert.ok(sample);
  assert.equal(readHorizons({ somewhere: [{ ...sample, yawDegrees: 90 }] }).get('somewhere')?.[0]?.yaw, Math.PI / 2);
  assert.throws((): void => { readHorizons({ somewhere: [{ ...sample, scale: 0 }] }); }, /above zero/);
});
