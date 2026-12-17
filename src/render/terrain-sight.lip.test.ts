import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import type { NavGrid } from '../../sim/nav/grid.ts';
import { buildNavGrid, isWalkable } from '../../sim/nav/grid.ts';
import { floorAt } from '../../sim/nav/terrain.ts';
import { CUTAWAY } from './prop-cutaway.ts';
import type { ClickLanding, FloorSpot, TerrainSight } from './terrain-sight.ts';
import { clickHeight, clickLanding, createTerrainSight } from './terrain-sight.ts';
import { liftAt } from './terrain-lift.ts';

const LIP = {
  near: 1.5,
  onTerrace: 0.25,
  terraceBand: 0.1,
  away: [1.5, 3],
  turns: 8,
  grain: 0.25,
  slack: 1e-4,
  ledge: { fromX: 70, toX: 75, fromZ: 134, toZ: 136, step: 0.5 },
} as const;

const content: Content = loadContent();

function zoneOf(id: string): ZoneDef {
  const zone: ZoneDef | undefined = content.zones.get(id);
  assert.ok(zone !== undefined);
  return zone;
}

function sightOf(zone: ZoneDef): TerrainSight {
  const sight: TerrainSight | null = createTerrainSight(zone);
  assert.ok(sight !== null);
  return sight;
}

function heroesAround(grid: NavGrid, spot: FloorSpot): FloorSpot[] {
  const heroes: FloorSpot[] = [];
  for (const away of LIP.away) {
    for (let turn: number = 0; turn < LIP.turns; turn += 1) {
      const angle: number = (turn / LIP.turns) * Math.PI * 2;
      const hero: FloorSpot = { x: spot.x + Math.cos(angle) * away, z: spot.z + Math.sin(angle) * away };
      if (isWalkable(grid, hero.x, hero.z)) heroes.push(hero);
    }
  }
  return heroes;
}

void test('a click on the hero’s floor at the lip of a raised Hideout terrace lands on the terrace, not on the floor below it', (): void => {
  const zone: ZoneDef = zoneOf('hideout');
  const sight: TerrainSight = sightOf(zone);
  const pairs: readonly (readonly [FloorSpot, FloorSpot])[] = [
    [{ x: 19.5, z: 9.5 }, { x: 16.5, z: 9.5 }],
    [{ x: 16.5, z: 12.5 }, { x: 16.5, z: 9.5 }],
    [{ x: 16.5 + 1.5 * Math.SQRT2, z: 10.5 + 1.5 * Math.SQRT2 }, { x: 16.5, z: 10.5 }],
    [{ x: 16.5, z: 13.5 }, { x: 16.5, z: 10.5 }],
  ];
  for (const [hero, target] of pairs) {
    const landing: ClickLanding = clickLanding(sight, zone, hero, target, null, 'floor');
    assert.ok(landing.miss <= LIP.onTerrace, `a click on ${target.x},${target.z} from a hero at ${hero.x.toFixed(2)},${hero.z.toFixed(2)} lands ${landing.miss.toFixed(2)} m away`);
    const terrace: number = liftAt(zone, target.x, target.z);
    assert.ok(Math.abs(landing.height - terrace) <= LIP.terraceBand, `a click on ${target.x},${target.z} lands at ${landing.height.toFixed(2)} m, off the terrace at ${terrace.toFixed(2)} m`);
  }
});

void test('the click surface over walkable terrain never sits below the floor the hero stands on', (): void => {
  const zone: ZoneDef = zoneOf('hideout');
  const height: (x: number, z: number) => number = clickHeight(zone);
  const width: number = (zone.tiles[0]?.length ?? 0) * zone.cellSize;
  const depth: number = zone.tiles.length * zone.cellSize;
  let checked: number = 0;
  for (let z: number = LIP.grain / 2; z < depth; z += LIP.grain) {
    for (let x: number = LIP.grain / 2; x < width; x += LIP.grain) {
      const surface: number = height(x, z);
      if (Number.isNaN(surface) || !floorAt(zone, x, z)) continue;
      checked += 1;
      assert.ok(surface >= liftAt(zone, x, z) - LIP.slack, `the click surface at ${x},${z} is ${surface.toFixed(3)}, under the floor at ${liftAt(zone, x, z).toFixed(3)}`);
    }
  }
  assert.ok(checked > 0);
});

void test('every walkable square metre on the Hourfall ledge over the east ramp takes a click from a hero on the ramp below, with the window open', (): void => {
  const zone: ZoneDef = zoneOf('under_hall');
  const sight: TerrainSight = sightOf(zone);
  const grid: NavGrid = buildNavGrid(zone, content.props, content.surfaces, content.player.radius);
  const { fromX, toX, fromZ, toZ, step } = LIP.ledge;
  let windowed: number = 0;
  for (let z: number = fromZ; z <= toZ; z += step) {
    for (let x: number = fromX; x <= toX; x += step) {
      if (!isWalkable(grid, x, z)) continue;
      const target: FloorSpot = { x, z };
      for (const hero of heroesAround(grid, target)) {
        for (const radius of [CUTAWAY.radius, CUTAWAY.widest]) {
          const landing: ClickLanding = clickLanding(sight, zone, hero, target, radius, 'floor');
          if (!landing.windowed) continue;
          windowed += 1;
          assert.ok(landing.miss <= LIP.near || landing.nearer, `a click on ${x},${z} inside the window of a hero at ${hero.x.toFixed(2)},${hero.z.toFixed(2)} lands ${landing.miss.toFixed(2)} m away`);
        }
      }
    }
  }
  assert.ok(windowed > 0);
});
