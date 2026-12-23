import { PerspectiveCamera, Ray, Vector3 } from 'three';
import { floorAt, heightAt } from '../../sim/nav/terrain.ts';
import { zoneColumns } from '../../sim/nav/layout.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import type { Field } from './ground-terrain.ts';
import { GROUND_TERRAIN, groundField, shownTiles, terrainReach } from './ground-terrain.ts';
import { CAMERA } from './iso-camera.ts';
import { CUTAWAY, frontWeight, highWeight, ringWeight, terrainHides, throughWindow } from './prop-cutaway.ts';
import type { FloorTest, PassThrough } from './terrain-lift.ts';
import { climbHere, liftAt, rayToFloor, rayToSurface } from './terrain-lift.ts';
import { zoneCache, type ZoneCache } from '../../sim/zone-cache.ts';

export const TERRAIN_SIGHT = {
  march: 0.1,
  stride: 16,
  ceilingCells: 8,
  ceilingSlack: 1e-4,
  nearTarget: 0.4,
  heights: [0.15, 0.95, 1.75],
  aspect: 16 / 9,
  near: 1,
  far: 220,
  floorRise: 0.35,
  aimSink: 0.1,
} as const;

export interface Point3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export type CrossingCut = (x: number, y: number, z: number) => boolean;

export interface TerrainSight {
  drawnHeight(x: number, z: number): number | null;
  blocks(eye: Point3, target: Point3, cut: CrossingCut | null): boolean;
}

export function drawsTerrain(zone: ZoneDef): boolean {
  return zone.terrain !== null && zone.terrain.rough !== null;
}

interface Ceilings {
  readonly columns: number;
  readonly rows: number;
  readonly left: number;
  readonly top: number;
  readonly highest: Float32Array;
}

interface Drawn {
  readonly field: Field;
  readonly shown: Uint8Array;
  readonly columns: number;
  readonly cellSize: number;
  readonly ceilings: Ceilings;
}

function heightIn(drawn: Drawn, x: number, z: number): number | null {
  const { field } = drawn;
  const fx: number = x / GROUND_TERRAIN.step + field.left;
  const fz: number = z / GROUND_TERRAIN.step + field.top;
  const column: number = Math.floor(fx);
  const row: number = Math.floor(fz);
  if (column < 0 || row < 0 || column >= field.columns - 1 || row >= field.rows - 1) return null;
  if (drawn.shown[(Math.floor(z / drawn.cellSize) + field.margin.top) * drawn.columns + Math.floor(x / drawn.cellSize) + field.margin.left] !== 1) return null;
  const tx: number = fx - column;
  const tz: number = fz - row;
  const at: number = row * field.columns + column;
  const northWest: number = field.heights[at] ?? 0;
  const southWest: number = field.heights[at + field.columns] ?? 0;
  const top: number = northWest + ((field.heights[at + 1] ?? 0) - northWest) * tx;
  const bottom: number = southWest + ((field.heights[at + field.columns + 1] ?? 0) - southWest) * tx;
  return top + (bottom - top) * tz;
}

interface MadeSight {
  readonly sight: TerrainSight;
  readonly drawn: Drawn;
}

const made: ZoneCache<MadeSight> = zoneCache<MadeSight>('terrain sight');

export function sightReady(zone: ZoneDef): boolean {
  return !drawsTerrain(zone) || made.has(zone);
}

function ceilingsOf(field: Field): Ceilings {
  const across: number = TERRAIN_SIGHT.ceilingCells;
  const columns: number = Math.ceil(field.columns / across);
  const rows: number = Math.ceil(field.rows / across);
  const highest: Float32Array = new Float32Array(columns * rows).fill(Number.NEGATIVE_INFINITY);
  for (let row: number = 0; row < rows; row += 1) {
    for (let column: number = 0; column < columns; column += 1) {
      let most: number = Number.NEGATIVE_INFINITY;
      for (let r: number = row * across; r <= Math.min(field.rows - 1, (row + 1) * across); r += 1) {
        for (let c: number = column * across; c <= Math.min(field.columns - 1, (column + 1) * across); c += 1) most = Math.max(most, field.heights[r * field.columns + c] ?? most);
      }
      highest[row * columns + column] = most;
    }
  }
  return { columns, rows, left: field.left, top: field.top, highest };
}

function ceilingLine(at: number, origin: number): number {
  return Math.floor((at / GROUND_TERRAIN.step + origin) / TERRAIN_SIGHT.ceilingCells);
}

function clearAbove(ceilings: Ceilings, from: Point3, to: Point3): boolean {
  const low: number = Math.min(from.y, to.y) - TERRAIN_SIGHT.ceilingSlack;
  const lastColumn: number = Math.min(ceilings.columns - 1, ceilingLine(Math.max(from.x, to.x), ceilings.left));
  const lastRow: number = Math.min(ceilings.rows - 1, ceilingLine(Math.max(from.z, to.z), ceilings.top));
  for (let row: number = Math.max(0, ceilingLine(Math.min(from.z, to.z), ceilings.top)); row <= lastRow; row += 1) {
    for (let column: number = Math.max(0, ceilingLine(Math.min(from.x, to.x), ceilings.left)); column <= lastColumn; column += 1) {
      if (!(low > (ceilings.highest[row * ceilings.columns + column] ?? Number.POSITIVE_INFINITY))) return false;
    }
  }
  return true;
}

