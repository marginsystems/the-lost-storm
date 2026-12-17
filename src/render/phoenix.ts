import type { IUniform } from 'three';
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, NormalBlending, ShaderMaterial, Vector3 } from 'three';

type Point = readonly [number, number, number];
type Part = 'body' | 'wing' | 'crest' | 'tail';

export const PHOENIX = {
  hinge: 0.2,
  downstroke: 0.62,
  camber: 0.22,
  tuck: 0.1,
  closedSpan: 0.12,
  closedBack: 0.75,
  closedFlat: 0.25,
  closedTail: 0.3,
  closedCrest: 0.35,
  closedRestY: 0.14,
  crestPivotY: 0.28,
  crestPivotZ: 0.5,
  sweepFrom: 0.4,
  sweep: 0.1,
  eyeRibbon: 0.99,
  rumpZ: -0.55,
  wingbeat: 13,
  maxDelay: 0.45,
  shardSize: 0.16,
  swirl: 0.35,
  flare: 0.9,
  pulse: 0.7,
  seed: 20261217,
} as const;

interface Corner {
  readonly at: Point;
  readonly heat: number;
  readonly edge: number;
  readonly along: number;
  readonly across: number;
}

interface Shape {
  readonly part: Part;
  readonly ribbon: number;
  readonly phase: number;
  readonly delay: number;
}

export interface PhoenixPose {
  readonly clock: number;
  readonly form: number;
  readonly unfold: number;
  readonly ember: number;
  readonly bottom: number;
  readonly top: number;
  readonly radius: number;
}

export const PHOENIX_VERTEX: string = `
attribute vec3 aFolded;
attribute vec3 aClosed;
attribute vec3 aCentre;
attribute vec3 aCentreFolded;
attribute vec3 aCentreClosed;
attribute vec4 aScatter;
attribute vec4 aFlow;
attribute vec2 aTone;
uniform float uTime;
uniform float uBeat;
uniform float uUnfold;
uniform float uForm;
uniform vec3 uBody;
varying vec3 vNormal;
varying vec3 vViewDir;
varying vec4 vFlow;
varying vec2 vTone;
varying float vGather;
vec3 phoenixWave(vec3 point, float along, vec2 ribbon, float heat) {
  float reach = max(along, 0.0);
  float wave = ribbon.x * pow(reach, 1.4);
  point.x += sin(uTime * 6.0 - along * 5.5 + ribbon.y) * 0.2 * wave;
  point.y += sin(uTime * 4.6 - along * 4.0 + ribbon.y * 1.7) * 0.12 * wave;
  float outer = smoothstep(0.55, 1.0, heat) * (1.0 - ribbon.x);
  point.y += sin(uTime * 11.0 - along * 7.0 + abs(point.x) * 3.0) * 0.03 * outer;
  return point;
}
void main() {
  vec3 flap = mix(position, aFolded, uBeat);
  vec3 shaped = phoenixWave(mix(aClosed, flap, uUnfold), aFlow.x, aFlow.zw, aTone.x);
  vec3 centre = mix(aCentreClosed, mix(aCentre, aCentreFolded, uBeat), uUnfold);
  float gather = clamp((uForm - aScatter.w) / (1.0 - ${PHOENIX.maxDelay.toFixed(2)}), 0.0, 1.0);
  gather = gather * gather * (3.0 - 2.0 * gather);
  float angle = aScatter.x * 6.2831853;
  vec3 home = vec3(cos(angle) * aScatter.y * uBody.z, mix(uBody.x, uBody.y, aScatter.z), sin(angle) * aScatter.y * uBody.z);
  home.y += sin(uTime * 9.0 + aScatter.x * 40.0) * 0.06;
  vec3 path = mix(home, centre, gather) + vec3(sin(angle), 0.6, cos(angle)) * sin(gather * 3.14159265) * ${PHOENIX.swirl.toFixed(2)};
  float shard = mix(${PHOENIX.shardSize.toFixed(2)}, 1.0, gather);
  vec3 pos = path + (shaped - centre) * shard;
  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPosition.xyz);
  vFlow = aFlow;
  vTone = aTone;
  vGather = gather;
  gl_Position = projectionMatrix * mvPosition;
}
`;

