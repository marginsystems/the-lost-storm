export type Point = readonly [x: number, y: number, z: number];

interface Stroke {
  readonly at: readonly [number, number];
  readonly width: readonly [number, number];
  readonly move: Point;
}

const PLANES: readonly Stroke[] = [
  { at: [22, 1592], width: [19, 16], move: [4.3, -3.7, 2.1] },
  { at: [4, 1584], width: [16, 12], move: [0, 1.45, 2.15] },
  { at: [0, 1599], width: [5, 8], move: [0, 0, -1.15] },
  { at: [49, 1613], width: [20, 24], move: [5.9, -2.9, 0.75] },
  { at: [49, 1653], width: [16, 18], move: [-0.35, 0, -1.4] },
  { at: [49, 1671], width: [17, 11], move: [1.15, 0.75, 1.55] },
  { at: [24, 1624], width: [13, 9], move: [1.6, -1.48, -0.75] },
  { at: [7, 1627], width: [8, 3], move: [0, -0.67, -0.2] },
  { at: [0, 1616], width: [13, 3.8], move: [0, 0.99, -0.42] },
  { at: [0, 1654], width: [11, 7], move: [0, 0.3, -1.5] },
  { at: [6, 1672], width: [5, 11], move: [-0.5, 0, 0.42] },
  { at: [13, 1652], width: [5, 5], move: [-0.48, 0.2, -0.25] },
  { at: [10, 1712], width: [9, 9], move: [0, -0.95, 1.75] },
];

const FACE = {
  front: [5, 48],
  centre: 9,
  asymmetric: [26, 1624, 10, 5, 0.27],
  lid: [34, 1702, 13, 3.6, 1.95],
  lower: [33, 1691, 11, 3.4, 1.05],
} as const;

export function ease(from: number, to: number, value: number): number {
  const f: number = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return f * f * (3 - 2 * f);
}

export function bell(x: number, width: number): number {
  return Math.exp(-(x * x) / (width * width));
}

export function sculpt([x, y, z]: Point): Point {
  const a: number = Math.abs(x);
  const front: number = ease(...FACE.front, z);
  const side: number = Math.sign(x) * ease(0, FACE.centre, a);
  let dx: number = 0;
  let dy: number = 0;
  let dz: number = 0;
  for (const { at, width, move } of PLANES) {
    const weight: number = bell(a - at[0], width[0]) * bell(y - at[1], width[1]);
    dx += move[0] * weight;
    dy += move[1] * weight;
    dz += move[2] * weight;
  }
  const local = ([u, v, w, h, d]: readonly [number, number, number, number, number]): number => d * bell(a - u, w) * bell(y - v, h);
  dy += local(FACE.asymmetric) * side + local(FACE.lower) - local(FACE.lid);
  return [x + dx * side * front, y + dy * front, z + dz * front];
}

const EYE = {
  x: 33.776, y: 1698.57, z: 65.96, radius: 14.96,
  arc: 0.31,
  iris: [0.518, 0.502], width: 10.24, height: 9.4,
  convergence: 0.95, down: 0.8,
} as const;

const LIDS = {
  across: [11, 18.5, 47, 54],
  depth: [60, 69],
  edge: 1694.2, tilt: 0.117, curve: 0.009,
  upper: [1702.3, 1711], lower: [1683, 1691.75],
  lashTrim: 0.41, lashLine: 1700.7, width: 1.65, slope: 0.35,
  skinLift: 1.52, lashLift: 1.97, overlap: 0.26,
} as const;

export type EyeMove = 'eyes_look_left' | 'eyes_look_right' | 'eyes_look_up' | 'eyes_look_down';
export type Expression = 'close_eyes' | 'serious' | 'mouth_smile_01' | 'eyes_happy';
export type Surface = 'skin' | 'brow' | 'lash' | 'eye';

