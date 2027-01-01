import type { BufferGeometry, InterleavedBufferAttribute, SkinnedMesh } from 'three';
import { BufferAttribute, DynamicDrawUsage, Sphere } from 'three';
import { BODY_PARTS, DEFAULT_PROPORTIONS, NEUTRAL_PROPORTION } from '../../sim/appearance.ts';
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
  readonly forearm?: typeof FOREARM;
  readonly legX: number;
}

const FRAME: Readonly<Record<CreatorFrame | 'mage', FrameShape>> = {
  mage: {
    shoulderY: [1.11, 1.212, 1.283],
    shoulderX: [0.055, 0.133, 0.17, 0.31],
    chestY: [1.025, 1.122, 1.234],
    waistY: [0.857, 1.004, 1.103],
    hipY: [0.727, 0.855, 1.015],
    armX: [0.155, 0.216, 0.34, 0.433],
    armZ: -0.026,
    legX: 0.074,
  },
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

const TRAVELLER = { shoulders: 0.64, chest: 0.38, arms: 0.68 } as const;
const FOREARM = {
  elbow: 0.447, cuff: 0.526, peak: 0.548, wrist: 0.63, width: 0.114,
  y: 1.451, z: -0.079, bend: 0.485, hand: 0.642, offset: 0.016,
} as const;
const LEGS = {
  thigh: [0.56, 0.7, 0.775, 0.92], thighGain: 0.44,
  calf: [0.195, 0.378, 0.505], calfGain: 0.4, calfTaper: 0.32, calfZ: -0.045,
  rearStart: 0.235, rearDepth: 0.095, rearInset: 0.0055,
} as const;
const TRAVELLER_FRAME: FrameShape = { ...FRAME.man, forearm: FOREARM };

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
  readonly geometry: BufferGeometry;
  readonly rest: Attribute;
  readonly position: BufferAttribute;
}