export const PHOENIX_FRAGMENT: string = `
uniform float uTime;
uniform float uPulse;
uniform float uAlpha;
varying vec3 vNormal;
varying vec3 vViewDir;
varying vec4 vFlow;
varying vec2 vTone;
varying float vGather;
float phoenixHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float phoenixNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(phoenixHash(i), phoenixHash(i + vec2(1.0, 0.0)), u.x),
    mix(phoenixHash(i + vec2(0.0, 1.0)), phoenixHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float phoenixFbm(vec2 p) {
  return phoenixNoise(p) * 0.62 + phoenixNoise(p * 2.17 + vec2(4.1, 2.3)) * 0.38;
}
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(vViewDir);
  float edge = clamp(1.0 - abs(dot(n, v)), 0.0, 1.0);
  float rim = pow(edge, 2.0);
  float heat = vTone.x;
  float lead = vTone.y;
  float ribbon = step(${PHOENIX.eyeRibbon.toFixed(2)}, vFlow.z);
  float stream = phoenixFbm(vec2(vFlow.x * 3.2 - uTime * 3.6, vFlow.y * 4.0 + vFlow.w));
  float across = min(vFlow.y, 1.0 - vFlow.y);
  float vane = smoothstep(0.0, 0.2, across);
  float barbs = 0.5 + 0.5 * sin(vFlow.x * 46.0 + vFlow.y * 9.0);
  float cool = clamp(heat * 1.12 + 0.06 + (0.5 - stream) * 0.34 - lead * 0.42, 0.0, 1.0);
  vec3 white = vec3(1.7, 1.32, 0.78);
  vec3 gold = vec3(1.4, 0.76, 0.2);
  vec3 amber = vec3(1.08, 0.33, 0.04);
  vec3 crimson = vec3(0.58, 0.05, 0.02);
  vec3 tone = mix(white, gold, smoothstep(0.0, 0.22, cool));
  tone = mix(tone, amber, smoothstep(0.18, 0.5, cool));
  tone = mix(tone, crimson, smoothstep(0.5, 0.95, cool));
  tone *= mix(0.7, 1.0, vane) * (0.84 + 0.16 * barbs);
  float hot = clamp(1.0 - heat, 0.0, 1.0);
  float core = pow(hot, 3.0);
  tone += vec3(1.2, 0.75, 0.3) * core * uPulse;
  tone += gold * rim * 0.45;
  float eye = (1.0 - smoothstep(0.0, 0.18, length(vec2((vFlow.x - 0.86) * 2.4, vFlow.y - 0.5)))) * ribbon;
  tone = mix(tone, white, eye * 0.85);
  tone = mix(vec3(2.0, 1.2, 0.45), tone, vGather);
  float tip = smoothstep(0.6, 1.0, heat);
  float lick = smoothstep(0.12, 0.7, stream + (1.0 - tip) * 0.6);
  float alpha = mix(0.97, 0.3, tip) * (0.55 + 0.45 * lick) + rim * 0.12 + eye * 0.5;
  alpha = clamp(alpha * uAlpha, 0.0, 1.0);
  if (alpha < 0.04) discard;
  gl_FragColor = vec4(tone, alpha);
}
`;