export function irisUV([x, y, z]: Point): [number, number] {
  const factor: number = EYE.radius / Math.max(EYE.radius * 0.6, z - EYE.z);
  return [
    EYE.iris[0] + (x - Math.sign(x) * (EYE.x - EYE.convergence)) * factor * EYE.width / 1000,
    EYE.iris[1] - (y - EYE.y + EYE.down) * factor * EYE.height / 1000,
  ];
}

export function gaze([x, y, z]: Point, shape: EyeMove): Point {
  const across: boolean = shape === 'eyes_look_left' || shape === 'eyes_look_right';
  const angle: number = EYE.arc * (shape === 'eyes_look_left' || shape === 'eyes_look_up' ? 1 : -1);
  const delta: number = across ? x - Math.sign(x) * EYE.x : y - EYE.y;
  const along: number = (Math.cos(angle) - 1) * delta + Math.sin(angle) * (z - EYE.z);
  return [across ? x + along : x, across ? y : y + along, z + (Math.cos(angle) - 1) * (z - EYE.z) - Math.sin(angle) * delta];
}

export function restPoint(point: Point, part: Surface): Point {
  if (part === 'eye' || part === 'brow') return point;
  const [x, y, z]: Point = sculpt(point);
  if (part !== 'lash') return [x, y, z];
  const arc: number = LIDS.lashLine + Math.min(0, Math.abs(x) - EYE.x) * LIDS.slope;
  return [x, y + (arc - y) * LIDS.lashTrim, z];
}

function closeLid([x, y, z]: Point, lash: boolean): Point {
  const a: number = Math.abs(x);
  const dx: number = a - EYE.x;
  const [start, inner, outer, end] = LIDS.across;
  const cover: number = ease(start, inner, a) * ease(end, outer, a) * ease(...LIDS.depth, z);
  const meeting: number = LIDS.edge + dx * LIDS.tilt + dx * dx * LIDS.curve;
  const blend: number = cover * (lash ? 1 : ease(...LIDS.lower, y) * (1 - ease(...LIDS.upper, y)));
  if (blend === 0) return [x, y, z];
  const lashLine: number = LIDS.lashLine + Math.min(0, dx) * LIDS.slope;
  const crease: number = lash ? (y - lashLine) / LIDS.width : Math.sign(meeting - y) * LIDS.overlap;
  const shut: number = y + (meeting + crease - y) * blend;
  const sphere: number = Math.sqrt(Math.max(0, EYE.radius ** 2 - dx ** 2 - (shut - EYE.y) ** 2));
  const lid: number = EYE.z + sphere + (lash ? LIDS.lashLift : LIDS.skinLift);
  return [x, shut, z + Math.max(0, lid - z) * blend];
}

export function expression(point: Point, part: Surface, emotion: Expression): Point {
  const [x, y, z] = point;
  if (part === 'eye') return point;
  if (emotion === 'close_eyes') return part === 'brow' ? point : closeLid(point, part === 'lash');
  const a: number = Math.abs(x);
  const front: number = ease(42, 72, z);
  const cheek: number = front * bell(a - 42, 20) * bell(y - 1673, 11);
  const brow: number = part === 'brow' ? 1 : front * bell(y - 1714, 7) * ease(1699, 1710, y);
  const inner: number = brow * bell(a - 14, 22);
  const corner: number = front * bell(a - 25, 13) * bell(y - 1623, 11);
  const side: number = Math.sign(x) * ease(0, 8, a);
  if (emotion === 'serious') {
    return [x - 2.2 * inner * side, y - 2.95 * inner - 0.65 * corner + 1.75 * cheek, z + 1.65 * inner];
  }
  if (emotion === 'eyes_happy') return [x, y + 4 * cheek + 9 * brow * ease(9, 42, x), z + 1.7 * cheek];
  return [x + 0.8 * corner * side, y + (1.12 + 0.46 * side) * corner + 0.48 * cheek, z - 0.4 * corner];
}
