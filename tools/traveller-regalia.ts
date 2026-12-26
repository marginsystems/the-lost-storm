import { CatmullRomCurve3, Color, CylinderGeometry, OctahedronGeometry, Vector3 } from 'three';
import { outermost, smooth, within, type ClothPart, type Soup } from './mage-cloth-shape.ts';
import { carved, piping, placedOn, stud } from './mage-notions.ts';
import { mirrored, mix, sheet, steps, type Spot } from './mage-tailor.ts';

export interface Ornament {
  readonly cut: ClothPart;
  readonly color: Color;
  readonly pin?: Vector3;
  readonly collar?: boolean;
}

type Pair = readonly [number, number];
type Facing = (x: number, y: number, lift: number) => Vector3;

const MM: number = 0.001;
const WORK = {
  depth: 0.29, centre: -46, upper: 1414, angularSteps: 32, widthSteps: 8, weave: 3.6,
  outerArc: [-0.34, 3.43], lower: 1390,
  upperBelt: 1210, lowerBelt: 1152, front: 1, back: -1, pattern: 12,
  wing: [[22, 1404], [54, 1419], [88, 1453], [123, 1498]] as const,
  vane: [[20, 1387], [51, 1399], [73, 1421], [82, 1436]] as const,
  tail: [[18, 1372], [32, 1351], [35, 1336], [0, 1313]] as const,
  shoulder: { width: 33, x: 127, lift: 6, arch: 15, flare: 35, lip: 4.1, edging: 2.5 },
  sleeve: { centre: -65, height: 1445, around: 24, rolls: [[134, 67], [155, 70], [172, 71], [187, 67], [201, 61], [209, 49]] },
  seal: { span: 23 },
  clasp: { x: 114, y: 1427, radius: 26, lift: 1.75, side: 0.36, pair: [115, 137] },
  belt: { radius: 5.8, sink: 1.25, studs: [0.63, 0.88, 1.13, 1.38, 2.19, 2.46, 2.73] },
  laces: { holes: 4, start: 1340, step: 35, x: 29, lift: 6, width: 3.4 },
  wrist: { centre: 617, height: 1447, depth: -74, reach: 0.084, roll: 1.9, wave: 6, around: 28, loops: [[-18, 0], [-18, 2], [-17, 3], [-9, 3], [-8, 4], [-7, 5.5], [1, 6], [2, 5], [4, 4], [15, 4], [17, 3], [17, -1]] },
  boot: { leg: 91, centre: -69, height: 318, cuff: 8, lip: 1.6, size: 3.1 },
} as const;
type Fold = readonly [width: number, front: number, back: number, low: number, high: number];

const COLLAR = {
  around: 64, roll: 2, undulation: 3, facing: 2.8, inner: 3.7,
  scarlet: '#a93e2b', under: '#722f28', storm: '#305366',
  traveller: [
    [56, 22, 93, 1558, 1617], [61, 27, 96, 1566, 1629], [68, 33, 104, 1569, 1635],
    [76, 42, 111, 1561, 1637], [80, 47, 116, 1553, 1638], [83, 55, 122, 1544, 1639],
    [87, 62, 132, 1536, 1639], [93, 70, 141, 1538, 1641], [98, 79, 147, 1536, 1640],
    [102, 85, 151, 1533, 1637], [103, 89, 152, 1528, 1634], [102, 87, 151, 1524, 1631],
    [106, 89, 153, 1519, 1626], [111, 97, 158, 1514, 1619], [112, 99, 160, 1509, 1614],
    [110, 96, 158, 1505, 1609], [115, 101, 161, 1502, 1603], [121, 109, 166, 1496, 1597],
    [122, 112, 167, 1490, 1593], [120, 111, 165, 1486, 1589], [126, 117, 170, 1480, 1583],
    [132, 120, 171, 1475, 1575], [135, 122, 172, 1471, 1569], [134, 121, 170, 1467, 1561],
    [127, 113, 167, 1465, 1555], [103, 68, 109, 1458, 1504],
  ],
  tunic: [
    [59, 24, 94, 1552, 1605], [65, 29, 101, 1561, 1611], [73, 40, 109, 1563, 1619],
    [85, 55, 120, 1551, 1620], [94, 64, 127, 1543, 1619], [103, 75, 139, 1540, 1615],
    [111, 86, 148, 1536, 1606], [112, 91, 149, 1531, 1602], [110, 90, 148, 1527, 1596],
    [118, 98, 155, 1519, 1588], [124, 104, 161, 1514, 1580], [123, 103, 160, 1510, 1575],
    [128, 110, 165, 1504, 1568], [135, 115, 168, 1498, 1562], [133, 114, 167, 1493, 1557],
    [104, 43, 88, 1476, 1511],
  ],
} as const;

