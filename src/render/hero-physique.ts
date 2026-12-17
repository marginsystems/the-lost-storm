import type { BufferGeometry, InterleavedBufferAttribute, SkinnedMesh } from 'three';
import { BufferAttribute, DynamicDrawUsage, Sphere } from 'three';
import { BODY_PARTS, NEUTRAL_PROPORTION } from '../../sim/appearance.ts';
import type { BodyPart, BodyProportions, CreatorFrame } from '../../sim/appearance.ts';
import { shareWearGeometry } from './wearables.ts';

interface FrameShape {
  readonly shoulderY: readonly [number, number, number];
  readonly shoulderX: readonly [number, number, number, number];
  readonly chestY: readonly [number, number, number];
  readonly waistY: readonly [number, number, number];
  readonly hipY: readonly [number, number, number];
  readonly armX: readonly [number, number, number, number];
  readonly armZ: number;
  readonly legX: number;
}

const FRAME: Readonly<Record<CreatorFrame, FrameShape>> = {
  man: {
    shoulderY: [1.30, 1.455, 1.60],
    shoulderX: [0.10, 0.195, 0.23, 0.46],
    chestY: [1.21, 1.365, 1.49],
    waistY: [1.035, 1.205, 1.335],
    hipY: [0.86, 1.03, 1.19],
    armX: [0.205, 0.33, 0.46, 0.655],
    armZ: -0.065,
    legX: 0.091,
  },
  woman: {
    shoulderY: [1.27, 1.418, 1.57],
    shoulderX: [0.085, 0.155, 0.20, 0.41],
    chestY: [1.175, 1.325, 1.465],
    waistY: [1.005, 1.155, 1.29],
    hipY: [0.84, 1.013, 1.15],
    armX: [0.175, 0.29, 0.41, 0.615],
    armZ: -0.054,
    legX: 0.111,
  },
};

const SHAPE = {
  bounds: 0.065,
  shoulderSpan: 0.029,
  torsoX: [0.155, 0.24],
  torsoZ: -0.045,
  chestWidth: 0.12,
  chestDepth: 0.065,
  waistWidth: 0.19,
  waistDepth: 0.17,
  hipWidth: 0.14,
  hipDepth: 0.11,
  armWidth: 0.23,
  legY: [0.30, 0.59, 0.88, 1.045],
  legSide: [0.015, 0.071],
  legWidth: 0.20,
  legDepth: 0.19,
} as const;

type Attribute = BufferAttribute | InterleavedBufferAttribute;

interface ShapedMesh {
  readonly source: BufferGeometry;
  readonly rest: Attribute;
  readonly position: BufferAttribute;
}

export interface HeroPhysique {
  attach(mesh: SkinnedMesh): void;
  detach(mesh: SkinnedMesh): void;
  source(mesh: SkinnedMesh): BufferGeometry;
  set(value: BodyProportions): void;
  dispose(): void;
}

