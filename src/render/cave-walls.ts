import { BufferGeometry, Color, Float32BufferAttribute, ShaderChunk, Uint32BufferAttribute } from 'three';
import type { Mesh, MeshBasicMaterial, MeshStandardMaterial, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';
import type { CaveWallLook } from '../../sim/content/cave-walls.ts';
import type { Content, SurfaceDef, ZoneDef } from '../../sim/content/types.ts';
import { terrainNoise } from '../../sim/nav/terrain.ts';
import type { Work } from '../../sim/work.ts';
import { drained } from '../../sim/work.ts';
import type { LidShape } from './cave-lid.ts';
import { caveLid, caveLidShape, NO_LID } from './cave-lid.ts';
import type { OutlinePoint } from './cave-wall-outline.ts';
import { caveOutlines } from './cave-wall-outline.ts';
import { caveWallLook } from './cave-wall-look.ts';
import type { WallLooks, WallPart } from './cave-wall-parts.ts';
import { wallPartMeshes } from './cave-wall-parts.ts';
import type { WallTile } from './cave-wall-shadow.ts';
import { wallTiles } from './cave-wall-shadow.ts';
import { FLOOR_SEARCH, THIN_ROCK, floorAlong, floorHere, floorUpScreen, rockBehind, smooth, thinShade } from './cave-wall-thin.ts';
import { FACE_LIGHT } from './face-light.ts';
import type { FramePacer } from './paced-work.ts';
import { stepPaced } from './paced-work.ts';
import { PROP_SURFACE } from './prop-surface.ts';
import { casterSimplifierReady } from './shadow-caster.ts';
import type { PropDressing } from './surfaces.ts';
import { carryLook, propSurfaceMaterial } from './surfaces.ts';
import { glsl } from './glsl.ts';
import { tileLift } from './terrain-lift.ts';
import { patchZoneLightMaterial, ZONE_LIGHT_PLACE } from './zone-light-bake.ts';

interface FootingRow {
  readonly past: number;
  readonly rise: number;
  readonly swell: number;
  readonly shade: number;
  readonly cover: number;
}

interface CaveWallTuning {
  readonly rows: readonly number[];
  readonly caps: readonly number[];
  readonly footing: readonly FootingRow[];
  readonly footingScale: number;
  readonly footStep: number;
  readonly footReach: number;
  readonly footSlope: number;
  readonly footEase: number;
  readonly footDrape: number;
  readonly breakCoarse: number;
  readonly breakFine: number;
  readonly breakFineShare: number;
  readonly breakGrain: number;
  readonly breakFrom: number;
  readonly breakTo: number;
  readonly breakLow: number;
  readonly breakHigh: number;
  readonly breakShade: number;
  readonly breakThick: number;
  readonly breakWhole: number;
  readonly shadeOff: number;
  readonly shadeOffFrom: number;
  readonly shadeOffUp: number;
  readonly skirt: number;
  readonly skirtShade: number;
  readonly stand: number;
  readonly lean: number;
  readonly leanCurve: number;
  readonly broad: number;
  readonly broadScale: number;
  readonly fine: number;
  readonly fineScale: number;
  readonly ledge: number;
  readonly ledgeTall: number;
  readonly ledgeWide: number;
  readonly ledgeSoft: number;
  readonly breakSoft: number;
  readonly breakLean: number;
  readonly breakLeanAlong: number;
  readonly buttress: number;
  readonly buttressScale: number;
  readonly footHold: number;
  readonly nearFrom: number;
  readonly nearTo: number;
  readonly hide: number;
  readonly hideClear: number;
  readonly hideStep: number;
  readonly hideReach: number;
  readonly raggedScale: number;
  readonly jagged: number;
  readonly jaggedScale: number;
  readonly meet: number;
  readonly farFall: number;
  readonly nearFall: number;
  readonly capNoise: number;
  readonly footShade: number;
  readonly faceShade: number;
  readonly edgeShade: number;
  readonly capFade: number;
  readonly tile: number;
  readonly blackFrom: number;
  readonly blackTo: number;
  readonly yieldEvery: number;
  readonly lightFrom: number;
  readonly lightRise: number;
  readonly noGround: number;
  readonly damp: number;
  readonly facet: number;
  readonly frameMs: number;
  readonly shelfAcross: number;
  readonly shelfUp: number;
  readonly shelfCentre: number;
  readonly stagger: number;
  readonly broadUpX: number;
  readonly broadUpZ: number;
  readonly fineUpX: number;
  readonly fineUpZ: number;
  readonly bend: number;
  readonly bendScale: number;
  readonly loosen: number;
  readonly fullFrom: number;
  readonly nearJagged: number;
  readonly nearDrop: number;
  readonly nearLeast: number;
  readonly nearMost: number;
  readonly nearBlock: number;
  readonly nearBlockWide: number;
  readonly nearBlockSoft: number;
  readonly nearOut: number;
  readonly nearOutRow: number;
  readonly nearRough: number;
  readonly nearFade: number;
  readonly foldLight: number;
  readonly clearFrom: number;
  readonly stoutFrom: number;
  readonly stout: number;
  readonly fallAlong: number;
  readonly narrowAlong: number;
  readonly fold: number;
  readonly foldLeast: number;
  readonly toneLeast: number;
  readonly toneRange: number;
  readonly toneScale: number;
  readonly footTo: number;
  readonly edgeFrom: number;
  readonly capScale: number;
}

export const CAVE_WALLS: CaveWallTuning = {
  rows: [0, 0.07, 0.15, 0.24, 0.33, 0.43, 0.53, 0.63, 0.73, 0.83, 0.92, 1],
  caps: [0.45, 1.1, 2, 3.2, 4.6],
  footing: [
    { past: 1.15, rise: 0.008, swell: 0, shade: 0.32, cover: 0 },
    { past: 0.55, rise: 0.025, swell: 0.012, shade: 0.38, cover: 0.52 },
    { past: 0, rise: 0.045, swell: 0.03, shade: 0.4, cover: 1 },
  ],
  footingScale: 0.9,
  footStep: 0.1,
  footReach: 2,
  footSlope: 0.8,
  footEase: 0.28,
  footDrape: 0.6,
  breakCoarse: 1.7,
  breakFine: 7.5,
  breakFineShare: 0.4,
  breakGrain: 0.5,
  breakFrom: 0.22,
  breakTo: 0.78,
  breakLow: 0.04,
  breakHigh: 0.86,
  breakShade: 0.5,
  breakThick: 0.13,
  breakWhole: 0.999,
  shadeOff: 1.1,
  shadeOffFrom: 0.9,
  shadeOffUp: 0.25,
  skirt: 5,
  skirtShade: 0.7,
  stand: 0.12,
  lean: 0.3,
  leanCurve: 1.4,
  broad: 0.8,
  broadScale: 0.24,
  fine: 0.22,
  fineScale: 1.3,
  ledge: 0.78,
  ledgeTall: 1.05,
  ledgeWide: 1.9,
  ledgeSoft: 0.22,
  breakSoft: 0.42,
  breakLean: 0.85,
  breakLeanAlong: 0.31,
  buttress: 0.95,
  buttressScale: 0.33,
  footHold: 0.35,
  nearFrom: -0.3,
  nearTo: 0.4,
  hide: 0.85,
  hideClear: 3.4,
  hideStep: FLOOR_SEARCH.step,
  hideReach: FLOOR_SEARCH.reach,
  raggedScale: 0.17,
  jagged: 0.55,
  jaggedScale: 0.85,
  meet: 0.5,
  farFall: 0.12,
  nearFall: 0.14,
  capNoise: 0.7,
  footShade: 0.42,
  faceShade: 0.92,
  edgeShade: 1.18,
  capFade: 1.25,
  tile: 28,
  blackFrom: 0.02,
  blackTo: 0.24,
  yieldEvery: 160,
  lightFrom: 0.7,
  lightRise: 3.4,
  noGround: -60,
  damp: 0.3,
  facet: 0.3,
  frameMs: 4,
  shelfAcross: 7.31,
  shelfUp: 3.17,
  shelfCentre: 0.5,
  stagger: 0.5,
  broadUpX: 0.19,
  broadUpZ: 0.23,
  fineUpX: 0.61,
  fineUpZ: 0.53,
  bend: 1.15,
  bendScale: 0.17,
  loosen: 1.6,
  fullFrom: 2,
  nearJagged: 0.55,
  nearDrop: 0.25,
  nearLeast: 0.3,
  nearMost: 0.2,
  nearBlock: 0.75,
  nearBlockWide: 1.45,
  nearBlockSoft: 0.2,
  nearOut: 1.1,
  nearOutRow: 7,
  nearRough: 0.55,
  nearFade: 0.75,
  foldLight: 0.3,
  clearFrom: 0.6,
  stoutFrom: 2.4,
  stout: 0.5,
  fallAlong: 0.8,
  narrowAlong: 0.8,
  fold: 0.8,
  foldLeast: 0.3,
  toneLeast: 0.86,
  toneRange: 0.14,
  toneScale: 0.31,
  footTo: 0.35,
  edgeFrom: 0.8,
  capScale: 0.4,
};

const SALT = { broad: 201, fine: 202, ledge: 203, ragged: 204, cap: 205, tone: 206, buttress: 207, jagged: 208, bend: 209, footing: 210, lean: 211, rough: 212 } as const;

export interface WallBatch {
  readonly positions: number[];
  readonly normals: number[];
  readonly colors: number[];
  readonly feet: number[];
  readonly rises: number[];
  readonly covers: number[];
  readonly indices: number[];
}

export interface CaveWalls {
  readonly meshes: readonly Mesh[];
  dispose(): void;
}

interface Ring {
  readonly columns: number;
  readonly rows: number;
  readonly places: Float32Array;
  readonly shades: Float32Array;
  readonly feet: Float32Array;
}

export function hideLimit(zone: ZoneDef, look: CaveWallLook, x: number, z: number): number {
  if (floorHere(zone, x, z)) return look.low;
  const behind: number = floorUpScreen(zone, x, z);
  return behind >= CAVE_WALLS.hideReach ? Number.POSITIVE_INFINITY : look.low + Math.max(0, behind - CAVE_WALLS.hideClear) * CAVE_WALLS.hide;
}

export function stoutLimit(look: CaveWallLook, across: number): number {
  return across >= CAVE_WALLS.hideReach ? Number.POSITIVE_INFINITY : look.low + Math.max(0, across - CAVE_WALLS.stoutFrom) * CAVE_WALLS.stout;
}

function steppedNoise(across: number, up: number, salt: number, soft: number = CAVE_WALLS.breakSoft): number {
  const column: number = Math.floor(across);
  const from: number = terrainNoise(column * CAVE_WALLS.shelfAcross + CAVE_WALLS.shelfCentre, up * CAVE_WALLS.shelfUp + CAVE_WALLS.shelfCentre, salt);
  const to: number = terrainNoise((column + 1) * CAVE_WALLS.shelfAcross + CAVE_WALLS.shelfCentre, up * CAVE_WALLS.shelfUp + CAVE_WALLS.shelfCentre, salt);
  return from + (to - from) * smooth(CAVE_WALLS.shelfCentre - soft, CAVE_WALLS.shelfCentre + soft, across - column);
}

function blockAt(along: number, row: number): number {
  return steppedNoise(along / CAVE_WALLS.nearBlockWide + (row % 2) * CAVE_WALLS.stagger, row, SALT.rough, CAVE_WALLS.nearBlockSoft);
}

function breakAcross(across: number, up: number, shelf: number): number {
  const lean: number = CAVE_WALLS.breakLean * terrainNoise(shelf * CAVE_WALLS.shelfUp + CAVE_WALLS.shelfCentre, across * CAVE_WALLS.breakLeanAlong, SALT.lean);
  return across + (Math.abs(shelf) % 2) * CAVE_WALLS.stagger + (up - shelf - CAVE_WALLS.shelfCentre) * lean;
}

function bulge(at: OutlinePoint, y: number): number {
  const { x, z, along } = at;
  const broad: number = terrainNoise(x * CAVE_WALLS.broadScale + y * CAVE_WALLS.broadUpX, z * CAVE_WALLS.broadScale - y * CAVE_WALLS.broadUpZ, SALT.broad);
  const fine: number = terrainNoise(x * CAVE_WALLS.fineScale + y * CAVE_WALLS.fineUpX, z * CAVE_WALLS.fineScale - y * CAVE_WALLS.fineUpZ, SALT.fine);
  const pillar: number = 1 - Math.abs(terrainNoise(x * CAVE_WALLS.buttressScale, z * CAVE_WALLS.buttressScale, SALT.buttress));
  const bent: number = y / CAVE_WALLS.ledgeTall + CAVE_WALLS.bend * terrainNoise(x * CAVE_WALLS.bendScale, z * CAVE_WALLS.bendScale, SALT.bend);
  const shelf: number = Math.floor(bent);
  const rise: number = smooth(1 - CAVE_WALLS.ledgeSoft * 2, 1, bent - shelf);
  const across: number = along / CAVE_WALLS.ledgeWide;
  const here: number = steppedNoise(breakAcross(across, bent, shelf), shelf, SALT.ledge);
  const over: number = steppedNoise(breakAcross(across, bent, shelf + 1), shelf + 1, SALT.ledge);
  return CAVE_WALLS.broad * (0.5 + 0.5 * broad) + CAVE_WALLS.fine * fine + CAVE_WALLS.ledge * (0.5 + 0.5 * (here + (over - here) * rise)) + CAVE_WALLS.buttress * (1 - pillar * pillar);
}

export function easeAlong(values: Float32Array, steps: Float32Array, slope: number): void {
  const count: number = values.length;
  for (let turn: number = 0; turn < count * 2; turn += 1) {
    const at: number = turn % count;
    const next: number = (at + 1) % count;
    values[next] = Math.min(values[next] ?? 0, (values[at] ?? 0) + (steps[at] ?? 0) * slope);
  }
  for (let turn: number = count * 2 - 1; turn >= 0; turn -= 1) {
    const at: number = turn % count;
    const next: number = (at + 1) % count;
    values[at] = Math.min(values[at] ?? 0, (values[next] ?? 0) + (steps[at] ?? 0) * slope);
  }
}

export function topShade(over: number, near: number = 0): number {
  const widest: number = CAVE_WALLS.caps.at(-1) ?? 1;
  const fade: number = CAVE_WALLS.capFade + (CAVE_WALLS.nearFade - CAVE_WALLS.capFade) * near;
  const last: number = Math.exp(-widest / fade);
  return CAVE_WALLS.edgeShade * Math.max(0, Math.exp(-over / fade) - last) / (1 - last);
}

export function footReach(zone: ZoneDef, at: OutlinePoint): number {
  let reach: number = 0;
  for (let inward: number = 0; inward <= CAVE_WALLS.footReach; inward += CAVE_WALLS.footStep) {
    if (!floorHere(zone, at.x - at.outX * inward, at.z - at.outZ * inward)) reach = inward + CAVE_WALLS.footStep;
    else if (inward - reach > CAVE_WALLS.footSlope) break;
  }
  return reach;
}

function footRise(zone: ZoneDef, at: OutlinePoint, inward: number): number {
  const x: number = at.x - at.outX * inward;
  const z: number = at.z - at.outZ * inward;
  if (!floorHere(zone, x, z)) return 0;
  const floor: number = tileLift(zone, Math.floor(x / zone.cellSize), Math.floor(z / zone.cellSize), x, z);
  return Math.min(CAVE_WALLS.footDrape, Math.max(-CAVE_WALLS.footDrape, floor - at.foot));
}

interface WallRun {
  readonly reaches: Float32Array;
  readonly heights: Float32Array;
  readonly clears: Float32Array;
  readonly faces: Float32Array;
  readonly behinds: Float32Array;
}

export function foldReach(at: OutlinePoint, next: OutlinePoint): number {
  const dx: number = next.x - at.x;
  const dz: number = next.z - at.z;
  const closing: number = -(dx * (next.outX - at.outX) + dz * (next.outZ - at.outZ));
  return closing <= 0 ? Number.POSITIVE_INFINITY : Math.max(CAVE_WALLS.foldLeast, (dx * dx + dz * dz) / closing * CAVE_WALLS.fold);
}

function nearness(at: OutlinePoint): number {
  return smooth(CAVE_WALLS.nearFrom, CAVE_WALLS.nearTo, (at.outX + at.outZ) * Math.SQRT1_2);
}

export function nearRise(along: number, jagged: number): number {
  return Math.min(CAVE_WALLS.nearMost, jagged * CAVE_WALLS.nearJagged + CAVE_WALLS.nearBlock * blockAt(along, 0) - CAVE_WALLS.nearDrop);
}

function* runOf(zone: ZoneDef, look: CaveWallLook, outline: readonly OutlinePoint[]): Work<WallRun> {
  const heights: Float32Array = new Float32Array(outline.length);
  const clears: Float32Array = new Float32Array(outline.length);
  const faces: Float32Array = new Float32Array(outline.length).fill(Number.POSITIVE_INFINITY);
  const steps: Float32Array = new Float32Array(outline.length);
  const backs: Float32Array = new Float32Array(outline.length);
  const behinds: Float32Array = new Float32Array(outline.length);
  for (const [column, at] of outline.entries()) {
    if (column % CAVE_WALLS.yieldEvery === 0) yield;
    const next: OutlinePoint = outline[(column + 1) % outline.length] ?? at;
    steps[column] = Math.hypot(next.x - at.x, next.z - at.z);
    backs[column] = -footReach(zone, at);
    const reach: number = foldReach(at, next);
    faces[column] = Math.min(faces[column] ?? reach, reach);
    faces[(column + 1) % outline.length] = Math.min(faces[(column + 1) % outline.length] ?? reach, reach);
    const near: number = nearness(at);
    const jagged: number = CAVE_WALLS.jagged * terrainNoise(at.x * CAVE_WALLS.jaggedScale, at.z * CAVE_WALLS.jaggedScale, SALT.jagged);
    const ragged: number = terrainNoise(at.x * CAVE_WALLS.raggedScale, at.z * CAVE_WALLS.raggedScale, SALT.ragged) * look.ragged + jagged;
    const across: number = floorAlong(zone, at.x + at.outX * CAVE_WALLS.clearFrom, at.z + at.outZ * CAVE_WALLS.clearFrom, at.outX, at.outZ);
    const limit: number = Math.min(hideLimit(zone, look, at.x + at.outX, at.z + at.outZ), stoutLimit(look, across));
    heights[column] = Math.max(CAVE_WALLS.nearLeast, Math.min(limit, look.low + (look.tall + ragged - look.low) * (1 - near)) + nearRise(at.along, jagged) * near);
    clears[column] = Math.max(0, across * CAVE_WALLS.meet);
    behinds[column] = rockBehind(zone, at, near);
  }
  easeAlong(heights, steps, CAVE_WALLS.fallAlong);
  easeAlong(clears, steps, CAVE_WALLS.narrowAlong);
  easeAlong(behinds, steps, THIN_ROCK.along);
  clears.forEach((clear: number, column: number): void => { faces[column] = Math.min(faces[column] ?? clear, clear); });
  easeAlong(faces, steps, CAVE_WALLS.narrowAlong);
  easeAlong(backs, steps, CAVE_WALLS.footEase);
  return { reaches: backs.map((back: number): number => -back), heights, clears, faces, behinds };
}

function* ringOf(zone: ZoneDef, look: CaveWallLook, outline: readonly OutlinePoint[]): Work<Ring> {
  const columns: number = outline.length;
  const base: number = CAVE_WALLS.footing.length;
  const crest: number = base + CAVE_WALLS.rows.length;
  const rows: number = crest + CAVE_WALLS.caps.length + 1;
  const places: Float32Array = new Float32Array(columns * rows * 3);
  const shades: Float32Array = new Float32Array(columns * rows);
  const feet: Float32Array = new Float32Array(columns * 3);
  const { reaches, heights, clears, faces, behinds }: WallRun = yield* runOf(zone, look, outline);
  for (let column: number = 0; column < columns; column += 1) {
    if (column % CAVE_WALLS.yieldEvery === 0) yield;
    const at: OutlinePoint | undefined = outline[column];
    if (at === undefined) continue;
    feet[column * 3] = at.x - at.outX * CAVE_WALLS.lightFrom;
    feet[column * 3 + 1] = at.foot;
    feet[column * 3 + 2] = at.z - at.outZ * CAVE_WALLS.lightFrom;
    const near: number = nearness(at);
    const height: number = heights[column] ?? 0;
    const clear: number = clears[column] ?? 0;
    const face: number = faces[column] ?? clear;
    const tone: number = CAVE_WALLS.toneLeast + CAVE_WALLS.toneRange * terrainNoise(at.x * CAVE_WALLS.toneScale, at.z * CAVE_WALLS.toneScale, SALT.tone);
    const footing: number = terrainNoise(at.x * CAVE_WALLS.footingScale, at.z * CAVE_WALLS.footingScale, SALT.footing);
    const put = (row: number, out: number, y: number, shade: number): void => {
      const index: number = row * columns + column;
      places[index * 3] = at.x + at.outX * out;
      places[index * 3 + 1] = at.foot + y;
      places[index * 3 + 2] = at.z + at.outZ * out;
      shades[index] = tone * shade;
    };
    CAVE_WALLS.footing.forEach(({ past, rise, swell, shade }: FootingRow, row: number): void => {
      const inward: number = (reaches[column] ?? 0) + past;
      put(row, -inward, footRise(zone, at, inward) + rise + swell * footing, shade);
    });
    const stepped: number = CAVE_WALLS.nearOut * near * (CAVE_WALLS.shelfCentre + CAVE_WALLS.shelfCentre * blockAt(at.along, CAVE_WALLS.nearOutRow));
    let last: number = 0;
    CAVE_WALLS.rows.forEach((t: number, row: number): void => {
      const y: number = height * t;
      const loose: number = Math.min(1, CAVE_WALLS.footHold + t * CAVE_WALLS.loosen);
      const out: number = Math.min(face, CAVE_WALLS.stand + CAVE_WALLS.lean * height * t ** CAVE_WALLS.leanCurve + Math.max(0, bulge(at, y)) * loose * Math.min(1, height / CAVE_WALLS.fullFrom) + stepped * t);
      last = out;
      put(base + row, out, y, CAVE_WALLS.footShade + (CAVE_WALLS.faceShade - CAVE_WALLS.footShade) * smooth(0, CAVE_WALLS.footTo, t) + (CAVE_WALLS.edgeShade - CAVE_WALLS.faceShade) * smooth(CAVE_WALLS.edgeFrom, 1, t));
    });
    let end: number = last;
    let lowest: number = height;
    const thin: number = thinShade(behinds[column] ?? CAVE_WALLS.hideReach);
    const capShade = (over: number): number => Math.max(thin, topShade(over, near));
    CAVE_WALLS.caps.forEach((width: number, step: number): void => {
      const out: number = Math.max(last, Math.min(clear, last + width));
      const x: number = at.x + at.outX * out;
      const z: number = at.z + at.outZ * out;
      const over: number = out - last;
      const fall: number = CAVE_WALLS.farFall + (CAVE_WALLS.nearFall - CAVE_WALLS.farFall) * near;
      const free: number = height - over * fall + CAVE_WALLS.capNoise * terrainNoise(x * CAVE_WALLS.capScale, z * CAVE_WALLS.capScale, SALT.cap) * (1 - near) * Math.min(1, over)
        - CAVE_WALLS.nearRough * (CAVE_WALLS.shelfCentre + CAVE_WALLS.shelfCentre * blockAt(at.along, step + 1)) * near * Math.min(1, over);
      end = out;
      lowest = Math.min(free, hideLimit(zone, look, x, z));
      put(crest + step, out, lowest, capShade(over));
    });
    put(rows - 1, end, Math.min(lowest, -CAVE_WALLS.skirt), capShade(end - last) * CAVE_WALLS.skirtShade);
  }
  return { columns, rows, places, shades, feet };
}

function* normalsOf(ring: Ring): Work<Float32Array> {
  const { columns, rows, places } = ring;
  const normals: Float32Array = new Float32Array(places.length);
  const read = (column: number, row: number, axis: number): number => places[(row * columns + ((column + columns) % columns)) * 3 + axis] ?? 0;
  for (let row: number = 0; row < rows; row += 1) {
    yield;
    const below: number = Math.max(0, row - 1);
    const above: number = Math.min(rows - 1, row + 1);
    for (let column: number = 0; column < columns; column += 1) {
      const ax: number = read(column + 1, row, 0) - read(column - 1, row, 0);
      const ay: number = read(column + 1, row, 1) - read(column - 1, row, 1);
      const az: number = read(column + 1, row, 2) - read(column - 1, row, 2);
      const bx: number = read(column, above, 0) - read(column, below, 0);
      const by: number = read(column, above, 1) - read(column, below, 1);
      const bz: number = read(column, above, 2) - read(column, below, 2);
      const nx: number = ay * bz - az * by;
      const ny: number = az * bx - ax * bz;
      const nz: number = ax * by - ay * bx;
      const length: number = Math.max(Math.hypot(nx, ny, nz), Number.EPSILON);
      const index: number = (row * columns + column) * 3;
      normals[index] = nx / length;
      normals[index + 1] = ny / length;
      normals[index + 2] = nz / length;
    }
  }
  return normals;
}

function* addRing(batches: Map<string, WallBatch>, ring: Ring, tint: Color): Work {
  const { columns, rows, places, shades, feet } = ring;
  const normals: Float32Array = yield* normalsOf(ring);
  const push = (batch: WallBatch, column: number): void => {
    for (let row: number = 0; row < rows; row += 1) {
      const index: number = row * columns + (column % columns);
      for (let axis: number = 0; axis < 3; axis += 1) {
        batch.positions.push(places[index * 3 + axis] ?? 0);
        batch.normals.push(normals[index * 3 + axis] ?? 0);
      }
      const shade: number = shades[index] ?? 0;
      const foot: number = (column % columns) * 3;
      batch.colors.push(tint.r * shade, tint.g * shade, tint.b * shade);
      batch.feet.push(feet[foot] ?? 0, feet[foot + 2] ?? 0);
      batch.rises.push((places[index * 3 + 1] ?? 0) - (feet[foot + 1] ?? 0));
      batch.covers.push(CAVE_WALLS.footing[row]?.cover ?? 1);
    }
  };
  const keyOf = (column: number): string => {
    const index: number = (column % columns) * 3;
    return `${Math.floor((places[index] ?? 0) / CAVE_WALLS.tile)},${Math.floor((places[index + 2] ?? 0) / CAVE_WALLS.tile)}`;
  };
  let open: string = '';
  for (let column: number = 0; column < columns; column += 1) {
    if (column % CAVE_WALLS.yieldEvery === 0) yield;
    const key: string = keyOf(column);
    const batch: WallBatch = batches.get(key) ?? { positions: [], normals: [], colors: [], feet: [], rises: [], covers: [], indices: [] };
    batches.set(key, batch);
    if (open !== key) push(batch, column);
    open = key;
    push(batch, column + 1);
    const right: number = batch.positions.length / 3 - rows;
    const left: number = right - rows;
    for (let row: number = 0; row < rows - 1; row += 1) batch.indices.push(left + row, right + row, left + row + 1, left + row + 1, right + row, right + row + 1);
  }
}

export function wallTint(look: CaveWallLook): Color {
  return new Color(look.shade).multiplyScalar(look.gain);
}

export function* caveWallBatches(zone: ZoneDef, look: CaveWallLook): Work<WallBatch[]> {
  const batches: Map<string, WallBatch> = new Map<string, WallBatch>();
  const tint: Color = wallTint(look);
  for (const outline of yield* caveOutlines(zone)) {
    const ring: Ring = yield* ringOf(zone, look, outline);
    yield* addRing(batches, ring, tint);
  }
  return [...batches.values()];
}

const VERTEX_HEAD: string = 'invariant gl_Position;\nattribute float wallRise;\nvarying float vWallRise;\nvarying vec2 vWallFoot;';
const VERTEX_FOOT: string = 'vWallFoot = uv;\nvWallRise = wallRise;';
const COVER_HEAD: Readonly<Record<WallPart, string>> = { body: '', foot: '\nattribute float wallCover;\nvarying float vWallCover;' };
const COVER_FOOT: Readonly<Record<WallPart, string>> = { body: '', foot: '\nvWallCover = wallCover;' };
const SHADOW_STEP: string = '#include <shadowmap_vertex>';
const SHADOW_PLACE: string = 'shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias';
const SHADOW_OUT: string = `mix( ${SHADOW_PLACE}, normalize( vec3( shadowWorldNormal.x, max( shadowWorldNormal.y, 0.0 ) + ${glsl(CAVE_WALLS.shadeOffUp)}, shadowWorldNormal.z ) ) * ${glsl(CAVE_WALLS.shadeOff)}, smoothstep( 0.0, ${glsl(CAVE_WALLS.shadeOffFrom)}, wallRise ) )`;

export function clearOfOwnShade(chunk: string = ShaderChunk.shadowmap_vertex): string {
  if (!chunk.includes(SHADOW_PLACE)) throw new Error('The shadow chunk has no place to read the light from above off the rock');
  return chunk.replace(SHADOW_PLACE, SHADOW_OUT);
}

const COLOUR: string = '#include <color_fragment>';
const FOOT_BREAK: string = [
  `float wallBreak = mix( propNoise( vPropWorld.xz * ${glsl(CAVE_WALLS.breakCoarse)} ), propNoise( vPropWorld.xz * ${glsl(CAVE_WALLS.breakFine)} ), ${glsl(CAVE_WALLS.breakFineShare)} );`,
  '#ifdef USE_MAP',
  `wallBreak += ( 0.5 - propRough ) * ${glsl(CAVE_WALLS.breakGrain)};`,
  '#endif',
  `float wallEdge = vWallCover - mix( ${glsl(CAVE_WALLS.breakLow)}, ${glsl(CAVE_WALLS.breakHigh)}, smoothstep( ${glsl(CAVE_WALLS.breakFrom)}, ${glsl(CAVE_WALLS.breakTo)}, wallBreak ) );`,
  'float wallKeep = wallEdge / max( fwidth( wallEdge ), 1e-4 ) + 0.5;',
  `if ( vWallCover < ${glsl(CAVE_WALLS.breakWhole)} && wallKeep < fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) ) discard;`,
  `diffuseColor.rgb *= mix( ${glsl(CAVE_WALLS.breakShade)}, 1.0, smoothstep( 0.0, ${glsl(CAVE_WALLS.breakThick)}, wallEdge ) );`,
].join('\n');
const LIT_AT_FOOT: string = `${ZONE_LIGHT_PLACE}\nzoneLightWorld.xz = vWallFoot;`;
const POOL: string = 'reflectedLight.directDiffuse += zoneLightPool *';
const ROCK_NORMAL: string = 'vec3 propN = normalize( vPropNormal );';
const FOLD: string = 'float propEdge = ';
const SKIRT: RegExp = /float propSkirtNoise = [^;]+;/;
const PUDDLE: string = `propNoise( vPropWorld.xz * ${glsl(PROP_SURFACE.puddleScale)} )`;
const ROUND_NORMAL: string = 'vec3 faceLightNormal = nonPerturbedNormal;';

export function patchWallShader(shader: Pick<WebGLProgramParametersWithUniforms, 'vertexShader' | 'fragmentShader'>, look: CaveWallLook, part: WallPart = 'foot'): void {
  if (!shader.fragmentShader.includes(COLOUR)) throw new Error('The wall shader has no colour step to break the foot of the rock in');
  if (!shader.fragmentShader.includes(FOLD)) throw new Error('The wall shader has no lit edges to calm along the folds of the rock');
  if (!shader.fragmentShader.includes(ZONE_LIGHT_PLACE)) throw new Error('The wall shader has no baked light to read at the foot of the rock');
  if (!shader.fragmentShader.includes(POOL)) throw new Error('The wall shader has no baked fire light to spread up the rock');
  if (!shader.fragmentShader.includes(ROCK_NORMAL)) throw new Error('The wall shader has no rock normal to chisel');
  if (!shader.fragmentShader.includes(FACE_LIGHT.face)) throw new Error('The wall shader has no flat faces to round off for the light from above');
  if (!SKIRT.test(shader.fragmentShader)) throw new Error('The wall shader has no damp skirt to leave out above the ground');
  if (!shader.fragmentShader.includes(PUDDLE)) throw new Error('The wall shader has no puddles to keep to the flat rock');
  if (!shader.vertexShader.includes(SHADOW_STEP)) throw new Error('The wall shader has no shadow step to move off the rock');
  const full: number = wallTint(look).g;
  shader.vertexShader = shader.vertexShader.replace('void main() {', `${VERTEX_HEAD}${COVER_HEAD[part]}\nvoid main() {`).replace(SHADOW_STEP, clearOfOwnShade()).replace(/}\s*$/, `${VERTEX_FOOT}${COVER_FOOT[part]}\n}`);
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', `varying float vWallRise;\nvarying vec2 vWallFoot;${part === 'foot' ? '\nvarying float vWallCover;' : ''}\nvoid main() {`)
    .replace(ZONE_LIGHT_PLACE, LIT_AT_FOOT)
    .replace(COLOUR, part === 'foot' ? `${COLOUR}\n${FOOT_BREAK}` : COLOUR)
    .replace(SKIRT, 'float propSkirtNoise = 0.0;')
    .replace(PUDDLE, `( propUp > 0.0 ? ${PUDDLE} : 0.0 )`)
    .replace(FOLD, `${FOLD}${glsl(CAVE_WALLS.foldLight)} * `)
    .replace(POOL, `reflectedLight.directDiffuse += exp( -max( vWallRise, 0.0 ) / ${glsl(CAVE_WALLS.lightRise)} ) * zoneLightPool *`)
    .replace(ROCK_NORMAL, `vec3 wallFace = normalize( cross( dFdx( vPropWorld ), dFdy( vPropWorld ) ) );\nvec3 propN = normalize( mix( normalize( vPropNormal ), wallFace * sign( dot( wallFace, vPropNormal ) ), ${glsl(CAVE_WALLS.facet)} ) );`)
    .replace(FACE_LIGHT.face, ROUND_NORMAL)
    .replace('#include <fog_fragment>', `#include <fog_fragment>\ngl_FragColor.rgb *= smoothstep( ${glsl(CAVE_WALLS.blackFrom * full)}, ${glsl(CAVE_WALLS.blackTo * full)}, vColor.g );`);
}