export function createTerrainSight(zone: ZoneDef): TerrainSight | null {
  if (!drawsTerrain(zone)) return null;
  const known: MadeSight | undefined = made.get(zone);
  if (known !== undefined) return known.sight;
  const field: Field = groundField(zone);
  const drawn: Drawn = {
    field,
    shown: shownTiles(zone, terrainReach(zone), field.margin),
    columns: zoneColumns(zone) + field.margin.left + field.margin.right,
    cellSize: zone.cellSize,
    ceilings: ceilingsOf(field),
  };
  const sight: TerrainSight = {
    drawnHeight: (x: number, z: number): number | null => heightIn(drawn, x, z),
    blocks(eye: Point3, target: Point3, cut: CrossingCut | null): boolean {
      const length: number = Math.hypot(target.x - eye.x, target.y - eye.y, target.z - eye.z);
      const steps: number = Math.floor((length - TERRAIN_SIGHT.nearTarget) / TERRAIN_SIGHT.march);
      const pointAt = (step: number): Point3 => {
        const t: number = (step * TERRAIN_SIGHT.march) / length;
        return { x: eye.x + (target.x - eye.x) * t, y: eye.y + (target.y - eye.y) * t, z: eye.z + (target.z - eye.z) * t };
      };
      let above: boolean | null = null;
      for (let step: number = 0; step <= steps; step += 1) {
        while (step % TERRAIN_SIGHT.stride === 0 && step + TERRAIN_SIGHT.stride <= steps && clearAbove(drawn.ceilings, pointAt(step), pointAt(step + TERRAIN_SIGHT.stride))) step += TERRAIN_SIGHT.stride;
        const { x, y, z } = pointAt(step);
        const ground: number | null = heightIn(drawn, x, z);
        const now: boolean | null = ground === null ? null : y > ground;
        if (above === true && now === false && (cut === null || !cut(x, y, z))) return true;
        above = now;
      }
      return false;
    },
  };
  made.set(zone, { sight, drawn });
  return sight;
}

const view: PerspectiveCamera = new PerspectiveCamera(CAMERA.fov, TERRAIN_SIGHT.aspect, TERRAIN_SIGHT.near, TERRAIN_SIGHT.far);
const centre: Vector3 = new Vector3();
const projected: Vector3 = new Vector3();
const toView: Vector3 = new Vector3();

function footLift(zone: ZoneDef, x: number, z: number): number {
  return withClimb(zone, liftAt(zone, x, z), x, z, true);
}

export function cameraEye(zone: ZoneDef, x: number, z: number): Vector3 {
  const yaw: number = (CAMERA.yawDegrees * Math.PI) / 180;
  const pitch: number = (CAMERA.pitchDegrees * Math.PI) / 180;
  const lookY: number = footLift(zone, x, z) + CAMERA.lookHeight;
  return new Vector3(x + Math.sin(yaw) * Math.cos(pitch) * CAMERA.distance, lookY + Math.sin(pitch) * CAMERA.distance, z + Math.cos(yaw) * Math.cos(pitch) * CAMERA.distance);
}

function depthOf(x: number, y: number, z: number): number {
  return -toView.set(x, y, z).applyMatrix4(view.matrixWorldInverse).z;
}

export function heroHidden(sight: TerrainSight, zone: ZoneDef, x: number, z: number, cutaway: boolean): boolean {
  const floor: number = footLift(zone, x, z);
  const eye: Vector3 = cameraEye(zone, x, z);
  view.position.copy(eye);
  view.lookAt(x, floor + CAMERA.lookHeight, z);
  view.updateMatrixWorld(true);
  const heroDepth: number = depthOf(x, floor + CUTAWAY.heroHeight, z);
  centre.set(x, floor + CUTAWAY.heroHeight, z).project(view);
  return TERRAIN_SIGHT.heights.every((height: number): boolean => {
    projected.set(x, floor + height, z).project(view);
    const ring: number = ringWeight(((projected.x - centre.x) * TERRAIN_SIGHT.aspect) / 2, (projected.y - centre.y) / 2);
    const cut: CrossingCut | null = cutaway ? (px: number, py: number, pz: number): boolean => ring * frontWeight(heroDepth, depthOf(px, py, pz)) * highWeight(py - floor) >= CUTAWAY.cleared : null;
    return sight.blocks(eye, { x, y: floor + height, z }, cut);
  });
}

