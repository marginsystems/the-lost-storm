import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import type { ClickLanding, TerrainSight } from './terrain-sight.ts';
import { clickLanding, createTerrainSight } from './terrain-sight.ts';

const content: Content = loadContent();
const RIM = { x: 16.5, z: 9.5 } as const;
const HERO = { x: 16.5, z: 12.5 } as const;
const NEAR = 0.2;

void test('a click on the far rim of a raised shelf lands on the rim, not on the low floor past its edge', (): void => {
  const zone: ZoneDef | undefined = content.zones.get('hideout');
  assert.ok(zone !== undefined);
  const sight: TerrainSight | null = createTerrainSight(zone);
  assert.ok(sight !== null);
  const landing: ClickLanding = clickLanding(sight, zone, HERO, RIM, null, 'floor');
  assert.ok(landing.miss < NEAR, `the click at the rim landed ${landing.miss.toFixed(2)} m off it`);
});