function wallMaterial(material: MeshStandardMaterial, look: CaveWallLook, part: WallPart): MeshStandardMaterial {
  patchZoneLightMaterial(material);
  const before: MeshStandardMaterial['onBeforeCompile'] = material.onBeforeCompile.bind(material);
  const key: string = `${material.customProgramCacheKey()}|cave-wall-${part}-${wallTint(look).g}`;
  material.vertexColors = true;
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer): void => {
    before(shader, renderer);
    patchWallShader(shader, look, part);
  };
  material.customProgramCacheKey = (): string => key;
  return material;
}

export function wallGeometry(batch: WallBatch): BufferGeometry {
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(batch.positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(batch.normals, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(batch.feet, 2));
  geometry.setAttribute('color', new Float32BufferAttribute(batch.colors, 3));
  geometry.setAttribute('wallRise', new Float32BufferAttribute(batch.rises, 1));
  geometry.setAttribute('wallCover', new Float32BufferAttribute(batch.covers, 1));
  geometry.setIndex(new Uint32BufferAttribute(batch.indices, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

export function caveWallMeshes(content: Content, look: CaveWallLook, dressing: PropDressing, tiles: readonly WallTile[]): CaveWalls | null {
  const surface: SurfaceDef | undefined = content.surfaces.get(look.surface);
  if (surface === undefined) return null;
  const shared: MeshStandardMaterial = propSurfaceMaterial(surface, dressing);
  const lookOf = (part: WallPart): MeshStandardMaterial => wallMaterial(carryLook(shared, shared.clone()), look, part);
  const looks: WallLooks = { body: lookOf('body'), foot: lookOf('foot') };
  const meshes: readonly Mesh[] = tiles.flatMap(({ batch, lists }: WallTile): readonly Mesh[] => wallPartMeshes(wallGeometry({ ...batch, indices: lists.indices }), lists, looks));
  return {
    meshes,
    dispose(): void {
      for (const mesh of meshes) mesh.geometry.dispose();
      looks.body.dispose();
      looks.foot.dispose();
    },
  };
}

export async function buildCaveWalls(content: Content, zone: ZoneDef, dressing: PropDressing, pacer: FramePacer | null, shadows: boolean): Promise<CaveWalls | null> {
  const look: CaveWallLook | null = caveWallLook(zone);
  if (look === null) return null;
  if (shadows) await casterSimplifierReady();
  const tiles: WallTile[] = [];
  let shape: LidShape = NO_LID;
  function* gathered(wall: CaveWallLook): Work {
    tiles.push(...(yield* wallTiles(yield* caveWallBatches(zone, wall), shadows)));
    shape = yield* caveLidShape(zone);
  }
  if (pacer === null) drained(gathered(look));
  else await stepPaced(gathered(look), pacer, CAVE_WALLS.frameMs, (): boolean => true);
  const walls: CaveWalls | null = caveWallMeshes(content, look, { wet: dressing.wet * CAVE_WALLS.damp, ground: CAVE_WALLS.noGround }, tiles);
  if (walls === null) return null;
  const lid: Mesh<BufferGeometry, MeshBasicMaterial> = caveLid(shape);
  return {
    meshes: [...walls.meshes, lid],
    dispose(): void {
      walls.dispose();
      lid.geometry.dispose();
      lid.material.dispose();
    },
  };
}
