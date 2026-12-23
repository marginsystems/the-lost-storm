import { Box3, Matrix4, Quaternion, Vector3 } from 'three';
import type { BufferAttribute, BufferGeometry, InterleavedBufferAttribute, Object3D } from 'three';
import type { Blow } from './body-recoil.ts';
import { isMesh } from './rest-looks.ts';

export const HELD_DROP = {
  release: 0.16,
  gravity: 13,
  carried: 0.55,
  fastest: 3.2,
  push: 0.7,
  air: 2.6,
  topple: 15,
  toppleStart: 0.8,
  bounce: 0.24,
  quiet: 0.5,
  grip: 0.0009,
  ends: 0.3,
  level: 0.002,
  rounds: 4,
  longestStep: 1 / 30,
} as const;

export interface DroppedShape {
  readonly points: readonly Vector3[];
  readonly middle: Vector3;
  readonly flat: readonly [Quaternion, Quaternion];
}

export interface HeldDrop {
  blame(by: Blow | null): void;
  begin(holders: readonly Object3D[]): void;
  step(dt: number, floor: number): void;
  resting(): boolean;
  reset(): void;
}

interface Home {
  readonly position: Vector3;
  readonly quaternion: Quaternion;
  readonly scale: Vector3;
}

interface Dropped {
  readonly holder: Object3D;
  readonly home: Home;
  readonly shape: DroppedShape;
  readonly last: Vector3;
  readonly speed: Vector3;
  readonly middle: Vector3;
  readonly turn: Quaternion;
  readonly rest: Quaternion;
  readonly scale: Vector3;
  toppling: number;
  depth: number;
  loose: boolean;
  tracked: boolean;
  still: boolean;
}

type Axis = 0 | 1 | 2;

const AXES: readonly Axis[] = [0, 1, 2];
const SIDES: readonly number[] = [-1, -0.4, 0, 0.4, 1];
const UP: Vector3 = new Vector3(0, 1, 0);
const matrix: Matrix4 = new Matrix4();
const parentInverse: Matrix4 = new Matrix4();
const spot: Vector3 = new Vector3();

export function cornersOf(object: Object3D): Vector3[] {
  if (!isMesh(object)) return [];
  const position: BufferAttribute | InterleavedBufferAttribute = object.geometry.getAttribute('position');
  return Array.from({ length: position.count }, (_: unknown, index: number): Vector3 => new Vector3().fromBufferAttribute(position, index));
}

function pointsOf(holder: Object3D): Vector3[] {
  const points: Vector3[] = [];
  const inside = (object: Object3D, from: Matrix4): void => {
    object.updateMatrix();
    const at: Matrix4 = object === holder ? from : from.clone().multiply(object.matrix);
    for (const point of cornersOf(object)) points.push(point.applyMatrix4(at));
    for (const child of object.children) inside(child, at);
  };
  inside(holder, new Matrix4());
  return points;
}

function unit(axis: Axis, sign: number): Vector3 {
  return new Vector3().setComponent(axis, sign);
}

function lowest(points: readonly Vector3[], up: Vector3, long: Axis, from: number, to: number): Vector3 | null {
  let found: Vector3 | null = null;
  for (const point of points) {
    const along: number = point.getComponent(long);
    if (along < from || along > to) continue;
    if (found === null || point.dot(up) < found.dot(up)) found = point;
  }
  return found;
}

interface Lying {
  readonly turn: Quaternion;
  readonly touching: readonly Vector3[];
}

function lying(points: readonly Vector3[], box: Box3, long: Axis, thin: Axis, side: number): Lying {
  const near: number = box.min.getComponent(long);
  const far: number = box.max.getComponent(long);
  const reach: number = (far - near) * HELD_DROP.ends;
  const up: Vector3 = unit(thin, side);
  for (let round: number = 0; round < HELD_DROP.rounds; round++) {
    const low: Vector3 | null = lowest(points, up, long, near, near + reach);
    const high: Vector3 | null = lowest(points, up, long, far - reach, far);
    if (low === null || high === null) break;
    const run: number = high.getComponent(long) - low.getComponent(long);
    const climb: number = (high.getComponent(thin) - low.getComponent(thin)) * side;
    if (run > 0) up.copy(unit(thin, side)).addScaledVector(unit(long, 1), -climb / run).normalize();
  }
  const touching: readonly (Vector3 | null)[] = [lowest(points, up, long, near, near + reach), lowest(points, up, long, far - reach, far), lowest(points, up, long, near, far)];
  return { turn: new Quaternion().setFromUnitVectors(up, UP), touching: touching.filter((point: Vector3 | null): point is Vector3 => point !== null) };
}

