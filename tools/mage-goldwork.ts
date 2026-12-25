import { CatmullRomCurve3, OctahedronGeometry, Vector3 } from 'three';
import type { ClothPart, Soup } from './mage-cloth-shape.ts';
import { outermost } from './mage-cloth-shape.ts';
import { carved, piping, placedOn, stud } from './mage-notions.ts';
import { mirrored, mix, sheet, steps, type Spot } from './mage-tailor.ts';

interface Bezel extends ClothPart {
  readonly rigid: true;
}

function rigidEdge(part: ClothPart): Bezel {
  return { ...part, rigid: true };
}

export function isBezel(part: ClothPart): boolean {
  return 'rigid' in part && part.rigid === true;
}

const WORK = {
  mm: 0.001,
  depth: 0.21,
  lift: 2.3,
  segments: 20,
  bright: 'dawn_wire',
  inlay: 'dawn_inlay',
  stone: 'dawn_crystal',
  up: new Vector3(0, 1, 0),
  forward: new Vector3(0, 0, 1),
} as const;

export type Cut = 'halter' | 'cloth' | 'leather' | 'plate' | 'mail' | 'shorts';
type Pair = readonly [x: number, y: number];
type Surface = (x: number, y: number, lift?: number) => Vector3;

function trace(soup: Soup): Surface {
  return (x: number, y: number, lift: number = WORK.lift): Vector3 => {
    const at: Vector3 = new Vector3(x, y, 0).multiplyScalar(WORK.mm);
    const depth: number = outermost(soup, at, WORK.forward, WORK.depth);
    if (depth === 0) throw new Error(`Outside garment at ${x}, ${y}`);
    return at.setZ(depth + lift * WORK.mm);
  };
}

function pathOf(points: readonly Pair[], count: number): readonly Vector3[] {
  const curve: CatmullRomCurve3 = new CatmullRomCurve3(points.map(([x, y]: Pair): Vector3 => new Vector3(x, y, 0)));
  return curve.getSpacedPoints(count);
}

function cord(on: Surface, nodes: readonly Pair[], radius: number, rise: number = WORK.lift, count: number = WORK.segments): ClothPart {
  return piping(WORK.bright, pathOf(nodes, count).map(({ x, y }: Vector3): Vector3 => on(x, y, rise)), radius * WORK.mm);
}

function inset(on: Surface, lower: readonly Pair[], upper: readonly Pair[]): ClothPart[] {
  const low: readonly Vector3[] = pathOf(lower, WORK.segments);
  const high: readonly Vector3[] = pathOf(upper, WORK.segments);
  const grid = steps(5).map((t: number): Vector3[] => low.map((from: Vector3, index: number): Vector3 => {
    const point: Vector3 = from.clone().lerp(high[index] ?? from, t);
    return on(point.x, point.y, 1.6 + Math.sin(t * Math.PI) * 0.8);
  }));
  const face = sheet(WORK.inlay, { grid, facing: -1 }, 7);
  return [face, cord(on, lower, 1.25, 2.9), cord(on, upper, 1.6, 2.9)];
}

function pair(pieces: readonly ClothPart[]): ClothPart[] {
  return [...pieces, ...pieces.map((part: ClothPart): ClothPart => isBezel(part) ? rigidEdge(mirrored(part)) : mirrored(part))];
}

function setting(spot: Spot, across: number, high: number): ClothPart[] {
  const { at, normal } = spot;
  const right: Vector3 = WORK.up.clone().cross(normal).normalize();
  const up: Vector3 = normal.clone().cross(right);
  const corners: Vector3[] = [up.clone().multiplyScalar(high), right.clone().multiplyScalar(across), up.clone().multiplyScalar(-high), right.clone().multiplyScalar(-across)];
  const edge: Vector3[] = corners.map((corner: Vector3): Vector3 => at.clone().addScaledVector(corner, WORK.mm));
  const stone: OctahedronGeometry = new OctahedronGeometry(1).scale(across * WORK.mm, high * WORK.mm, 0.006);
  const jewel: ClothPart = carved(stone, WORK.stone, placedOn(spot, WORK.up, 0.0006));
  const facets = stone.getAttribute('normal');
  const normals: number[] = [];
  const plane = placedOn(spot, WORK.up);
  for (let index: number = 0; index < facets.count; index += 1) normals.push(...new Vector3().fromBufferAttribute(facets, index).transformDirection(plane).toArray());
  const bezel = piping(WORK.bright, edge.flatMap((p: Vector3, i: number): Vector3[] => [p, p.clone().lerp(edge[(i + 1) % edge.length] ?? p, 0.5)]), 0.002, true, 8);
  return [{ ...jewel, normals }, rigidEdge(bezel)];
}