function withClimb(zone: ZoneDef, below: number, x: number, z: number, lifted: boolean): number {
  const climbed: number | null = climbHere(zone, x, z);
  if (climbed === null || Number.isNaN(below)) return below;
  return Math.max(below, lifted ? climbed - zone.floorHeight : climbed);
}

export function clickHeight(zone: ZoneDef): (x: number, z: number) => number {
  const sight: TerrainSight | null = createTerrainSight(zone);
  if (sight === null) return (x: number, z: number): number => withClimb(zone, heightAt(zone, x, z), x, z, false);
  return (x: number, z: number): number => withClimb(zone, clickGround(zone, sight, x, z), x, z, true);
}

function clickGround(zone: ZoneDef, sight: TerrainSight, x: number, z: number): number {
  const drawn: number | null = sight.drawnHeight(x, z);
  if (drawn === null) return Number.NaN;
  return floorAt(zone, x, z) ? Math.max(drawn, heightAt(zone, x, z) - zone.floorHeight) : drawn;
}

const CELL_CORNERS: readonly (readonly [number, number])[] = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
];

export function clickFloor(zone: ZoneDef): FloorTest {
  const drawn: boolean = drawsTerrain(zone);
  const floorY = (x: number, z: number): number => withClimb(zone, drawn ? liftAt(zone, x, z) : heightAt(zone, x, z), x, z, drawn);
  const step: number = GROUND_TERRAIN.step;
  return (x: number, y: number, z: number): boolean => {
    if (!floorAt(zone, x, z)) return false;
    let low: number = floorY(x, z);
    let high: number = low;
    const left: number = Math.floor(x / step) * step;
    const top: number = Math.floor(z / step) * step;
    for (const [across, down] of CELL_CORNERS) {
      const cx: number = left + across * step;
      const cz: number = top + down * step;
      if (!floorAt(zone, cx, cz)) continue;
      const height: number = floorY(cx, cz);
      low = Math.min(low, height);
      high = Math.max(high, height);
    }
    return y >= low - TERRAIN_SIGHT.floorRise && y <= high + TERRAIN_SIGHT.floorRise;
  };
}

export type ClickRule = 'surface' | 'floor';

export interface FloorSpot {
  readonly x: number;
  readonly z: number;
}

export interface ClickLanding {
  readonly miss: number;
  readonly height: number;
  readonly windowed: boolean;
  readonly nearer: boolean;
}

const clickRay: Ray = new Ray();
const landed: Vector3 = new Vector3();

export function clickLanding(sight: TerrainSight, zone: ZoneDef, hero: FloorSpot, target: FloorSpot, radius: number | null, rule: ClickRule): ClickLanding {
  const heroFloor: number = footLift(zone, hero.x, hero.z);
  const heightOf: (x: number, z: number) => number = clickHeight(zone);
  const drawnFloor: number = heightOf(target.x, target.z);
  const floor: number = Number.isNaN(drawnFloor) ? footLift(zone, target.x, target.z) : drawnFloor - TERRAIN_SIGHT.aimSink;
  const eye: Vector3 = cameraEye(zone, hero.x, hero.z);
  view.position.copy(eye);
  view.lookAt(hero.x, heroFloor + CAMERA.lookHeight, hero.z);
  view.updateMatrixWorld(true);
  const opened: boolean = radius !== null && terrainHides(sight, { x: hero.x, z: hero.z, floor: heroFloor }, eye);
  centre.set(hero.x, heroFloor + CUTAWAY.heroHeight, hero.z).project(view);
  projected.set(target.x, floor, target.z).project(view);
  const through: PassThrough | null =
    opened && radius !== null
      ? throughWindow({ level: 1, depth: depthOf(hero.x, heroFloor + CUTAWAY.heroHeight, hero.z), floor: heroFloor, across: ((projected.x - centre.x) / 2) * TERRAIN_SIGHT.aspect, up: (projected.y - centre.y) / 2, radius, inverse: view.matrixWorldInverse })
      : null;
  clickRay.origin.copy(eye);
  clickRay.direction.set(target.x - eye.x, floor - eye.y, target.z - eye.z).normalize();
  const isFloor: FloorTest = clickFloor(zone);
  const hit: Vector3 | null = rule === 'floor' ? rayToFloor(clickRay, heightOf, isFloor, landed, through) : rayToSurface(clickRay, heightOf, landed, through);
  const nearer: boolean = hit !== null && isFloor(hit.x, hit.y, hit.z) && hit.distanceTo(eye) < Math.hypot(target.x - eye.x, floor - eye.y, target.z - eye.z);
  return { miss: hit === null ? Number.POSITIVE_INFINITY : Math.hypot(hit.x - target.x, hit.z - target.z), height: hit === null ? Number.NaN : hit.y, windowed: through !== null, nearer };
}

export function clickMiss(sight: TerrainSight, zone: ZoneDef, x: number, z: number, window: boolean, rule: ClickRule = 'floor'): number {
  return clickLanding(sight, zone, { x, z }, { x, z }, window ? CUTAWAY.radius : null, rule).miss;
}