function smooth(lo: number, hi: number, value: number): number {
  const t: number = Math.min(1, Math.max(0, (value - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}

function band(lo: number, middle: number, hi: number, value: number): number {
  return smooth(lo, middle, value) * (1 - smooth(middle, hi, value));
}

function plateau(lo: number, start: number, end: number, hi: number, value: number): number {
  return smooth(lo, start, value) * (1 - smooth(end, hi, value));
}

function amount(value: number): number {
  return Math.min(1, Math.max(-1, (value - NEUTRAL_PROPORTION) / NEUTRAL_PROPORTION));
}

function weights(values: BodyProportions): BodyProportions {
  return {
    shoulders: amount(values.shoulders),
    chest: amount(values.chest),
    waist: amount(values.waist),
    hips: amount(values.hips),
    arms: amount(values.arms),
    legs: amount(values.legs),
  };
}

function apply({ rest, position }: ShapedMesh, frame: FrameShape, w: BodyProportions): void {
  const [shoulderLo, shoulderMid, shoulderHi] = frame.shoulderY;
  const [shoulderXLo, shoulderXStart, shoulderXEnd, shoulderXHi] = frame.shoulderX;
  const [chestLo, chestMid, chestHi] = frame.chestY;
  const [waistLo, waistMid, waistHi] = frame.waistY;
  const [hipLo, hipMid, hipHi] = frame.hipY;
  const [armXLo, armXStart, armXEnd, armXHi] = frame.armX;
  const [torsoLo, torsoHi] = SHAPE.torsoX;
  const [legLo, legStart, legEnd, legHi] = SHAPE.legY;
  const [legSideLo, legSideHi] = SHAPE.legSide;
  for (let vertex: number = 0; vertex < rest.count; vertex += 1) {
    const x: number = rest.getX(vertex);
    const y: number = rest.getY(vertex);
    const z: number = rest.getZ(vertex);
    const across: number = Math.abs(x);
    const sign: number = Math.sign(x);
    const torso: number = 1 - smooth(torsoLo, torsoHi, across);
    const depth: number = z - SHAPE.torsoZ;
    const shoulderBand: number = band(shoulderLo, shoulderMid, shoulderHi, y);
    const shoulder: number = w.shoulders * shoulderBand * plateau(shoulderXLo, shoulderXStart, shoulderXEnd, shoulderXHi, across);
    const chest: number = w.chest * band(chestLo, chestMid, chestHi, y) * torso;
    const waist: number = w.waist * band(waistLo, waistMid, waistHi, y) * torso;
    const hip: number = w.hips * band(hipLo, hipMid, hipHi, y) * torso;
    const arm: number = w.arms * plateau(armXLo, armXStart, armXEnd, armXHi, across) * shoulderBand;
    const leg: number = w.legs * plateau(legLo, legStart, legEnd, legHi, y) * smooth(legSideLo, legSideHi, across);
    position.setXYZ(
      vertex,
      x + sign * SHAPE.shoulderSpan * shoulder + x * (SHAPE.chestWidth * chest + SHAPE.waistWidth * waist + SHAPE.hipWidth * hip)
        + (x - sign * frame.legX) * SHAPE.legWidth * leg,
      y + (y - frame.shoulderY[1]) * SHAPE.armWidth * arm,
      z + depth * (SHAPE.chestDepth * chest + SHAPE.waistDepth * waist + SHAPE.hipDepth * hip + SHAPE.legDepth * leg)
        + (z - frame.armZ) * SHAPE.armWidth * arm,
    );
  }
  position.needsUpdate = true;
}

interface ShapedPositions {
  readonly frame: FrameShape;
  readonly weights: BodyProportions;
  readonly array: Float32Array;
}

const shapedPositions: WeakMap<BufferGeometry, ShapedPositions> = new WeakMap<BufferGeometry, ShapedPositions>();

function sameWeights(a: BodyProportions, b: BodyProportions): boolean {
  return BODY_PARTS.every((part: BodyPart): boolean => a[part] === b[part]);
}

function applyKept(dressed: ShapedMesh, frame: FrameShape, w: BodyProportions): void {
  const kept: ShapedPositions | undefined = shapedPositions.get(dressed.source);
  if (kept !== undefined && kept.frame === frame && sameWeights(kept.weights, w) && kept.array.length === dressed.position.array.length) {
    dressed.position.array.set(kept.array);
    dressed.position.needsUpdate = true;
    return;
  }
  apply(dressed, frame, w);
  shapedPositions.set(dressed.source, { frame, weights: w, array: Float32Array.from(dressed.position.array) });
}

export function createHeroPhysique(frame: string, value: BodyProportions): HeroPhysique | null {
  if (frame !== 'man' && frame !== 'woman') return null;
  const shape: FrameShape = FRAME[frame];
  const meshes: Map<SkinnedMesh, ShapedMesh> = new Map();
  let current: BodyProportions = weights(value);
  const detach = (mesh: SkinnedMesh): void => {
    const dressed: ShapedMesh | undefined = meshes.get(mesh);
    if (dressed === undefined) return;
    meshes.delete(mesh);
    for (const name of Object.keys(mesh.geometry.attributes)) {
      if (name !== 'position') mesh.geometry.deleteAttribute(name);
    }
    mesh.geometry.setIndex(null);
    mesh.geometry.dispose();
    mesh.geometry = dressed.source;
    if (mesh.boundingSphere instanceof Sphere) mesh.boundingSphere.radius -= SHAPE.bounds;
  };
  return {
    attach(mesh: SkinnedMesh): void {
      if (meshes.has(mesh)) return;
      const source: BufferGeometry = mesh.geometry;
      const rest: Attribute | undefined = source.attributes['position'];
      if (rest === undefined || Object.keys(source.morphAttributes).length > 0) return;
      const position: BufferAttribute = new BufferAttribute(new Float32Array(rest.count * 3), 3).setUsage(DynamicDrawUsage);
      const geometry: BufferGeometry = shareWearGeometry(source);
      for (const group of source.groups) geometry.addGroup(group.start, group.count, group.materialIndex);
      geometry.setDrawRange(source.drawRange.start, source.drawRange.count);
      geometry.setAttribute('position', position);
      const dressed: ShapedMesh = { source, rest, position };
      applyKept(dressed, shape, current);
      mesh.geometry = geometry;
      meshes.set(mesh, dressed);
      if (mesh.boundingSphere instanceof Sphere) mesh.boundingSphere.radius += SHAPE.bounds;
    },
    detach,
    source(mesh: SkinnedMesh): BufferGeometry {
      return meshes.get(mesh)?.source ?? mesh.geometry;
    },
    set(values: BodyProportions): void {
      const changed: BodyProportions = weights(values);
      if (sameWeights(changed, current)) return;
      current = changed;
      for (const mesh of meshes.values()) applyKept(mesh, shape, current);
    },
    dispose(): void {
      for (const mesh of meshes.keys()) detach(mesh);
    },
  };
}