function bodice(on: Surface, cut: Exclude<Cut, 'shorts'>): ClothPart[] {
  const halter: boolean = cut === 'halter';
  const panels: ClothPart[] = [];
  if (halter) {
    panels.push(...inset(on, [[0, 1076], [32, 1063], [60, 1071], [79, 1099], [94, 1132]], [[0, 1076], [33, 1077], [62, 1088], [82, 1107], [94, 1132]]));
    panels.push(cord(on, [[0, 1071], [32, 1054], [55, 1056], [74, 1078]], 0.85));
    panels.push(cord(on, [[23, 1214], [34, 1199], [42, 1183], [43, 1167], [41, 1152], [36, 1136], [31, 1122], [26, 1112], [8, 1100]], 1.9, 3.5, 32));
    panels.push(cord(on, [[4, 1231], [23, 1228], [46, 1220], [53, 1226]], 1.6, 3.5));
  } else {
    panels.push(cord(on, [[3, 1097], [16, 1101], [30, 1112], [39, 1133], [45, 1154], [46, 1177], [45, 1187], [56, 1190], [70, 1187], [81, 1182]], 2, 3.4, 40));
    panels.push(cord(on, [[0, 1036], [21, 1039], [52, 1045], [77, 1049]], 1.5));
    if (cut === 'leather') {
      panels.push(...inset(on, [[40, 1047], [52, 1068], [75, 1098], [89, 1122]], [[19, 1043], [34, 1069], [66, 1095], [89, 1122]]));
      for (const y of [1051, 1064, 1077]) {
        panels.push(cord(on, [[-10, y - 4], [0, y + 1], [10, y + 6]], 1.35, 3.4, 6));
        panels.push(stud(WORK.bright, { at: on(10, y + 6, 2.5), normal: WORK.forward }, 0.003, 0.0026));
      }
    } else if (cut === 'plate') {
      panels.push(...inset(on, [[2, 1068], [36, 1053], [60, 1061], [85, 1108]], [[2, 1068], [36, 1076], [61, 1085], [85, 1108]]));
      panels.push(cord(on, [[8, 1084], [36, 1091], [69, 1109], [93, 1139]], 1.8, 3.6));
    } else if (cut === 'cloth') {
      panels.push(...inset(on, [[0, 1078], [21, 1059], [43, 1051], [68, 1051]], [[0, 1078], [24, 1075], [50, 1063], [68, 1051]]));
      panels.push(cord(on, [[15, 1090], [46, 1081], [65, 1086], [81, 1104]], 1.2, 3.4));
    } else {
      panels.push(cord(on, [[0, 1050], [35, 1061], [54, 1079], [79, 1110]], 1.8, 3.5));
      panels.push(cord(on, [[4, 1065], [32, 1074], [57, 1093], [86, 1128]], 1.1, 3.5));
    }
  }
  const pieces = pair(panels);
  const centre: Spot = { at: on(0, 1092, 8), normal: new Vector3(0, -0.43, 1).normalize() };
  pieces.push(...setting(centre, 8.5, 14));
  if (halter) {
    pieces.push(...setting({ at: on(0, 1232, 5), normal: new Vector3(0, 0.76, 0.65).normalize() }, 9, 13));
    pieces.push(...pair([cord(on, [[0, 1043], [15, 1054], [27, 1063]], 1.1, 3, 10)]));
  }
  return pieces;
}

function shorts(on: Surface): ClothPart[] {
  const panels = inset(on, [[61, 829], [84, 837], [104, 851], [116, 883]], [[61, 829], [81, 850], [96, 871], [116, 883]]);
  panels.push(cord(on, [[83, 823], [105, 834], [120, 848], [129, 862]], 0.95));
  panels.push(...setting({ at: on(96, 860, 5.8), normal: new Vector3(0.4, 0, 1).normalize() }, 5.2, 8));
  return pair(panels);
}

export function ornaments(soup: Soup, cut: Cut): ClothPart[] {
  const on: Surface = trace(soup);
  return cut === 'shorts' ? shorts(on) : bodice(on, cut);
}

export function girdle(waist: Soup, legs: Soup): ClothPart[] {
  const belt: Surface = trace(waist);
  const fall: Surface = trace(legs);
  const pieces: ClothPart[] = setting({ at: belt(0, 926, 4), normal: WORK.forward }, 10, 16);
  const ends: ClothPart[] = [];
  for (const x of [21, 95]) ends.push(stud(WORK.bright, { at: belt(x, 926), normal: new Vector3(x / 125, 0, 1).normalize() }, 0.004, 0.003));
  pieces.push(...pair(ends));
  for (const drop of [22, 36]) {
    const line = steps(24).map((t: number): Vector3 => {
      const x: number = mix(21, 95, t);
      const y: number = 926 - drop * 4 * t * (1 - t);
      const end: Vector3 = belt(x, 926, 4);
      const mid: Vector3 = fall(x, Math.min(y, 919), 7);
      return end.lerp(mid, Math.min(1, (926 - y) / 13)).setY(y * WORK.mm);
    });
    pieces.push(piping(WORK.bright, line, 0.00135));
    if (drop === 36) {
      const link: Vector3 = fall(58, 881, 8);
      pieces.push(...setting({ at: link, normal: WORK.forward }, 4.4, 8.5));
    }
  }
  return pieces;
}

export function underband(stomach: Soup): ClothPart[] {
  const line: Vector3[] = [];
  const grid = steps(4).map((t: number): Vector3[] => steps(80).map((phase: number): Vector3 => {
    const angle: number = 2 * Math.PI * phase;
    const facing: Vector3 = new Vector3(Math.sin(angle), 0, Math.cos(angle));
    const dip: number = 0.006 * Math.max(facing.z, 0) ** 12;
    const origin: Vector3 = new Vector3(0, mix(1.037, 1.024 - dip, t), 0.013);
    const radius: number = outermost(stomach, origin, facing, WORK.depth);
    if (radius === 0) throw new Error('Open midriff under the halter');
    const at = origin.addScaledVector(facing, radius + 0.0042);
    if (t === 1 && phase < 1) line.push(at.clone().addScaledVector(facing, 0.0006));
    return at;
  }));
  return [sheet(WORK.inlay, { grid, facing: 1 }, 6), piping(WORK.bright, line, 0.00145, true)];
}