const PIGMENT = {
  bright: '#f6c77e', bronze: '#b97844', steel: '#b5c3c7', rim: '#c59053',
  cove: '#244961', shade: '#493335',
  strap: '#813f29', storm: '#2de8f1', braid: '#dca75a', inlay: '#192531',
} as const;

function face(soup: Soup, sign: number): Facing {
  const forward: Vector3 = new Vector3(0, 0, sign);
  return (x: number, y: number, lift: number): Vector3 => {
    const from: Vector3 = new Vector3(x, y, WORK.centre).multiplyScalar(MM);
    const length: number = outermost(soup, from, forward, WORK.depth);
    if (length === 0) throw new Error(`Missing cloth at ${x}, ${y}, ${sign}`);
    return from.addScaledVector(forward, length + lift * MM);
  };
}

function piece(cut: ClothPart, color: string, pin?: Vector3): Ornament {
  return { cut, color: new Color(color), ...(pin === undefined ? {} : { pin }) };
}

function both(parts: readonly Ornament[]): Ornament[] {
  return [...parts, ...parts.map(({ cut, color, pin }: Ornament): Ornament => ({
    cut: mirrored(cut), color, ...(pin === undefined ? {} : { pin: new Vector3(-pin.x, pin.y, pin.z) }),
  }))];
}

function wire(on: Facing, pairs: readonly Pair[], lift: number, size: number, color: string): Ornament {
  const path = new CatmullRomCurve3(pairs.map(([x, y]: Pair): Vector3 => new Vector3(x, y)));
  const row: Vector3[] = path.getSpacedPoints(WORK.pattern).map((p: Vector3): Vector3 => on(p.x, p.y, lift));
  return piece(piping('trim', row, size * MM), color);
}

function rivet(spot: Spot, radius: number, color: string): Ornament {
  return piece(stud('trim', spot, radius * MM, radius * MM * 0.62), color, spot.at);
}

function signet(spot: Spot, size: number): Ornament[] {
  const { at, normal } = spot;
  const up = new Vector3(0, 1, 0);
  const across: Vector3 = up.clone().cross(normal).normalize();
  const vertical: Vector3 = normal.clone().cross(across);
  const scale: number = size * MM;
  const point = (x: number, y: number, h: number): Vector3 => at.clone().addScaledVector(across, scale * x).addScaledVector(vertical, scale * y).addScaledVector(normal, scale * h);
  const rim = (radius: number, depth: number, thick: number, color: string): Ornament => {
    const points: Vector3[] = steps(WORK.pattern * 2).slice(1).map((t: number): Vector3 => point(radius * Math.cos(t * Math.PI * 2), radius * Math.sin(t * Math.PI * 2), depth));
    return piece(piping('trim', points, scale * thick, true), color, at);
  };
  const gem = new OctahedronGeometry(scale);
  gem.scale(0.33, 0.58, 0.22);
  const plate = new CylinderGeometry(scale * 0.96, scale * 0.84, scale * 0.28, WORK.pattern * 2).rotateX(Math.PI / 2);
  const pieces: Ornament[] = [
    piece(carved(plate, 'trim', placedOn(spot, up, -scale * 0.1)), PIGMENT.bronze, at),
    piece(stud('trim', spot, scale, scale * 0.19), PIGMENT.inlay, at),
    rim(0.91, 0.08, 0.11, PIGMENT.bright),
    rim(0.72, 0.14, 0.042, PIGMENT.bronze),
    piece(carved(gem, 'trim', placedOn(spot, up, scale * 0.24)), PIGMENT.storm, at),
  ];
  const corners: Vector3[] = [[0, 0.65], [0.4, 0], [0, -0.65], [-0.4, 0]].map(([x = 0, y = 0]: number[]): Vector3 => point(x, y, 0.22));
  for (const [i, a] of corners.entries()) {
    const b: Vector3 = corners[(i + 1) % 4] ?? a;
    pieces.push(piece(piping('trim', [a, b], scale * 0.063), PIGMENT.bright, at));
  }
  for (const x of [-0.56, 0.56]) pieces.push(rivet({ at: point(x, 0, 0.16), normal }, size * 0.075, PIGMENT.steel));
  return pieces;
}

