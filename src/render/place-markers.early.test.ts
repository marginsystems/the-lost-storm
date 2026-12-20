import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import { wayHomePlace } from '../../sim/content/markers.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import { buildDescent } from '../../sim/world/descent-path.ts';
import { townZone } from '../../sim/world/zones.ts';
import { wayHomeModel } from './place-markers.ts';

const content: Content = loadContent();

void test('a floor whose boss leaves a way home asks for that model while it loads, not when the boss falls', (): void => {
  const arena: ZoneDef = must(content.zones.get('the_threshold'), 'arena');
  const host: ZoneDef = must(content.zones.get('dam_of_hours'), 'host');
  const floor: ZoneDef = buildDescent(content, host, { zone: host.id, depth: 1, pins: [], route: { layout: 2, seed: 1, choices: [] } });
  const model: string = must(wayHomePlace(content, { x: 0, z: 0 }), 'way home place').kind.model;
  assert.equal(wayHomeModel(content, arena), model);
  assert.equal(wayHomeModel(content, floor), model);
});

void test('a place where no boss way opens asks for nothing early', (): void => {
  assert.equal(wayHomeModel(content, must(content.zones.get('under_hall_2'), 'caves')), null);
  assert.equal(wayHomeModel(content, townZone(content)), null);
  for (const zone of content.zones.values()) if (zone.duel !== null) assert.equal(wayHomeModel(content, zone), null);
});