function seeded(seed: number): () => number {
  let state: number = seed;
  return (): number => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function lerp(a: Point, b: Point, share: number): Point {
  return [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share, a[2] + (b[2] - a[2]) * share];
}

function add(a: Point, b: Point): Point {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function scaled(a: Point, by: number): Point {
  return [a[0] * by, a[1] * by, a[2] * by];
}

function mirrored(side: number, point: Point): Point {
  return [side * point[0], point[1], point[2]];
}

function along(points: readonly Point[], share: number): Point {
  const spans: number = points.length - 1;
  const at: number = Math.min(spans - 1e-6, Math.max(0, share * spans));
  const index: number = Math.floor(at);
  const from: Point | undefined = points[index];
  const to: Point | undefined = points[index + 1];
  if (from === undefined || to === undefined) return points[0] ?? [0, 0, 0];
  return lerp(from, to, at - index);
}

export function downstroke(part: Part, point: Point): Point {
  const [x, y, z] = point;
  const arm: number = Math.abs(x) - PHOENIX.hinge;
  if (part !== 'wing' || arm <= 0) return point;
  const drop: number = arm * PHOENIX.downstroke + arm * arm * PHOENIX.camber;
  return [x - Math.sign(x) * arm * arm * PHOENIX.tuck, y - drop, z + Math.max(0, arm - PHOENIX.sweepFrom) * PHOENIX.sweep];
}

export function closed(part: Part, point: Point): Point {
  const [x, y, z] = point;
  const arm: number = Math.max(0, Math.abs(x) - PHOENIX.hinge);
  const folds: Record<Part, Point> = {
    body: point,
    wing: [Math.sign(x) * (Math.min(Math.abs(x), PHOENIX.hinge) + arm * PHOENIX.closedSpan), PHOENIX.closedRestY + (y - PHOENIX.closedRestY) * PHOENIX.closedFlat, z - arm * PHOENIX.closedBack],
    crest: [x * PHOENIX.closedCrest, PHOENIX.crestPivotY + (y - PHOENIX.crestPivotY) * PHOENIX.closedCrest, PHOENIX.crestPivotZ + (z - PHOENIX.crestPivotZ) * PHOENIX.closedCrest],
    tail: [x * PHOENIX.closedTail, y, PHOENIX.rumpZ + (z - PHOENIX.rumpZ) * PHOENIX.closedTail],
  };
  return folds[part];
}

interface Builder {
  tri(shape: Shape, a: Corner, b: Corner, c: Corner): void;
  quad(shape: Shape, a: Corner, b: Corner, c: Corner, d: Corner): void;
  geometry(random: () => number): BufferGeometry;
}

function corner(at: Point, heat: number, edge: number, alongShare: number, across: number): Corner {
  return { at, heat, edge, along: alongShare, across };
}

function pushCentre(into: number[], points: readonly Point[]): void {
  const sum: Point = points.reduce((total: Point, point: Point): Point => add(total, point), [0, 0, 0]);
  const centre: Point = scaled(sum, 1 / points.length);
  for (let index: number = 0; index < 3; index += 1) into.push(centre[0], centre[1], centre[2]);
}

function builder(): Builder {
  const open: number[] = [];
  const folded: number[] = [];
  const shut: number[] = [];
  const centres: number[] = [];
  const centresFolded: number[] = [];
  const centresClosed: number[] = [];
  const flows: number[] = [];
  const tones: number[] = [];
  const delays: number[] = [];
  const tri = (shape: Shape, a: Corner, b: Corner, c: Corner): void => {
    const corners: readonly Corner[] = [a, b, c];
    const down: Point[] = corners.map((item: Corner): Point => downstroke(shape.part, item.at));
    const tucked: Point[] = corners.map((item: Corner): Point => closed(shape.part, item.at));
    for (let index: number = 0; index < 3; index += 1) {
      const item: Corner | undefined = corners[index];
      const low: Point | undefined = down[index];
      const tuck: Point | undefined = tucked[index];
      if (item === undefined || low === undefined || tuck === undefined) continue;
      open.push(item.at[0], item.at[1], item.at[2]);
      folded.push(low[0], low[1], low[2]);
      shut.push(tuck[0], tuck[1], tuck[2]);
      flows.push(item.along, item.across, shape.ribbon, shape.phase);
      tones.push(item.heat, item.edge);
    }
    pushCentre(centres, corners.map((item: Corner): Point => item.at));
    pushCentre(centresFolded, down);
    pushCentre(centresClosed, tucked);
    delays.push(shape.delay);
  };
  return {
    tri,
    quad(shape: Shape, a: Corner, b: Corner, c: Corner, d: Corner): void {
      tri(shape, a, b, c);
      tri(shape, a, c, d);
    },
    geometry(random: () => number): BufferGeometry {
      const scatter: number[] = [];
      for (const delay of delays) {
        const angle: number = random();
        const radial: number = banded(PHOENIX_SHAPE.scatter.radial, random());
        const height: number = random();
        const lag: number = Math.min(PHOENIX.maxDelay, Math.max(0, delay + (random() - 0.5) * PHOENIX_SHAPE.scatter.jitter));
        for (let index: number = 0; index < 3; index += 1) scatter.push(angle, radial, height, lag);
      }
      const geometry: BufferGeometry = new BufferGeometry();
      geometry.setAttribute('position', new Float32BufferAttribute(open, 3));
      geometry.setAttribute('aFolded', new Float32BufferAttribute(folded, 3));
      geometry.setAttribute('aClosed', new Float32BufferAttribute(shut, 3));
      geometry.setAttribute('aCentre', new Float32BufferAttribute(centres, 3));
      geometry.setAttribute('aCentreFolded', new Float32BufferAttribute(centresFolded, 3));
      geometry.setAttribute('aCentreClosed', new Float32BufferAttribute(centresClosed, 3));
      geometry.setAttribute('aScatter', new Float32BufferAttribute(scatter, 4));
      geometry.setAttribute('aFlow', new Float32BufferAttribute(flows, 4));
      geometry.setAttribute('aTone', new Float32BufferAttribute(tones, 2));
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
      return geometry;
    },
  };
}

interface BodyRing {
  readonly z: number;
  readonly y: number;
  readonly radius: number;
  readonly heat: number;
}

interface FeatherRow {
  readonly count: number;
  readonly from: number;
  readonly span: number;
  readonly offset: Point;
  readonly outward: number;
  readonly fan: number;
  readonly lift: number;
  readonly length: number;
  readonly grow: number;
  readonly width: number;
  readonly heat: number;
  readonly edge: number;
  readonly lag: number;
}

interface Plume {
  readonly x: number;
  readonly length: number;
  readonly rise: number;
}

interface Ribbon {
  readonly spread: number;
  readonly length: number;
  readonly curl: number;
}

interface Band {
  readonly from: number;
  readonly span: number;
}

export const PHOENIX_SHAPE = {
  body: {
    sides: 8,
    flatten: 0.85,
    lag: { from: 0.02, span: 0.1 } as Band,
    rings: [
      { z: 1.02, y: 0.2, radius: 0, heat: 0.08 },
      { z: 0.86, y: 0.22, radius: 0.045, heat: 0.06 },
      { z: 0.7, y: 0.26, radius: 0.12, heat: 0.1 },
      { z: 0.5, y: 0.2, radius: 0.11, heat: 0.12 },
      { z: 0.3, y: 0.1, radius: 0.21, heat: 0.04 },
      { z: 0.02, y: 0.06, radius: 0.23, heat: 0 },
      { z: -0.3, y: 0.08, radius: 0.17, heat: 0.16 },
      { z: -0.55, y: 0.09, radius: 0.08, heat: 0.32 },
      { z: -0.66, y: 0.09, radius: 0, heat: 0.4 },
    ] as readonly BodyRing[],
  },
  feather: { mid: 0.55, rootSpread: 0.35, rootAlong: 0.08, rootEdge: 0.5, midEdge: 0.6, midBackEdge: 0.3, tipEdge: 0.4 },
  wing: {
    leading: [[0.16, 0.12, 0.2], [0.62, 0.32, 0.3], [1.05, 0.5, 0.2], [1.68, 0.66, -0.06]] as readonly Point[],
    strips: 10,
    back: [0, -0.03, -0.24] as Point,
    leadHeat: { from: 0.28, span: 0.3 } as Band,
    backHeat: { from: 0.34, span: 0.3 } as Band,
    backEdge: 0.35,
    lag: { from: 0.12, span: 0.22 } as Band,
    lagJitter: 0.06,
    rows: [
      { count: 7, from: 0.04, span: 0.5, offset: [0, -0.04, -0.18], outward: 0.12, fan: 0, lift: -0.02, length: 0.62, grow: 0.14, width: 0.085, heat: 0.42, edge: 0.2, lag: 0.04 },
      { count: 8, from: 0.58, span: 0.42, offset: [0, -0.03, -0.16], outward: 0.25, fan: 1.1, lift: 0.02, length: 0.82, grow: 0.3, width: 0.09, heat: 0.46, edge: 0.45, lag: 0.06 },
      { count: 8, from: 0.08, span: 0.84, offset: [0, 0.03, -0.06], outward: 0.3, fan: 0, lift: -0.02, length: 0.36, grow: 0, width: 0.075, heat: 0.2, edge: 0.7, lag: 0 },
    ] as readonly FeatherRow[],
  },
  crest: {
    steps: 4,
    root: [0, 0.3, 0.58] as Point,
    flare: 1.5,
    arc: 0.6,
    width: { from: 0.03, span: 0.05 } as Band,
    heat: { from: 0.3, span: 0.6 } as Band,
    edge: 0.4,
    sway: 0.35,
    phase: 1.9,
    lag: { from: 0.16, span: 0.03 } as Band,
    plumes: [
      { x: -0.07, length: 0.5, rise: 0.3 },
      { x: 0, length: 0.68, rise: 0.42 },
      { x: 0.07, length: 0.5, rise: 0.3 },
    ] as readonly Plume[],
  },
  tail: {
    steps: 10,
    rootY: 0.08,
    droop: 0.06,
    spreadScale: 1.2,
    curlScale: 1.6,
    width: { from: 0.04, span: 0.1 } as Band,
    widthCurve: 0.75,
    widthPower: 1.3,
    eyeFrom: 0.75,
    eyeWidth: 0.06,
    heat: { from: 0.36, span: 0.6 } as Band,
    phase: 1.3,
    lag: { from: 0.24, span: 0.2 } as Band,
    lagAlong: 0.12,
    ribbons: [
      { spread: -0.5, length: 1.7, curl: -0.25 },
      { spread: -0.22, length: 2.2, curl: -0.1 },
      { spread: 0, length: 2.5, curl: 0 },
      { spread: 0.22, length: 2.2, curl: 0.1 },
      { spread: 0.5, length: 1.7, curl: 0.25 },
    ] as readonly Ribbon[],
  },
  scatter: { radial: { from: 0.55, span: 0.45 } as Band, jitter: 0.08 },
} as const;

function banded(band: Band, share: number): number {
  return band.from + band.span * share;
}

function ringPoint(ring: number, side: number): Corner {
  const body = PHOENIX_SHAPE.body;
  const at: BodyRing | undefined = body.rings[ring];
  if (at === undefined) return corner([0, 0, 0], 0, 0, 0, 0);
  const angle: number = (side / body.sides) * Math.PI * 2;
  return corner([Math.sin(angle) * at.radius, at.y + Math.cos(angle) * at.radius * body.flatten, at.z], at.heat, 0, ring / (body.rings.length - 1), side / body.sides);
}

function tailWidth(share: number): number {
  const tail = PHOENIX_SHAPE.tail;
  const plume: number = banded(tail.width, Math.pow(Math.sin(Math.PI * Math.pow(share, tail.widthCurve)), tail.widthPower));
  const eye: number = share > tail.eyeFrom ? tail.eyeWidth * Math.sin(((share - tail.eyeFrom) / (1 - tail.eyeFrom)) * Math.PI) : 0;
  return plume + eye;
}

function strip(into: Builder, shape: Shape, from: Point, to: Point, widthFrom: number, widthTo: number, heatFrom: number, heatTo: number, edge: number, reach: Band): void {
  const start: number = reach.from;
  const end: number = reach.from + reach.span;
  into.quad(shape, corner([from[0] - widthFrom, from[1], from[2]], heatFrom, edge, start, 0), corner([to[0] - widthTo, to[1], to[2]], heatTo, edge, end, 0), corner([to[0] + widthTo, to[1], to[2]], heatTo, edge, end, 1), corner([from[0] + widthFrom, from[1], from[2]], heatFrom, edge, start, 1));
}

function addBody(into: Builder): void {
  const body = PHOENIX_SHAPE.body;
  for (let ring: number = 0; ring < body.rings.length - 1; ring += 1) {
    const shape: Shape = { part: 'body', ribbon: 0, phase: 0, delay: banded(body.lag, ring / body.rings.length) };
    for (let side: number = 0; side < body.sides; side += 1) into.quad(shape, ringPoint(ring, side), ringPoint(ring + 1, side), ringPoint(ring + 1, side + 1), ringPoint(ring, side + 1));
  }
}

function feather(into: Builder, shape: Shape, root: Point, direction: Point, row: FeatherRow, grown: number): void {
  const look = PHOENIX_SHAPE.feather;
  const length: number = row.length + row.grow * grown;
  const side: Point = [direction[2] * row.width, 0, -direction[0] * row.width];
  const mid: Point = add(root, scaled(direction, length * look.mid));
  const tip: Point = add(root, scaled(direction, length));
  const midHeat: number = (row.heat + 1) / 2;
  const rootA: Corner = corner(add(root, scaled(side, look.rootSpread)), row.heat, row.edge, look.rootAlong, 0);
  const rootB: Corner = corner(add(root, scaled(side, -look.rootSpread)), row.heat, row.edge * look.rootEdge, look.rootAlong, 1);
  const midA: Corner = corner(add(mid, side), midHeat, row.edge * look.midEdge, look.mid, 0);
  const midB: Corner = corner(add(mid, scaled(side, -1)), midHeat, row.edge * look.midBackEdge, look.mid, 1);
  into.quad(shape, rootA, midA, midB, rootB);
  into.tri(shape, midA, corner(tip, 1, row.edge * look.tipEdge, 1, 0.5), midB);
}

function addFeathers(into: Builder, side: number, row: FeatherRow, lag: (share: number) => number): void {
  const leading: readonly Point[] = PHOENIX_SHAPE.wing.leading;
  for (let index: number = 0; index < row.count; index += 1) {
    const order: number = index / (row.count - 1);
    const share: number = row.from + row.span * order;
    const root: Point = add(mirrored(side, along(leading, share)), row.offset);
    const outward: number = row.fan > 0 ? row.outward + row.fan * order : row.outward * share;
    const reach: number = Math.hypot(outward, row.lift, 1);
    const direction: Point = [(side * outward) / reach, row.lift / reach, -1 / reach];
    feather(into, { part: 'wing', ribbon: 0, phase: 0, delay: lag(share) + row.lag }, root, direction, row, row.fan > 0 ? order : share);
  }
}

function addWing(into: Builder, side: number, random: () => number): void {
  const wing = PHOENIX_SHAPE.wing;
  const lag = (span: number): number => banded(wing.lag, span) + random() * wing.lagJitter;
  for (let index: number = 0; index < wing.strips; index += 1) {
    const from: number = index / wing.strips;
    const to: number = (index + 1) / wing.strips;
    const leadA: Point = mirrored(side, along(wing.leading, from));
    const leadB: Point = mirrored(side, along(wing.leading, to));
    const shape: Shape = { part: 'wing', ribbon: 0, phase: 0, delay: lag(from) };
    into.quad(shape, corner(leadA, banded(wing.leadHeat, from), 1, from, 0), corner(add(leadA, wing.back), banded(wing.backHeat, from), wing.backEdge, from, 1), corner(add(leadB, wing.back), banded(wing.backHeat, to), wing.backEdge, to, 1), corner(leadB, banded(wing.leadHeat, to), 1, to, 0));
  }
  for (const row of wing.rows) addFeathers(into, side, row, lag);
}

function addCrest(into: Builder): void {
  const crest = PHOENIX_SHAPE.crest;
  crest.plumes.forEach((plume: Plume, plumeIndex: number): void => {
    const shape: Shape = { part: 'crest', ribbon: crest.sway, phase: plumeIndex * crest.phase, delay: banded(crest.lag, plumeIndex) };
    const point = (share: number): Point => [plume.x * (1 + share * crest.flare), crest.root[1] + plume.rise * Math.sin(share * Math.PI * crest.arc), crest.root[2] - plume.length * share];
    for (let index: number = 0; index < crest.steps; index += 1) {
      const from: number = index / crest.steps;
      const to: number = (index + 1) / crest.steps;
      strip(into, shape, point(from), point(to), banded(crest.width, Math.sin(from * Math.PI)), banded(crest.width, Math.sin(to * Math.PI)), banded(crest.heat, from), banded(crest.heat, to), crest.edge, { from, span: to - from });
    }
  });
}

function addTail(into: Builder): void {
  const tail = PHOENIX_SHAPE.tail;
  tail.ribbons.forEach((ribbon: Ribbon, ribbonIndex: number): void => {
    const shape: Shape = { part: 'tail', ribbon: 1, phase: ribbonIndex * tail.phase, delay: banded(tail.lag, Math.abs(ribbon.spread)) };
    const point = (share: number): Point => [ribbon.spread * share * tail.spreadScale + ribbon.curl * share * share * tail.curlScale, tail.rootY - tail.droop * share, PHOENIX.rumpZ - ribbon.length * share];
    for (let index: number = 0; index < tail.steps; index += 1) {
      const from: number = index / tail.steps;
      const to: number = (index + 1) / tail.steps;
      strip(into, { ...shape, delay: shape.delay + tail.lagAlong * from }, point(from), point(to), tailWidth(from), tailWidth(to), banded(tail.heat, from), banded(tail.heat, to), 0, { from, span: to - from });
    }
  });
}

function buildPhoenix(): BufferGeometry {
  const random: () => number = seeded(PHOENIX.seed);
  const into: Builder = builder();
  addBody(into);
  addCrest(into);
  for (const side of [-1, 1]) addWing(into, side, random);
  addTail(into);
  return into.geometry(random);
}

const SHARED_GEOMETRY: BufferGeometry = buildPhoenix();

interface PhoenixUniforms {
  readonly [name: string]: IUniform<number> | IUniform<Vector3>;
  readonly uTime: IUniform<number>;
  readonly uBeat: IUniform<number>;
  readonly uUnfold: IUniform<number>;
  readonly uForm: IUniform<number>;
  readonly uPulse: IUniform<number>;
  readonly uAlpha: IUniform<number>;
  readonly uBody: IUniform<Vector3>;
}

export interface Phoenix {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  pose(pose: PhoenixPose): void;
  dispose(): void;
}

export function wingBeat(clock: number): number {
  return (1 + Math.sin(clock * PHOENIX.wingbeat)) / 2;
}

export function corePulse(beat: number, form: number): number {
  return PHOENIX.pulse * beat + PHOENIX.flare * Math.sin(Math.PI * Math.min(1, Math.max(0, form))) ** 2;
}

export function createPhoenix(): Phoenix {
  const uniforms: PhoenixUniforms = {
    uTime: { value: 0 },
    uBeat: { value: 0 },
    uUnfold: { value: 1 },
    uForm: { value: 1 },
    uPulse: { value: 0 },
    uAlpha: { value: 1 },
    uBody: { value: new Vector3(0, 1, 0.3) },
  };
  const material: ShaderMaterial = new ShaderMaterial({
    vertexShader: PHOENIX_VERTEX,
    fragmentShader: PHOENIX_FRAGMENT,
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: NormalBlending,
    side: DoubleSide,
  });
  const mesh: Mesh<BufferGeometry, ShaderMaterial> = new Mesh(SHARED_GEOMETRY, material);
  mesh.renderOrder = 8;
  mesh.frustumCulled = false;
  return {
    mesh,
    pose(pose: PhoenixPose): void {
      const beat: number = wingBeat(pose.clock);
      uniforms.uTime.value = pose.clock;
      uniforms.uBeat.value = beat;
      uniforms.uUnfold.value = pose.unfold;
      uniforms.uForm.value = pose.form;
      uniforms.uAlpha.value = pose.ember;
      uniforms.uPulse.value = corePulse(beat, pose.form);
      uniforms.uBody.value.set(pose.bottom, pose.top, pose.radius);
    },
    dispose(): void {
      mesh.removeFromParent();
      material.dispose();
    },
  };
}

export function phoenixKeeper(): Mesh {
  return createPhoenix().mesh;
}