const SHAPES: WeakMap<BufferGeometry, DroppedShape> = new WeakMap<BufferGeometry, DroppedShape>();

function geometryIn(object: Object3D): BufferGeometry | null {
  if (isMesh(object)) return object.geometry;
  for (const child of object.children) {
    const found: BufferGeometry | null = geometryIn(child);
    if (found !== null) return found;
  }
  return null;
}

export function droppedShape(holder: Object3D): DroppedShape | null {
  const geometry: BufferGeometry | null = geometryIn(holder);
  if (geometry === null) return null;
  const known: DroppedShape | null = SHAPES.get(geometry) ?? measured(holder);
  if (known !== null) SHAPES.set(geometry, known);
  return known;
}

function measured(holder: Object3D): DroppedShape | null {
  const points: readonly Vector3[] = pointsOf(holder);
  if (points.length === 0) return null;
  const box: Box3 = new Box3().setFromPoints([...points]);
  const size: Vector3 = box.getSize(new Vector3());
  const bySize: readonly Axis[] = AXES.toSorted((a: Axis, b: Axis): number => size.getComponent(a) - size.getComponent(b));
  const thin: Axis = bySize[0] ?? 0;
  const long: Axis = bySize[2] ?? 1;
  const face: Lying = lying(points, box, long, thin, 1);
  const back: Lying = lying(points, box, long, thin, -1);
  return { points: [...new Set<Vector3>([...hullOf(points), ...face.touching, ...back.touching])], middle: box.getCenter(new Vector3()), flat: [face.turn, back.turn] };
}

function hullOf(points: readonly Vector3[]): Vector3[] {
  const kept: Set<Vector3> = new Set<Vector3>();
  for (const x of SIDES) {
    for (const y of SIDES) {
      for (const z of SIDES) {
        const toward: Vector3 = new Vector3(x, y, z);
        let best: Vector3 | null = null;
        for (const point of points) if (best === null || point.dot(toward) > best.dot(toward)) best = point;
        if (best !== null) kept.add(best);
      }
    }
  }
  return [...kept];
}

function restNear(shape: DroppedShape, turn: Quaternion): Quaternion {
  const upright = (flat: Quaternion): Quaternion => {
    const up: Vector3 = UP.clone().applyQuaternion(flat.clone().invert()).applyQuaternion(turn);
    return new Quaternion().setFromUnitVectors(up, UP).multiply(turn);
  };
  const [one, other] = shape.flat.map(upright);
  if (one === undefined || other === undefined) return turn.clone();
  return turn.angleTo(one) <= turn.angleTo(other) ? one : other;
}

export function depthBelow(shape: DroppedShape, turn: Quaternion, scale: Vector3): number {
  let least: number = Infinity;
  for (const point of shape.points) least = Math.min(least, spot.copy(point).sub(shape.middle).multiply(scale).applyQuaternion(turn).y);
  return -least;
}

function homeOf(holder: Object3D): Home {
  return { position: holder.position.clone(), quaternion: holder.quaternion.clone(), scale: holder.scale.clone() };
}

function goHome(holder: Object3D, home: Home): void {
  holder.position.copy(home.position);
  holder.quaternion.copy(home.quaternion);
  holder.scale.copy(home.scale);
}

function track(piece: Dropped, dt: number): void {
  piece.holder.updateWorldMatrix(true, false);
  piece.holder.matrixWorld.decompose(spot, piece.turn, piece.scale);
  piece.middle.copy(piece.shape.middle).applyMatrix4(piece.holder.matrixWorld);
  if (piece.tracked && dt > 0) piece.speed.copy(piece.middle).sub(piece.last).divideScalar(dt);
  piece.last.copy(piece.middle);
  piece.tracked = true;
}

