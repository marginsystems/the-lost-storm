import type { MonsterDef, ZoneDef, ZonePack } from '../content/types.ts';
import type { ZoneProp } from '../content/zone-types.ts';
import type { Rng } from '../rng.ts';
import type { Floor, Fork, PATH } from './descent-path.ts';
import { dressVerge } from './descent-verge.ts';
import { wearTrail, type TrailCourt } from './descent-trail.ts';
import { setting } from './descent-scene.ts';

interface Composition extends Pick<ZoneDef, 'tiles' | 'floors' | 'outside' | 'playerStart' | 'props' | 'packs'> {
  readonly floor: Floor;
  readonly stair: Site;
}

interface Site {
  readonly x: number;
  readonly z: number;
}

const WIDTH = 85;
const SUMMIT = 12;
const STAIR_BACK = 5;
const AXIS = 42;
const COURTS = ['island', 'terrace', 'gallery', 'crossing', 'hollow'] as const;

function mix(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

export function smallVoids(rows: readonly (readonly string[] | string)[]): Site[] {
  const width = rows[0]?.length ?? 0;
  const seen = new Uint8Array(width * rows.length);
  const gaps: Site[] = [];
  for (let index = 0; index < seen.length; index += 1) {
    if (seen[index] === 1 || rows[Math.floor(index / width)]?.[index % width] !== ' ') continue;
    const first = { x: index % width, z: Math.floor(index / width) };
    const pocket: Site[] = [first];
    seen[index] = 1;
    let broad = false;
    let outside = false;
    for (const { x, z } of pocket) {
      if (x === 0 || x === width - 1 || z === 0 || z === rows.length - 1) outside = true;
      if (rows[z]?.[x + 1] === ' ' && rows[z + 1]?.[x] === ' ' && rows[z + 1]?.[x + 1] === ' ') broad = true;
      for (const [dx, dz] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as const) {
        const next = (z + dz) * width + x + dx;
        if (seen[next] === 1 || rows[z + dz]?.[x + dx] !== ' ') continue;
        seen[next] = 1;
        pocket.push({ x: x + dx, z: z + dz });
      }
    }
    if (!outside && (!broad || pocket.length < 9)) gaps.push(...pocket);
  }
  return gaps;
}

function smoothBanks(rows: string[][]): void {
  const open = (x: number, z: number): boolean => (rows[z]?.[x] ?? ' ') !== ' ';
  let changed: boolean;
  do {
    changed = false;
    for (const [z, row] of rows.entries()) {
      for (const [x, tile] of row.entries()) {
        if (tile !== ' ') continue;
        if ((open(x - 1, z) && open(x + 1, z)) || (open(x, z - 1) && open(x, z + 1))) {
          row[x] = 'v';
          changed = true;
        }
      }
    }
  } while (changed);
  for (const { x, z } of smallVoids(rows)) {
    const row = rows[z];
    if (row !== undefined) row[x] = 'v';
  }
}

export function composeFloor(id: string, enemies: readonly MonsterDef[], rng: Rng, count: number, path: typeof PATH): Composition {
  const scene = setting(id, rng.chance(0.5));
  const hourfall = scene.id === 'hourfall_cloister' || scene.id === 'hourfall_quarry';
  const track: Site[] = [];
  const courts: TrailCourt[] = [];
  const lengths = Array.from({ length: count }, (): number => rng.int(29, 36));
  const start = SUMMIT + 10 + lengths.reduce((a: number, b: number): number => a + b, 0);
  const rows = Array.from({ length: start + 8 }, (): string[] => Array.from({ length: WIDTH }, (): string => ' '));
  const props: ZoneProp[] = [];
  const packs: ZonePack[] = [];
  const forks: Fork[] = [];
  const powers: string[] = [...path.powers];
  const at = (n: number): number => (n + 0.5) * path.cell;
  const place = (prop: string, x: number, z: number, rotationDegrees: number = 0): void => {
    props.push({ prop, x: at(x), z: at(z), y: 0, rotationDegrees, when: [] });
  };
  const party = (x: number, z: number): void => {
    const enemy = enemies[rng.int(0, enemies.length - 1)];
    if (enemy !== undefined) packs.push({ x: at(x), z: at(z), members: [{ monster: enemy.id, count: rng.int(3, 5), mods: [] }], when: [] });
  };
  const stamp = (x: number, z: number, rx: number, rz: number, tile: string, power: number = 2): void => {
    for (let dz = -rz; dz <= rz; dz += 1) {
      const row = rows[z + dz];
      if (row === undefined) continue;
      for (let dx = -rx; dx <= rx; dx += 1) {
        if (Math.abs(dx / rx) ** power + Math.abs(dz / rz) ** power > 1.05) continue;
        const col = x + dx;
        if (col >= 0 && col < WIDTH && (tile !== 'v' || row[col] === ' ')) row[col] = tile;
      }
    }
  };
  const trail = (a: Site, b: Site, width: number): void => {
    const steps = Math.max(1, Math.abs(a.x - b.x), Math.abs(a.z - b.z));
    for (let i = 0; i <= steps; i += 1) {
      const x = mix(a.x, b.x, i / steps);
      const z = mix(a.z, b.z, i / steps);
      if (hourfall) track.push({ x, z });
      stamp(x, z, width, width, 'v');
      stamp(x, z, rng.chance(0.2) ? 2 : 1, 1, 'r');
    }
  };
  const cluster = (x: number, z: number, side: number): void => {
    place(scene.landmark, x, z, rng.int(0, 359));
    place(scene.ruin, x - side * 0.7, z + 1.4, rng.int(-30, 30));
    place(scene.rubble, x - side * 1.2, z - 0.7, rng.int(0, 359));
  };
  const origin = AXIS + rng.int(-14, 14);
  let hub: Site = { x: origin, z: start };
  let previous = -1;
  for (const length of lengths) {
    const direction = hub.x < AXIS ? 1 : -1;
    const shift = rng.int(0, 3);
    const endX = shift === 0 ? hub.x + rng.int(-5, 5) : AXIS + direction * rng.int(6, 16);
    const next: Site = { x: Math.max(AXIS - 16, Math.min(AXIS + 16, endX)), z: hub.z - length };
    const crossing: Site = { x: mix(hub.x, next.x, 0.5), z: hub.z - Math.floor(length / 2) };
    const spread = rng.int(9, 16);
    const redLeft = rng.chance(0.5);
    const power = powers.splice(rng.int(0, powers.length - 1), 1)[0] ?? path.powers[0];
    const left = hub.x - rng.int(6, 11);
    const right = hub.x + rng.int(6, 11);
    const cut = hub.z - path.gate;
    forks.push({ cut: at(cut), split: at(hub.x), left: at(left), right: at(right), redLeft, power });
    stamp(hub.x, hub.z, 5, 4, 'v');
    stamp(hub.x, hub.z, 3, 2, 'c');
    if (forks.length > 1) {
      cluster(hub.x - direction * 3, hub.z + 2, -direction);
      place(scene.lamp, hub.x + direction * 3, hub.z - 2);
    }
    for (const side of [-1, 1]) {
      const risk = (side < 0) === redLeft;
      const gate = side < 0 ? left : right;
      const mouth: Site = { x: gate, z: hub.z - 1 };
      trail(hub, mouth, 2);
      trail(mouth, { x: gate, z: cut }, 2);
      for (const edge of [-2, 2]) {
        place(risk ? 'banner_red' : 'banner_blue', gate + edge, cut + 2);
        place(risk ? 'torch' : 'cave_crystal', gate + edge, cut + 1);
      }
      const pick: number = previous < 0 ? rng.int(0, COURTS.length - 1) : (previous + rng.int(1, COURTS.length - 1)) % COURTS.length;
      previous = pick;
      const court = COURTS[pick];
      const z = hub.z - rng.int(14, length - 12);
      const x = Math.max(11, Math.min(WIDTH - 12, crossing.x + side * (spread + rng.int(-1, 2))));
      const exit: Site = { x: next.x + side * rng.int(6, 10), z: next.z + 3 };
      const lower: Site = { x, z: z + 4 };
      const upper: Site = { x, z: z - 4 };
      const gateSite: Site = { x: gate, z: cut - 2 };
      trail({ x: gate, z: cut }, gateSite, 2);
      if (shift === 0 || (shift === 2 && side === direction)) {
        const turn: Site = { x: gate, z: lower.z };
        trail(gateSite, turn, 2);
        trail(turn, lower, 2);
      } else trail(gateSite, lower, 2);
      if (shift === 1) {
        const join: Site = { x: next.x - direction * 5, z: next.z + 7 };
        trail(upper, join, 2);
        trail(join, next, 3);
      } else if (shift === 3 && side === -direction) {
        const quay: Site = { x, z: next.z + 3 };
        trail(upper, quay, 2);
        trail(quay, next, 2);
        cluster(x + side, quay.z, side);
      } else {
        trail(upper, exit, 2);
        trail(exit, next, 2);
      }
      if (shift === 2) trail({ x, z: z + 3 }, crossing, 2);
      const island = court === 'island';
      if (hourfall) courts.push({ x, z, island, side });
      const radius = island ? 7 : court === 'gallery' ? 4 : rng.int(5, 6);
      stamp(x, z, radius, island ? 7 : 6, 'v', court === 'terrace' ? 1.4 : 3);
      stamp(x, z, radius - 2, 4, 'c', court === 'gallery' ? 5 : 2);
      if (island) {
        stamp(x, z, 2, 2, ' ', 4);
        cluster(x, z, side);
      } else if (court === 'crossing') {
        trail({ x: x - side * 3, z }, { x: x + side * 6, z }, 2);
        stamp(x + side * 6, z, 3, 4, 'v');
        cluster(x + side * 7, z, side);
      } else if (court === 'hollow') {
        stamp(x + side * 3, z - 3, 4, 4, 'v');
        stamp(x - side * 3, z + 3, 4, 4, 'v');
        cluster(x + side * 4, z - 4, side);
      } else cluster(x + side * (radius - 1), z, side);
      place(scene.lamp, x - side * (radius - 1), z);
      place(scene.rubble, x - side * (radius - 1), z + 1.1, rng.int(0, 359));
      party(x, z + 3);
      party(x, z - 3);
    }
    if (shift === 2) {
      stamp(crossing.x, crossing.z, 4, 4, 'v');
      stamp(crossing.x, crossing.z, 3, 2, 'c');
      place(scene.lamp, crossing.x, crossing.z - 3);
    }
    hub = next;
    if (hub.z > SUMMIT + 10) party(hub.x, hub.z);
  }
  const middle = hub.x + rng.int(-8, 8);
  trail(hub, { x: middle, z: SUMMIT }, 3);
  const wide = rng.chance(0.5);
  const radius = wide ? 10 : 8;
  const form = rng.chance(0.5) ? 2 : 4;
  stamp(middle, SUMMIT, radius, wide ? 7 : 9, 'v', form);
  stamp(middle, SUMMIT, radius - 2, 6, 'c', form);
  stamp(middle, SUMMIT, 4, 4, 'r');
  if (form === 4) {
    for (const side of [-1, 1]) {
      stamp(middle + side * radius, SUMMIT, 5, 4, 'v');
      stamp(middle + side * radius, SUMMIT, 3, 2, 'c');
      place(scene.lamp, middle + side * (radius + 3), SUMMIT);
    }
  } else if (wide) {
    stamp(middle, SUMMIT - 5, 5, 5, 'v');
    stamp(middle, SUMMIT - 6, 3, 3, 'r');
    cluster(middle, SUMMIT - 8, 1);
  }
  for (const side of [-1, 1]) {
    cluster(middle + side * (radius - 1), SUMMIT, side);
    for (const dz of [-4, 4]) place('great_lamp_lit', middle + side * 5, SUMMIT + dz);
  }
  smoothBanks(rows);
  const floor: Floor = { boundary: scene.boundary, forks, arena: at(SUMMIT + 4), middle: at(middle), fog: new WeakMap() };
  const playerStart: Site = { x: at(origin), z: at(start) };
  if (hourfall) {
    wearTrail(rows, track, courts, { x: middle, z: SUMMIT - STAIR_BACK }, STAIR_BACK);
    dressVerge(rows, props, packs, floor, playerStart, path.cell);
  }
  return {
    floor,
    tiles: rows.map((row: string[]): string => row.join('')),
    floors: { r: scene.road, v: scene.verge, c: scene.court },
    outside: { surface: scene.bank, reach: 3, barrier: null, edge: { props: scene.rim, gap: 1.1, exitClear: 0 } },
    playerStart, stair: { x: at(middle), z: at(SUMMIT - STAIR_BACK) }, props, packs,
  };
}