function bandOnShoulder(soup: Soup): Ornament[] {
  const { x, lift, arch, width, flare, lip, edging } = WORK.shoulder;
  const path = (t: number, s: number, extra: number): Vector3 => {
    const turn: number = mix(WORK.outerArc[0], WORK.outerArc[1], t);
    const up: number = Math.sin(turn);
    const toward: Vector3 = new Vector3(0, up, Math.cos(turn));
    const side: number = x + arch * up + (2 * s - 1) * width + s * flare * Math.max(0, up);
    const at: Vector3 = new Vector3(side, WORK.upper, WORK.centre).multiplyScalar(MM);
    const sample: Vector3 = at.clone().setX(Math.min(at.x, 0.165));
    const length: number = outermost(soup, sample, toward, WORK.depth);
    if (length === 0) throw new Error(`Open shoulder at ${side}, ${turn}`);
    const peak: number = Math.sin(s * Math.PI);
    const fall: number = Math.max(0, up) * Math.max(0, (s - 0.5) * 2) ** 2 * 17;
    const overlap: number = (1 - smooth(0.06, 0.46, s)) * smooth(0.36, 0.71, up);
    const rise: number = lift + peak * lip + extra + Math.max(0, up) * (lip + 4 * peak) - fall - overlap * 3.5;
    return at.addScaledVector(toward, length + rise * MM);
  };
  const grid: Vector3[][] = steps(WORK.angularSteps).map((t: number): Vector3[] => steps(WORK.widthSteps).map((s: number): Vector3 => path(t, s, 0)));
  const details: Ornament[] = [piece(sheet('lining', { grid, facing: -1 }, WORK.weave), PIGMENT.cove)];
  for (const edge of [0, 1]) {
    const row: Vector3[] = steps(WORK.angularSteps).map((t: number): Vector3 => path(t, edge, 0));
    details.push(piece(piping('strap', row, lip * MM), PIGMENT.shade));
    const braid: Vector3[] = steps(WORK.angularSteps).map((t: number): Vector3 => path(t, mix(0.12, 0.88, edge), 1.2));
    details.push(piece(piping('trim', braid, edging * MM), PIGMENT.rim));
    const boundary: Vector3[][] = [row, steps(WORK.angularSteps).map((t: number): Vector3 => path(t, edge, -22))];
    details.push(piece(sheet('strap', { grid: boundary, facing: edge === 1 ? 1 : -1 }, WORK.weave), PIGMENT.shade));
  }
  for (const end of [0, 1]) {
    const row: Vector3[] = steps(WORK.widthSteps).map((s: number): Vector3 => path(end, s, 0));
    const base: Vector3[] = steps(WORK.widthSteps).map((s: number): Vector3 => path(end, s, -18));
    details.push(piece(sheet('strap', { grid: [row, base], facing: end === 1 ? -1 : 1 }, WORK.weave), PIGMENT.shade));
    details.push(piece(piping('strap', row, lip * MM), PIGMENT.shade));
  }
  return details;
}

