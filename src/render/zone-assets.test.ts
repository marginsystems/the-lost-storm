import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef, ZoneExit } from '../../sim/content/types.ts';
import type { World } from '../../sim/world/types.ts';
import type { RaisesFrom } from '../mobile/quality.ts';
import { worldIn } from '../../test/support.ts';
import { areaToRaise, momentSurfaces, neighbourZones, nextAreaOf, zoneModels, zoneProps, zonesToHold, zoneSurfaces } from './zone-assets.ts';

const content: Content = loadContent();

function anyZone(): ZoneDef {
  const zone: ZoneDef | undefined = content.zones.values().next().value;
  if (zone === undefined) throw new Error('no zones');
  return zone;
}

void test('a zone lists its wall pieces and placed props, and the models they use', (): void => {
  const zone: ZoneDef = anyZone();
  const props: string[] = zoneProps(zone);
  if (zone.walls !== null) assert.ok(props.includes(zone.walls.low));
  for (const placed of zone.props) assert.ok(props.includes(placed.prop));
  const models: Set<string> = zoneModels(content, zone);
  for (const propId of props) {
    const model: string | undefined = content.props.get(propId)?.model;
    if (model !== undefined) assert.ok(models.has(model));
  }
});

void test('a zone keeps its floors, its outside, its props and every attachment surface', (): void => {
  for (const zone of content.zones.values()) {
    const kept: Set<string> = zoneSurfaces(content, zone);
    for (const id of Object.values(zone.floors)) assert.ok(kept.has(id));
    if (zone.outside !== null) assert.ok(kept.has(zone.outside.surface));
    for (const attachment of content.attachments.values()) for (const id of Object.values(attachment.surfaces)) assert.ok(kept.has(id));
    for (const id of kept) assert.ok(content.surfaces.has(id), `${zone.id} keeps unknown surface ${id}`);
  }
});

void test('the zones next to a zone are the ones its exits and its flash lead to, without itself', (): void => {
  for (const zone of content.zones.values()) {
    const near: readonly ZoneDef[] = neighbourZones(content, zone, null);
    const targets: Set<string> = new Set<string>([...zone.exits.map((exit: ZoneExit): string => exit.to), ...(zone.flash === null ? [] : [zone.flash.into])].filter((id: string): boolean => id !== zone.id));
    assert.deepEqual(new Set<string>(near.map((found: ZoneDef): string => found.id)), targets);
  }
});

function nextFrom(zone: string, visited: readonly string[], prepare: (world: World) => void = (): void => undefined): string | null {
  const world: World = worldIn(content, zone, 1);
  world.player.visited = [zone, ...visited];
  prepare(world);
  return nextAreaOf(world)?.id ?? null;
}

void test('from the mist the Hall of Time comes next, also while its way is still shut', (): void => {
  assert.equal(nextFrom('between', []), 'hall_of_time');
});

void test('from the mist of a later visit the way that is open comes next, not the first one', (): void => {
  assert.equal(nextFrom('between', ['hall_of_time', 'hideout'], (world: World): void => void (world.player.flags['next_count'] = 'flashed')), 'hideout');
});

function held(zone: string, releaseOthers: boolean, from: RaisesFrom): Set<string> {
  return new Set<string>([...zonesToHold(worldIn(content, zone, 1), releaseOthers, from)].map((found: ZoneDef): string => found.id));
}

void test('a phone in the mist holds on to the Hall it raises there, and to nothing else once it stands in it', (): void => {
  assert.deepEqual(held('between', true, 'mist'), new Set<string>(['between', 'hall_of_time']));
  assert.deepEqual(held('hall_of_time', true, 'mist'), new Set<string>(['hall_of_time']));
});

void test('a computer holds the area it stands in and every one beside it', (): void => {
  const kept: Set<string> = held('hall_of_time', false, 'everywhere');
  for (const id of ['hall_of_time', 'hideout']) assert.ok(kept.has(id), id);
});

function raised(zone: string, from: RaisesFrom): string | null {
  return areaToRaise(worldIn(content, zone, 1), from)?.id ?? null;
}

void test('a device that raises only from the mist raises the Hall there and nothing anywhere else', (): void => {
  assert.equal(raised('between', 'mist'), 'hall_of_time');
  assert.equal(raised('hall_of_time', 'mist'), null);
  assert.equal(raised('hall_of_time', 'everywhere'), 'hideout');
});

void test('elsewhere the first open way the hero has not walked yet comes next, never the mist', (): void => {
  assert.equal(nextFrom('hall_of_time', []), 'hideout');
  assert.equal(nextFrom('hideout', ['hall_of_time']), 'proving_ground');
  assert.equal(nextFrom('under_hall', ['keepers_gate']), 'under_hall_2');
  assert.equal(nextFrom('under_hall', ['keepers_gate', 'under_hall_2']), null);
});

void test('a way that is shut does not count until it opens', (): void => {
  assert.equal(nextFrom('keepers_gate', ['hall_of_time']), null);
  assert.equal(nextFrom('keepers_gate', ['hall_of_time'], (world: World): void => void (world.player.flags['keeper_defeated'] = 'defeated')), 'under_hall');
});

void test('a hero who skipped a level is taken to go deeper, not back to it', (): void => {
  assert.equal(nextFrom('under_hall_3', ['under_hall']), 'lava_depths');
  assert.equal(nextFrom('under_hall_3', ['under_hall', 'lava_depths']), 'under_hall_2');
});

void test('every moment ground and every surface its props are dressed in is kept through a zone release', (): void => {
  const kept: Set<string> = momentSurfaces(content);
  assert.ok(content.moments.defs.size > 0);
  for (const def of content.moments.defs.values()) {
    assert.ok(kept.has(def.ground), def.ground);
    for (const placed of def.props) for (const id of Object.values(content.props.get(placed.prop)?.surfaces ?? {})) assert.ok(kept.has(id), id);
  }
});
