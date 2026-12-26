import type { ZonePack, ZonePoint, ZoneProp } from '../content/zone-types.ts';
import { within } from '../math.ts';
import { terrainHash } from '../nav/terrain.ts';
import type { Floor, Fork } from './descent-path.ts';

const VERGE = {
  packClear: 5, startClear: 5, propClear: 3.5, gateClear: 5, arenaClear: 10, groupClear: 12,
  quarterTurn: 90, tilt: 16, fullTurn: 360,
  pairs: [
    { main: 'cave_plank_pile', detail: 'cave_pickaxe_heads', spacing: 1.66 },
    { main: 'cave_moss_a', detail: 'cave_shroom_red', spacing: 1.13 },
    { main: 'cave_slab_pile', detail: 'cave_shield_broken', spacing: 1.61 },
    { main: 'cave_ribcage', detail: 'cave_chain_coil', spacing: 1.28 },
  ],
} as const;

interface Site {
  readonly first: ZonePoint;
  readonly second: ZonePoint;
  readonly score: number;
}

export function dressVerge(rows: readonly (readonly string[])[], props: ZoneProp[], packs: readonly ZonePack[], floor: Pick<Floor, 'forks' | 'arena'>, start: ZonePoint, cell: number): void {
  const groups: ZonePoint[] = [];
  const gates: ZonePoint[] = floor.forks.flatMap(({ cut, left, right }: Fork): ZonePoint[] => [{ x: left, z: cut }, { x: right, z: cut }]);
  let previous = -1;
  const clear = (point: ZonePoint): boolean =>
    !within(start, point, VERGE.startClear) && !packs.some((pack: ZonePack): boolean => within(pack, point, VERGE.packClear))
    && !gates.some((gate: ZonePoint): boolean => within(gate, point, VERGE.gateClear))
    && !groups.some((group: ZonePoint): boolean => within(group, point, VERGE.groupClear))
    && !props.some((prop: ZoneProp): boolean => within(prop, point, VERGE.propClear));
  const dressSide = (lower: number, upper: number, side: number): void => {
    const pick = Math.floor(terrainHash(upper, start.x + side, start.z) * VERGE.pairs.length);
    const next = pick === previous ? (pick + 1) % VERGE.pairs.length : pick;
    const pair = VERGE.pairs[next];
    if (pair === undefined) return;
    let best: Site | undefined;
    for (let row = Math.ceil(lower / cell - 0.5); (row + 0.5) * cell < upper; row += 1) {
      const line = rows[row];
      if (line === undefined || !line.includes('r')) continue;
      const centre = (line.indexOf('r') + line.lastIndexOf('r')) / 2;
      for (const [col, tile] of line.entries()) {
        if (tile !== 'v' || (col - centre) * side <= 0) continue;
        const roads = [line[col - 1], line[col + 1], rows[row - 1]?.[col], rows[row + 1]?.[col]].filter((near: string | undefined): boolean => near === 'r');
        if (roads.length === 0) continue;
        const first: ZonePoint = { x: (col + 0.5) * cell, z: (row + 0.5) * cell };
        const score = roads.length + terrainHash(col, row, start.z);
        if ((best?.score ?? 0) >= score || !clear(first)) continue;
        for (const [dx, dz] of [[side, 0], [0, 1], [-side, 0], [0, -1]] as const) {
          if (rows[row + dz]?.[col + dx] !== 'v') continue;
          const second: ZonePoint = { x: first.x + dx * pair.spacing, z: first.z + dz * pair.spacing };
          if (second.z < lower || second.z >= upper || !clear(second)) continue;
          best = { first, second, score };
          break;
        }
      }
    }
    if (best === undefined) return;
    const { first, second } = best;
    const angle = terrainHash(first.x, first.z, start.z) * VERGE.fullTurn;
    const tilt = (terrainHash(second.x, second.z, start.x) - 0.5) * VERGE.tilt;
    props.push({ prop: pair.main, ...first, y: 0, rotationDegrees: Math.floor(angle / VERGE.quarterTurn) * VERGE.quarterTurn + tilt, when: [] });
    props.push({ prop: pair.detail, ...second, y: 0, rotationDegrees: angle, when: [] });
    groups.push(first);
    previous = next;
  };
  const strip = (lower: number, upper: number): void => {
    dressSide(lower, upper, -1);
    dressSide(lower, upper, 1);
  };
  for (const [index, fork] of floor.forks.entries()) {
    if (index === 0) strip(fork.cut, start.z + cell);
    const lower = (floor.forks[index + 1]?.cut ?? floor.arena) + VERGE.arenaClear;
    const middle = (lower + fork.cut) / 2;
    strip(middle, fork.cut);
    strip(lower, middle);
  }
}
