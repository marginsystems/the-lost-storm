import type { ZoneDef } from '../../sim/content/types.ts';
import { isFloorCell, zoneColumns, zoneRows } from '../../sim/nav/layout.ts';

export interface GroundMargin {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export const GROUND_MARGIN = { islandReaches: 2 } as const;

export const NO_MARGIN: GroundMargin = { left: 0, top: 0, right: 0, bottom: 0 };

export function groundMargin(zone: ZoneDef, reach: number): GroundMargin {
  const columns: number = zoneColumns(zone);
  const rows: number = zoneRows(zone);
  if ((zone.outside?.barrier ?? null) !== null || Math.max(columns, rows) <= GROUND_MARGIN.islandReaches * reach) return NO_MARGIN;
  let left: number = columns;
  let top: number = rows;
  let right: number = columns;
  let bottom: number = rows;
  for (let row: number = 0; row < rows; row += 1) {
    for (let column: number = 0; column < columns; column += 1) {
      if (!isFloorCell(zone, column, row)) continue;
      left = Math.min(left, column);
      top = Math.min(top, row);
      right = Math.min(right, columns - 1 - column);
      bottom = Math.min(bottom, rows - 1 - row);
    }
  }
  const past = (gap: number): number => Math.max(0, reach - gap);
  return { left: past(left), top: past(top), right: past(right), bottom: past(bottom) };
}
