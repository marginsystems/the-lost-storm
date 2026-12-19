import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, zoneOf } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import type { Content, ZoneDef } from './content/types.ts';
import { emptyEquipment } from './items.ts';
import { takenScale } from './item-verdict.ts';
import { computeStats } from './stats.ts';
import type { Threat, ThreatZone } from './threat.ts';
import { mixThreat, packLevelOf, threatNear } from './threat.ts';

const content: Content = loadContent();

void test('a zone threat carries the level of the packs that fight there, and a bare mix carries none', (): void => {
  const eye: ZoneDef = zoneOf(content, 'storm_eye');
  const here: ThreatZone = must(threatNear(content, ['storm_eye'], eye, 56).zones[0], 'zone');
  assert.equal(here.level, packLevelOf(eye));
  const levels: number[] = eye.packs.map((pack): number => pack.level ?? eye.level);
  const level: number = must(here.level, 'level');
  assert.ok(level >= Math.min(...levels) && level <= Math.max(...levels));
  assert.equal(must(mixThreat({ physical: 1, storm: 0, frost: 0, fire: 0, shadow: 0 }).zones[0], 'mix').level, null);
});

void test('armour in the verdict is weighed against the level of the foes in the zone, not the hero', (): void => {
  const stats = { ...computeStats(content, 1, emptyEquipment(), []), armour: 1500 };
  const eye: Threat = threatNear(content, ['storm_eye'], zoneOf(content, 'storm_eye'), 56);
  const bare: Threat = { zones: eye.zones.map((zone: ThreatZone): ThreatZone => ({ ...zone, level: null })) };
  assert.equal(takenScale(content, stats, eye, 56), takenScale(content, stats, eye, 1));
  assert.notEqual(takenScale(content, stats, bare, 56), takenScale(content, stats, eye, 56));
});