function scarf(formal: boolean): Ornament[] {
  const lines: readonly Fold[] = formal ? COLLAR.traveller : COLLAR.tunic;
  const grid: Vector3[][] = lines.map(([width, front, back, low, high]: Fold, index: number): Vector3[] => {
    const layer: number = index / (lines.length - 1);
    return steps(COLLAR.around).map((t: number): Vector3 => {
      const angle: number = (t - 0.5) * Math.PI * 2;
      const forward: number = Math.cos(angle);
      const side: number = Math.sin(angle);
      const crease: number = COLLAR.undulation * Math.sin(5 * angle + layer * 2) + Math.cos(8 * angle - layer) * COLLAR.roll;
      const bias: number = (1 - forward) * 0.5;
      const bow: number = smooth(0.43, 0.8, layer) * side * side;
      const depth: number = mix(front, -back, bias) + forward * bow * 8;
      const rise: number = formal ? 12 + layer * 19 + bow * 4 : 14;
      const seat: number = smooth(0.35, 0.92, layer) * smooth(0.26, 0.81, -forward);
      const height: number = mix(low, high, bias) - (formal ? 28 : 19) * seat + rise * side * side + 6 * side * Math.sin(layer * 6 + 2 * forward) + crease;
      return new Vector3(side * (width + crease), height, depth + (formal ? 19 : 12) * seat + forward * crease).multiplyScalar(MM);
    });
  });
  const cloth: ClothPart = sheet('lining', { grid: [...grid, grid[0] ?? []], facing: 1 }, WORK.weave);
  const edge = (offset: number): Vector3[] => grid.at(offset)?.slice(1) ?? [];
  return [
    piece(cloth, formal ? COLLAR.scarlet : COLLAR.storm),
    piece(piping('trim', edge(-4), COLLAR.facing * MM, true), formal ? PIGMENT.braid : PIGMENT.bronze),
    piece(piping('lining', edge(2), COLLAR.inner * MM, true), formal ? COLLAR.under : PIGMENT.cove),
  ].map(({ cut, color }: Ornament): Ornament => ({ cut, color, collar: true }));
}

function gusset(): Ornament {
  const { height, centre, rolls, around } = WORK.sleeve;
  const grid: Vector3[][] = rolls.map(([x, radius]: Pair): Vector3[] => steps(around).map((t: number): Vector3 => {
    const turn: number = t * 2 * Math.PI;
    return new Vector3(x, height + radius * Math.sin(turn), centre + radius * Math.cos(turn)).multiplyScalar(MM);
  }));
  return piece(sheet('lining', { grid, facing: 1 }, WORK.weave), PIGMENT.cove);
}

function traveller(soup: Soup): Ornament[] {
  const yoke: Ornament[] = bandOnShoulder(soup);
  const panel: ClothPart | undefined = yoke[0]?.cut;
  if (panel === undefined) throw new Error('Missing shoulder panel');
  const corners: Float64Array = Float64Array.from(panel.indices.flatMap((index: number): number[] => panel.positions.slice(index * 3, index * 3 + 3)));
  const on: Facing = face({ corners }, WORK.front);
  const rear: Facing = face(soup, WORK.back);
  const clasp = WORK.clasp;
  const trim: Ornament[] = both([
    ...yoke, gusset(),
    wire(rear, WORK.wing, 1.7, 2.8, PIGMENT.braid),
    wire(rear, WORK.vane, 1.2, 1.7, PIGMENT.rim),
    wire(rear, WORK.tail, 1.6, 2.2, PIGMENT.rim),
  ]);
  trim.push(...signet({ at: on(clasp.x, clasp.y, clasp.lift), normal: new Vector3(clasp.side, 0.06, 1).normalize() }, clasp.radius));
  trim.push(...signet({ at: rear(0, WORK.lower, 1.5), normal: new Vector3(0, 0, -1) }, WORK.seal.span));
  for (const x of clasp.pair) trim.push(rivet({ at: on(x, WORK.lower, -0.8).setX(-x * MM), normal: new Vector3(-0.52, 0, 1).normalize() }, 5, PIGMENT.bright));
  return [...trim, ...scarf(true)];
}

