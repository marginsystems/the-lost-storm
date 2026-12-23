import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import type { BarrierPiece } from '../nav/barrier.ts';
import { barrierPieces } from '../nav/barrier.ts';
import { isFloorCell } from '../nav/layout.ts';
import { loadContent } from './content.ts';
import type { PropDef } from './prop-types.ts';
import type { Content, ZoneDef, ZoneProp } from './types.ts';

const HALL = { sides: [20, 40], from: 8, to: 74, dark: 12, camera: ['south', 'east'] } as const;
const BOULDERS: readonly string[] = ['crag_', 'boulder_', 'rock_'];
const CONTENT: Content = loadContent();
const ZONE: ZoneDef = must(CONTENT.zones.get('hall_of_time'), 'hall');

function propOf(id: string): PropDef {
  return must(CONTENT.props.get(id), id);
}

void test('neither long side of the Hall ever leaves the hero far from a fire', (): void => {
  const fires: readonly ZoneProp[] = ZONE.props.filter((placed: ZoneProp): boolean => propOf(placed.prop).light !== null);
  for (const z of HALL.sides) {
    for (let x: number = HALL.from; x <= HALL.to; x += 1) {
      const nearest: number = Math.min(...fires.map((fire: ZoneProp): number => Math.hypot(fire.x - x, fire.z - z)));
      assert.ok(nearest <= HALL.dark, `${nearest.toFixed(1)} m to the next fire at ${String(x)}, ${String(z)}`);
    }
  }
});

void test('what lies on the floor of the Hall is its own fallen stone, never a boulder', (): void => {
  const boulders: readonly string[] = ZONE.props
    .filter((placed: ZoneProp): boolean => isFloorCell(ZONE, Math.floor(placed.x / ZONE.cellSize), Math.floor(placed.z / ZONE.cellSize)))
    .filter((placed: ZoneProp): boolean => BOULDERS.some((start: string): boolean => placed.prop.startsWith(start)))
    .map((placed: ZoneProp): string => `${placed.prop} at ${String(placed.x)}, ${String(placed.z)}`);
  assert.deepEqual(boulders, []);
});

void test('the edge of the Hall toward the camera is a row of broken masonry in the stone of its walls', (): void => {
  const camera: ReadonlySet<string> = new Set<string>(HALL.camera);
  const front: readonly BarrierPiece[] = barrierPieces(ZONE, CONTENT.props).filter((piece: BarrierPiece): boolean => piece.row === 0 && camera.has(piece.side));
  assert.ok(front.length > 0);
  assert.deepEqual([...new Set(front.map((piece: BarrierPiece): string | undefined => propOf(piece.prop).surfaces['stone']))], ['cut_block']);
});
