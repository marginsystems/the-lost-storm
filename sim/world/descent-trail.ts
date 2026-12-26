import type { ZonePoint } from '../content/zone-types.ts';

export interface TrailCourt extends ZonePoint {
  readonly island: boolean;
  readonly side: number;
}

const TRACK = {
  through: [0, 0, 1, 1, 1],
  around: [0, 2, 3, 4, 4],
  steps: [[0, 0], [0, -1], [0, 1], [-1, 0], [1, 0]],
} as const;

export function wearTrail(rows: string[][], track: readonly ZonePoint[], courts: readonly TrailCourt[], stair: ZonePoint, approach: number): void {
  const wear = (x: number, z: number): void => {
    for (const [dx, dz] of TRACK.steps) {
      const line = rows[z + dz];
      const col = x + dx;
      if (line !== undefined && line[col] !== undefined && line[col] !== ' ') line[col] = 'r';
    }
  };
  for (const { x, z } of track) wear(x, z);
  for (const { x, z, island, side } of courts) {
    const offsets = island ? TRACK.around : TRACK.through;
    for (const [step, offset] of offsets.entries()) {
      const column = x - side * offset;
      const distance = offsets.length - 1 - step;
      wear(column, z + distance);
      wear(column, z - distance);
    }
  }
  for (let step = 0; step <= approach; step += 1) wear(stair.x, stair.z + step);
  for (const [z, row] of rows.entries()) {
    for (const [x, tile] of row.entries()) {
      if (tile !== 'r') continue;
      if (row[x - 1] === ' ' || row[x + 1] === ' ' || rows[z - 1]?.[x] === ' ' || rows[z + 1]?.[x] === ' ') row[x] = 'v';
    }
  }
}