function tunic(soup: Soup): Ornament[] {
  const on: Facing = face(soup, WORK.front);
  const { holes, start, step, x, lift, width } = WORK.laces;
  const details: Ornament[] = scarf(false);
  for (let index: number = 0; index < holes; index += 1) {
    const y: number = start + index * step;
    details.push(...both([rivet({ at: on(x, y, lift - 2), normal: new Vector3(0, 0, 1) }, 7, PIGMENT.bright)]));
    if (index === 0) continue;
    for (const side of [-1, 1]) {
      const points: Vector3[] = steps(8).map((s: number): Vector3 => on(side * x * (1 - 2 * s), y - step * s, lift + (side > 0 ? 6 : 0) * Math.sin(Math.PI * s)));
      details.push(piece(piping('strap', points, width * MM), PIGMENT.strap));
    }
  }
  return details;
}

function belt(soup: Soup, y: number): Ornament[] {
  const { studs, radius, sink } = WORK.belt;
  const details: Ornament[] = [];
  for (const angle of [...studs, ...studs.map((turn: number): number => -turn)]) {
    const at: Vector3 = new Vector3(0, y * MM, 0);
    const normal: Vector3 = new Vector3(Math.sin(angle), 0, Math.cos(angle));
    const length: number = outermost(soup, at, normal, WORK.depth);
    if (length === 0) continue;
    details.push(rivet({ at: at.addScaledVector(normal, length - sink * MM), normal }, radius, PIGMENT.rim));
  }
  return details;
}

function wrist(soup: Soup): Ornament[] {
  const { centre, height, depth, reach, roll, wave, around, loops } = WORK.wrist;
  const grid: Vector3[][] = loops.map(([across, lift]: Pair): Vector3[] => steps(around).map((portion: number): Vector3 => {
    const turn: number = portion * 2 * Math.PI;
    const at: Vector3 = new Vector3(centre + across + wave * Math.sin(turn + across / wave * 0.25), height, depth).multiplyScalar(MM);
    const normal: Vector3 = new Vector3(0, Math.sin(turn), Math.cos(turn));
    const radius: number = outermost(soup, at, normal, reach);
    if (radius === 0) throw new Error(`Open wrist at ${at.x}`);
    return at.addScaledVector(normal, radius + MM * lift);
  }));
  const details: Ornament[] = [piece(sheet('strap', { grid, facing: 1 }, WORK.weave), PIGMENT.strap)];
  for (const row of [2, 6, 9]) {
    const line: Vector3[] = grid[row]?.slice(1) ?? [];
    details.push(piece(piping('trim', line, MM * roll, true), row === 6 ? PIGMENT.bright : PIGMENT.bronze));
  }
  return both(details);
}

function boots(soup: Soup): Ornament[] {
  const { leg, centre, height, cuff, lip, size } = WORK.boot;
  const boot: Soup = within(soup, new Vector3(0, 0, -WORK.depth), new Vector3(WORK.depth, 1, WORK.depth));
  const points: Vector3[] = steps(WORK.angularSteps).slice(1).map((t: number): Vector3 => {
    const angle: number = (t - 0.5) * Math.PI * 2;
    const normal: Vector3 = new Vector3(Math.sin(angle), 0, Math.cos(angle));
    const at = new Vector3(leg, height + cuff * Math.cos(angle), centre).multiplyScalar(MM);
    const length: number = outermost(boot, at, normal, WORK.depth);
    if (length === 0) throw new Error(`Open calf at ${angle}`);
    return at.addScaledVector(normal, length + lip * MM);
  });
  const welt = piece(piping('strap', points, size * MM, true), PIGMENT.shade);
  const braid = piece(piping('trim', points.map((point: Vector3): Vector3 => point.clone().addScaledVector(new Vector3(point.x - leg * MM, 0, point.z - centre * MM).normalize(), lip * MM)), lip * MM, true), PIGMENT.rim);
  return both([welt, braid]);
}

export function regalia(name: string, soup: Soup): Ornament[] {
  switch (name) {
    case 'Traveller_Body': return traveller(soup);
    case 'Ranger_Belt_1': return belt(soup, WORK.upperBelt);
    case 'Ranger_Belt_2': return belt(soup, WORK.lowerBelt);
    case 'Peasant_Body': return tunic(soup);
    case 'Ranger_Feet': return boots(soup);
    case 'Traveller_Arm_Skin': return wrist(soup);
    default: throw new Error(`Unknown garment ${name}`);
  }
}
