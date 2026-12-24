import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Mesh } from 'three';
import { MeshStandardMaterial } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import { drained } from '../../sim/work.ts';
import { caveViews } from '../../test/cave-view-support.ts';
import { must } from '../../test/support.ts';
import { QUALITY_TIERS } from '../mobile/quality.ts';
import { caveWallLook } from './cave-wall-look.ts';
import type { WallLists, WallLooks } from './cave-wall-parts.ts';
import { wallPartMeshes } from './cave-wall-parts.ts';
import type { WallShadow, WallTile } from './cave-wall-shadow.ts';
import { WALL_SHADOW, wallShadow, wallTiles } from './cave-wall-shadow.ts';
import type { WallBatch } from './cave-walls.ts';
import { caveWallBatches, wallGeometry } from './cave-walls.ts';
import { casterSimplifierReady } from './shadow-caster.ts';
import { STAGE } from './stage.ts';

interface LevelShadow {
  readonly id: string;
  readonly wall: number;
  readonly shadow: number;
  readonly thrown: number;
}

const LEVELS: readonly LevelShadow[] = [
  { id: 'under_hall', wall: 198080, shadow: 111914, thrown: 16099 },
  { id: 'under_hall_2', wall: 215040, shadow: 120432, thrown: 16599 },
  { id: 'under_hall_3', wall: 232960, shadow: 128194, thrown: 20477 },
];
const CONTENT: Content = loadContent();
const SPREAD: number = 0.01;

function levelBatches(id: string): readonly WallBatch[] {
  const zone: ZoneDef = must(CONTENT.zones.get(id), id);
  return drained(caveWallBatches(zone, must(caveWallLook(zone), 'cave walls')));
}

const EARLY: WallBatch = must(levelBatches('under_hall')[0], 'tile');
const UNREADY: WallTile = must(drained(wallTiles([EARLY], true))[0], 'tile');

function shadowOf(batch: WallBatch): WallShadow {
  return must(wallShadow(batch.indices, batch.positions), 'shadow');
}

function placeOf(positions: readonly number[], vertex: number): string {
  return positions.slice(vertex * 3, vertex * 3 + 3).join(',');
}

function borderEdges(indices: ArrayLike<number>, positions: readonly number[]): ReadonlySet<string> {
  const seen: Map<string, number> = new Map<string, number>();
  for (let at: number = 0; at < indices.length; at += 3) {
    const corners: readonly string[] = [0, 1, 2].map((corner: number): string => placeOf(positions, must(indices[at + corner], 'corner')));
    corners.forEach((from: string, corner: number): void => {
      const to: string = must(corners[(corner + 1) % 3], 'corner');
      if (from === to) return;
      const edge: string = [from, to].toSorted().join('|');
      seen.set(edge, (seen.get(edge) ?? 0) + 1);
    });
  }
  return new Set<string>([...seen].filter(([, count]: [string, number]): boolean => count === 1).map(([edge]: [string, number]): string => edge));
}

void test('before the simplifier is there a wall throws its shadow with every triangle', (): void => {
  const { lists } = UNREADY;
  assert.deepEqual([lists.shadowFrom, lists.shadow, lists.indices.length], [0, EARLY.indices.length, EARLY.indices.length]);
});

void test('a device that draws no shadows builds and carries no list for them', (): void => {
  const { lists } = must(drained(wallTiles([EARLY], false))[0], 'tile');
  assert.deepEqual([lists.shadowFrom, lists.shadow, lists.indices.length], [0, EARLY.indices.length, EARLY.indices.length]);
  assert.equal(QUALITY_TIERS.mobile.shadows, false);
  assert.equal(QUALITY_TIERS.desktop.shadows, true);
});

void test('the shadow may leave the rock by less than one point of the shadow map', async (): Promise<void> => {
  assert.equal(await casterSimplifierReady(), true);
  const texel: number = (2 * STAGE.shadowExtent) / STAGE.shadowSize;
  assert.ok(WALL_SHADOW.error < texel);
  for (const { id } of LEVELS) for (const batch of levelBatches(id)) assert.ok(shadowOf(batch).error <= WALL_SHADOW.error + 1e-6);
});

void test('two tiles still meet without a gap: every open edge of a tile is in its shadow list, and no new one', async (): Promise<void> => {
  assert.equal(await casterSimplifierReady(), true);
  for (const { id } of LEVELS) {
    for (const batch of levelBatches(id)) {
      const wall: ReadonlySet<string> = borderEdges(batch.indices, batch.positions);
      const thrown: ReadonlySet<string> = borderEdges(shadowOf(batch).indices, batch.positions);
      assert.ok(wall.size > 0);
      assert.equal(thrown.size, wall.size);
      assert.ok([...wall].every((edge: string): boolean => thrown.has(edge)));
    }
  }
});

void test('the shadow list of each cave level holds little more than half of the wall, and the screen keeps all of it', async (): Promise<void> => {
  assert.equal(await casterSimplifierReady(), true);
  for (const { id, wall, shadow } of LEVELS) {
    const tiles: readonly WallTile[] = drained(wallTiles(levelBatches(id), true));
    const total = (count: (tile: WallTile) => number): number => tiles.reduce((sum: number, tile: WallTile): number => sum + count(tile), 0) / 3;
    assert.equal(total(({ lists }: WallTile): number => lists.body + lists.foot), wall);
    assert.equal(total(({ batch }: WallTile): number => batch.indices.length), wall);
    const thrown: number = total(({ lists }: WallTile): number => lists.shadow);
    assert.ok(Math.abs(thrown - shadow) <= shadow * SPREAD, `${id}: ${thrown}`);
    for (const { lists } of tiles) {
      assert.equal(lists.shadowFrom, lists.body + lists.foot);
      assert.equal(lists.indices.length, lists.shadowFrom + lists.shadow);
    }
  }
});

void test('a frame throws the shadow of the rock near the hero with little more than half the triangles', async (): Promise<void> => {
  assert.equal(await casterSimplifierReady(), true);
  const looks: WallLooks = { body: new MeshStandardMaterial(), foot: new MeshStandardMaterial() };
  for (const { id, thrown } of LEVELS) {
    const lists: Map<Mesh, WallLists> = new Map<Mesh, WallLists>();
    for (const tile of drained(wallTiles(levelBatches(id), true))) {
      const body: Mesh = must(wallPartMeshes(wallGeometry({ ...tile.batch, indices: tile.lists.indices }), tile.lists, looks)[0], 'body');
      lists.set(body, tile.lists);
    }
    const { shadow } = caveViews(must(CONTENT.zones.get(id), id), [...lists.keys()], (mesh: Mesh): number => must(lists.get(mesh), 'lists').shadow / 3);
    assert.ok(Math.abs(shadow.triangles - thrown) <= thrown * SPREAD, `${id}: ${shadow.triangles} triangles in ${shadow.draws} draws`);
  }
});