export interface HeroPhysique {
  attach(mesh: SkinnedMesh): void;
  detach(mesh: SkinnedMesh): void;
  source(mesh: SkinnedMesh, base?: BufferGeometry): BufferGeometry;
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

function amount(value: number, middle: number = 0): number {
  const offset: number = Math.min(1, Math.max(-1, (value - NEUTRAL_PROPORTION) / NEUTRAL_PROPORTION));
  return offset + middle * (1 - Math.abs(offset));
}

function weights(values: BodyProportions, traveller: boolean): BodyProportions {
  return {
    shoulders: amount(values.shoulders, traveller ? TRAVELLER.shoulders : 0),
    chest: amount(values.chest, traveller ? TRAVELLER.chest : 0),
    waist: amount(values.waist),
    hips: amount(values.hips),
    arms: amount(values.arms, traveller ? TRAVELLER.arms : 0),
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
  const forearm = frame.forearm;
  const fullness: number = (1 + w.arms) * 0.5;
  const legPreset: number = 1 - Math.abs(w.legs);
  const thighGain: number = LEGS.thighGain * legPreset;
  const calfGain: number = LEGS.calfGain * w.legs - LEGS.calfTaper * legPreset;
  const rearInset: number = LEGS.rearInset * (1 - Math.max(0, w.legs));
  for (let vertex: number = 0; vertex < rest.count; vertex += 1) {
    const x: number = rest.getX(vertex);
    const y: number = rest.getY(vertex);
    const z: number = rest.getZ(vertex);
    const across: number = Math.abs(x);
    const sign: number = Math.sign(x);
    const torso: number = 1 - smooth(torsoLo, torsoHi, across);
    const mage: boolean = frame === FRAME.mage;
    const depth: number = mage ? z : z - SHAPE.torsoZ;
    const strength: number = mage ? 0.64 : 1;
    const shoulderBand: number = band(shoulderLo, shoulderMid, shoulderHi, y);
    const shoulder: number = w.shoulders * strength * shoulderBand * plateau(shoulderXLo, shoulderXStart, shoulderXEnd, shoulderXHi, across);
    const chest: number = w.chest * strength * band(chestLo, chestMid, chestHi, y) * torso;
    const waist: number = w.waist * strength * band(waistLo, waistMid, waistHi, y) * torso;
    const hip: number = w.hips * strength * band(hipLo, hipMid, hipHi, y) * torso;
    const arm: number = w.arms * strength * plateau(armXLo, armXStart, armXEnd, armXHi, across) * (mage ? smooth(0.93, 1.01, y) : shoulderBand);
    let armY: number = (y - frame.shoulderY[1] + (mage ? (across - 0.14) * 0.61 : 0)) * SHAPE.armWidth * arm;
    let armZ: number = (z - frame.armZ) * SHAPE.armWidth * arm;
    if (forearm !== undefined && across > forearm.elbow && across < forearm.wrist && shoulderBand > 0) {
      const gain: number = forearm.width * fullness * plateau(forearm.elbow, forearm.cuff, forearm.peak, forearm.wrist, across);
      const centreZ: number = forearm.z + forearm.offset * smooth(forearm.bend, forearm.hand, across);
      armY += (y - forearm.y) * gain;
      armZ += (z - centreZ) * gain;
    }
    const side: number = smooth(legSideLo, legSideHi, across);
    let leg: number = w.legs * strength * (mage ? plateau(0.18, 0.43, 0.715, 0.858, y) : plateau(legLo, legStart, legEnd, legHi, y)) * side;
    let calf: number = 0;
    let rear: number = 0;
    if (frame === TRAVELLER_FRAME) {
      if (y > LEGS.thigh[0] && y < LEGS.thigh[3]) leg += thighGain * plateau(...LEGS.thigh, y) * side;
      if (y > LEGS.calf[0] && y < LEGS.calf[2]) {
        calf = calfGain * band(...LEGS.calf, y) * side;
        if (y > LEGS.rearStart && z < LEGS.calfZ) {
          rear = rearInset * band(LEGS.rearStart, LEGS.calf[1], LEGS.calf[2], y) * smooth(0, LEGS.rearDepth, LEGS.calfZ - z) * side;
        }
      }
    }
    position.setXYZ(
      vertex,
      x + sign * SHAPE.shoulderSpan * shoulder + x * (SHAPE.chestWidth * chest + SHAPE.waistWidth * waist + SHAPE.hipWidth * hip)
        + (x - sign * frame.legX) * SHAPE.legWidth * (leg + calf),
      y + armY,
      z + depth * (SHAPE.chestDepth * chest + SHAPE.waistDepth * waist + SHAPE.hipDepth * hip + SHAPE.legDepth * leg)
        + armZ + (z - LEGS.calfZ) * SHAPE.legDepth * calf + rear,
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

const travellerShapes: WeakMap<BufferGeometry, ShapedMesh> = new WeakMap();

function releaseShape(geometry: BufferGeometry): void {
  for (const name of Object.keys(geometry.attributes)) {
    if (name !== 'position') geometry.deleteAttribute(name);
  }
  geometry.morphAttributes = {};
  geometry.setIndex(null);
  geometry.dispose();
}

function shapeMesh(source: BufferGeometry, rest: Attribute, frame: FrameShape, w: BodyProportions, shared: boolean): ShapedMesh {
  const known: ShapedMesh | undefined = shared ? travellerShapes.get(source) : undefined;
  if (known !== undefined) return known;
  const position: BufferAttribute = new BufferAttribute(new Float32Array(rest.count * 3), 3);
  const geometry: BufferGeometry = shareWearGeometry(source);
  for (const group of source.groups) geometry.addGroup(group.start, group.count, group.materialIndex);
  geometry.setDrawRange(source.drawRange.start, source.drawRange.count);
  geometry.setAttribute('position', position);
  const dressed: ShapedMesh = { source, geometry, rest, position };
  if (shared) {
    apply(dressed, frame, w);
    travellerShapes.set(source, dressed);
    const release = (): void => {
      source.removeEventListener('dispose', release);
      travellerShapes.delete(source);
      releaseShape(geometry);
    };
    source.addEventListener('dispose', release);
  } else {
    position.setUsage(DynamicDrawUsage);
    applyKept(dressed, frame, w);
  }
  return dressed;
}

export function createHeroPhysique(frame: string, value: BodyProportions | undefined, traveller: boolean): HeroPhysique | null {
  if (value === undefined && !traveller) return null;
  if (frame !== 'man' && frame !== 'woman' && frame !== 'mage') return null;
  const shared: boolean = value === undefined;
  const shape: FrameShape = traveller && frame === 'man' ? TRAVELLER_FRAME : FRAME[frame];
  const meshes: Map<SkinnedMesh, ShapedMesh> = new Map();
  let current: BodyProportions = weights(value ?? DEFAULT_PROPORTIONS, traveller);
  const detach = (mesh: SkinnedMesh): void => {
    const dressed: ShapedMesh | undefined = meshes.get(mesh);
    if (dressed === undefined) return;
    meshes.delete(mesh);
    if (!shared) releaseShape(dressed.geometry);
    mesh.geometry = dressed.source;
    if (mesh.boundingSphere instanceof Sphere) mesh.boundingSphere.radius -= SHAPE.bounds;
  };
  return {
    attach(mesh: SkinnedMesh): void {
      if (meshes.has(mesh)) return;
      const source: BufferGeometry = mesh.geometry;
      const rest: Attribute | undefined = source.attributes['position'];
      if (rest === undefined) return;
      if (Object.keys(source.morphAttributes).length > 0 && (frame !== 'mage' || !source.morphTargetsRelative || mesh.name.startsWith('hair'))) return;
      const dressed: ShapedMesh = shapeMesh(source, rest, shape, current, shared);
      mesh.geometry = dressed.geometry;
      meshes.set(mesh, dressed);
      if (mesh.boundingSphere instanceof Sphere) mesh.boundingSphere.radius += SHAPE.bounds;
    },
    detach,
    source(mesh: SkinnedMesh, base: BufferGeometry = mesh.geometry): BufferGeometry {
      return meshes.get(mesh)?.source ?? base;
    },
    set(values: BodyProportions): void {
      if (shared) return;
      const changed: BodyProportions = weights(values, traveller);
      if (sameWeights(changed, current)) return;
      current = changed;
      for (const mesh of meshes.values()) applyKept(mesh, shape, current);
    },
    dispose(): void {
      for (const mesh of meshes.keys()) detach(mesh);
    },
  };
}
