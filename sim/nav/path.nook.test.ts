import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, ZoneDef } from '../content/types.ts';
import type { ReadonlyVec2, Vec2 } from '../math.ts';
import type { NavGrid } from './grid.ts';
import { buildNavGrid, cellIndex, isWalkable, lineWalkable } from './grid.ts';
import { findPath, reachFrom } from './path.ts';

const content: Content = loadContent();
const HALL: ZoneDef = must(content.zones.get('hall_of_time'), 'the Hall');
const grid: NavGrid = buildNavGrid(HALL, content.props, content.surfaces, content.player.radius);

const NOOK = { corner: { x: 33.9028, z: 9.3582 }, middle: { x: 34, z: 30 }, step: 0.1, mouth: 0.75 } as const;

function walks(from: ReadonlyVec2, path: readonly Vec2[]): boolean {
  return path.length > 0 && path.every((point: Vec2, index: number): boolean => lineWalkable(grid, path[index - 1] ?? from, point));
}

void test('a hero in the corner of the Hall whose nearest cell is a nook with no way out still finds the way to the middle', (): void => {
  assert.ok(isWalkable(grid, NOOK.corner.x, NOOK.corner.z));
  const path: Vec2[] = findPath(grid, NOOK.corner, NOOK.middle);
  assert.ok(walks(NOOK.corner, path));
  assert.deepEqual(path.at(-1), { x: NOOK.middle.x, z: NOOK.middle.z });
});

void test('everywhere a hero can stand in the Hall within a step of open ground, a click on its middle finds a way there', (): void => {
  const open: Uint8Array = reachFrom(grid, NOOK.middle);
  const besideOpen = (at: ReadonlyVec2): boolean => [-NOOK.mouth, 0, NOOK.mouth].some((dx: number): boolean => [-NOOK.mouth, 0, NOOK.mouth].some((dz: number): boolean => open[cellIndex(grid, at.x + dx, at.z + dz)] === 1 && lineWalkable(grid, at, { x: at.x + dx, z: at.z + dz })));
  const stuck: string[] = [];
  let stood: number = 0;
  for (let x: number = 0; x < grid.columns * grid.cellSize; x += NOOK.step) {
    for (let z: number = 0; z < grid.rows * grid.cellSize; z += NOOK.step) {
      const at: Vec2 = { x, z };
      if (!isWalkable(grid, x, z) || grid.walkable[cellIndex(grid, x, z)] === 1 || !besideOpen(at)) continue;
      stood += 1;
      if (findPath(grid, at, NOOK.middle).length === 0) stuck.push(`${x.toFixed(1)}, ${z.toFixed(1)}`);
    }
  }
  assert.ok(stood > 0);
  assert.deepEqual(stuck, []);
});