function letGo(piece: Dropped, blow: Blow | null): void {
  piece.loose = true;
  piece.speed.multiplyScalar(HELD_DROP.carried).clampLength(0, HELD_DROP.fastest);
  if (blow !== null) piece.speed.add(spot.set(blow.x, 0, blow.z).multiplyScalar(blow.strength * HELD_DROP.push));
  piece.rest.copy(restNear(piece.shape, piece.turn));
}

function fly(piece: Dropped, dt: number, floor: number): void {
  piece.speed.y -= HELD_DROP.gravity * dt;
  piece.middle.addScaledVector(piece.speed, dt);
  const down: number = floor + depthBelow(piece.shape, piece.turn, piece.scale);
  const touching: boolean = piece.middle.y <= down;
  piece.toppling = touching || piece.toppling > 0 ? Math.max(piece.toppling, HELD_DROP.toppleStart) + HELD_DROP.topple * dt : 0;
  const step: number = Math.max(HELD_DROP.air, piece.toppling) * dt;
  const settled: boolean = piece.turn.angleTo(piece.rest) <= Math.max(step, HELD_DROP.level);
  if (settled) piece.turn.copy(piece.rest);
  else piece.turn.rotateTowards(piece.rest, step);
  piece.depth = depthBelow(piece.shape, piece.turn, piece.scale);
  const ground: number = floor + piece.depth;
  if (piece.middle.y > ground) return;
  piece.middle.y = ground;
  const grip: number = HELD_DROP.grip ** dt;
  piece.speed.x *= grip;
  piece.speed.z *= grip;
  piece.speed.y = piece.speed.y < -HELD_DROP.quiet ? -piece.speed.y * HELD_DROP.bounce : 0;
  piece.still = piece.speed.y === 0 && settled && Math.hypot(piece.speed.x, piece.speed.z) < HELD_DROP.quiet / 10;
}

function place(piece: Dropped): void {
  const parent: Object3D | null = piece.holder.parent;
  if (parent === null) return;
  parent.updateWorldMatrix(true, false);
  parentInverse.copy(parent.matrixWorld).invert();
  spot.copy(piece.shape.middle).multiply(piece.scale).applyQuaternion(piece.turn);
  matrix.compose(spot.subVectors(piece.middle, spot), piece.turn, piece.scale).premultiply(parentInverse);
  matrix.decompose(piece.holder.position, piece.holder.quaternion, piece.holder.scale);
}

export function createHeldDrop(): HeldDrop {
  let blow: Blow | null = null;
  let pieces: Dropped[] = [];
  let age: number = 0;
  return {
    blame(by: Blow | null): void {
      blow = by;
    },
    begin(holders: readonly Object3D[]): void {
      age = 0;
      pieces = [];
      for (const holder of holders) {
        const shape: DroppedShape | null = droppedShape(holder);
        if (shape === null) continue;
        pieces.push({ holder, home: homeOf(holder), shape, last: new Vector3(), speed: new Vector3(), middle: new Vector3(), turn: new Quaternion(), rest: new Quaternion(), scale: new Vector3(1, 1, 1), toppling: 0, depth: 0, loose: false, tracked: false, still: false });
      }
    },
    step(dt: number, floor: number): void {
      age += dt;
      for (const piece of pieces) {
        if (!piece.loose) {
          track(piece, dt);
          if (age < HELD_DROP.release) continue;
          letGo(piece, blow);
        } else if (piece.still) piece.middle.y = floor + piece.depth;
        else {
          for (let left: number = dt; left > 0; left -= HELD_DROP.longestStep) fly(piece, Math.min(left, HELD_DROP.longestStep), floor);
        }
        place(piece);
      }
    },
    resting: (): boolean => pieces.every((piece: Dropped): boolean => piece.still),
    reset(): void {
      for (const piece of pieces) goHome(piece.holder, piece.home);
      pieces = [];
      blow = null;
    },
  };
}
