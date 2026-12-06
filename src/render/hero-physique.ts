import type { BufferGeometry, SkinnedMesh } from 'three';
import { BufferAttribute, Sphere } from 'three';

const PHYSIQUE = {
  neutral: 50,
  chestSide: [0.09, 0.19],
  chestFront: [0.03, 0.124],
  thighHeight: [0.68, 0.87, 1.06],
  thighSide: [0.02, 0.07],
  thighCentre: 0.1,
  thighWidth: 0.065,
  thighDepth: 0.052,
  thighBack: 0.035,
  motionLift: 0.009,
  motionDepth: 0.004,
  motionEase: 12,
  motionStill: 0.001,
  motionRate: 13,
  motionPace: 9,
  motionBase: 0.65,
  bounds: 0.06,
  man: { chestHeight: [1.17, 1.37, 1.53], chestDepth: 0.025, chestWidth: 0.075 },
  woman: { chestHeight: [1.16, 1.34, 1.49], chestDepth: 0.045, chestWidth: 0.055 },
} as const;

type Frame = 'man' | 'woman';

export interface HeroPhysique {
  attach(mesh: SkinnedMesh): void;
  detach(mesh: SkinnedMesh): void;
  set(value: number): void;
  step(this: void, dt: number, intensity: number, reduced?: boolean): void;
  dispose(): void;
}

function smooth(lo: number, hi: number, value: number): number {
  const t: number = Math.min(1, Math.max(0, (value - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}

function band(lo: number, middle: number, hi: number, value: number): number {
  return smooth(lo, middle, value) * (1 - smooth(middle, hi, value));
}

function shapeOf(source: BufferGeometry, frame: Frame): BufferGeometry | null {
  const position = source.attributes['position'];
  if (position === undefined || Object.keys(source.morphAttributes).length > 0) return null;
  const size: (typeof PHYSIQUE)[Frame] = PHYSIQUE[frame];
  const [lowerChest, chestCentre, upperChest] = size.chestHeight;
  const shape: Float32Array = new Float32Array(position.count * 3);
  const sway: Float32Array = new Float32Array(position.count * 3);
  let shaped: boolean = false;
  for (let vertex: number = 0; vertex < position.count; vertex += 1) {
    const x: number = position.getX(vertex);
    const y: number = position.getY(vertex);
    const z: number = position.getZ(vertex);
    const across: number = Math.abs(x);
    const chest: number = band(lowerChest, chestCentre, upperChest, y) * (1 - smooth(...PHYSIQUE.chestSide, across)) * smooth(...PHYSIQUE.chestFront, z);
    const thigh: number = band(...PHYSIQUE.thighHeight, y) * smooth(...PHYSIQUE.thighSide, across);
    if (chest === 0 && thigh === 0) continue;
    shaped = true;
    const offset: number = vertex * 3;
    shape[offset] = x * size.chestWidth * chest + (x - Math.sign(x) * PHYSIQUE.thighCentre) * PHYSIQUE.thighWidth * thigh;
    shape[offset + 2] = size.chestDepth * chest + (z + PHYSIQUE.thighBack) * PHYSIQUE.thighDepth * thigh;
    sway[offset + 1] = PHYSIQUE.motionLift * chest;
    sway[offset + 2] = PHYSIQUE.motionDepth * chest;
  }
  if (!shaped) return null;
  const geometry: BufferGeometry = source.clone();
  geometry.morphAttributes.position = [new BufferAttribute(shape, 3), new BufferAttribute(sway, 3)];
  geometry.morphTargetsRelative = true;
  return geometry;
}

function buildOf(value: number): number {
  return Math.min(1, Math.max(-1, (value - PHYSIQUE.neutral) / PHYSIQUE.neutral));
}

export function createHeroPhysique(frame: string, value: number): HeroPhysique | null {
  if (frame !== 'man' && frame !== 'woman') return null;
  const shaped: Map<SkinnedMesh, BufferGeometry> = new Map<SkinnedMesh, BufferGeometry>();
  let build: number = buildOf(value);
  let phase: number = 0;
  let energy: number = 0;
  let motion: number = 0;
  const apply = (mesh: SkinnedMesh): void => {
    const weights: number[] | undefined = mesh.morphTargetInfluences;
    if (weights === undefined) return;
    weights[0] = build;
    weights[1] = motion * (PHYSIQUE.motionBase + (1 - PHYSIQUE.motionBase) * build);
  };
  const detach = (mesh: SkinnedMesh): void => {
    const source: BufferGeometry | undefined = shaped.get(mesh);
    if (source === undefined) return;
    shaped.delete(mesh);
    mesh.geometry.dispose();
    mesh.geometry = source;
    mesh.morphTargetInfluences = undefined;
    mesh.morphTargetDictionary = undefined;
    const bounds: unknown = mesh.boundingSphere;
    if (bounds instanceof Sphere) bounds.radius -= PHYSIQUE.bounds;
  };
  const applyAll = (): void => {
    for (const mesh of shaped.keys()) apply(mesh);
  };
  return {
    attach(mesh: SkinnedMesh): void {
      const geometry: BufferGeometry | null = shapeOf(mesh.geometry, frame);
      if (geometry === null) return;
      shaped.set(mesh, mesh.geometry);
      mesh.geometry = geometry;
      mesh.updateMorphTargets();
      const bounds: unknown = mesh.boundingSphere;
      if (bounds instanceof Sphere) bounds.radius += PHYSIQUE.bounds;
      apply(mesh);
    },
    detach,
    set(next: number): void {
      const changed: number = buildOf(next);
      if (changed === build) return;
      build = changed;
      applyAll();
    },
    step(dt: number, intensity: number, reduced: boolean = false): void {
      if (reduced) {
        if (energy === 0) return;
        energy = 0;
        motion = 0;
        applyAll();
        return;
      }
      if (dt <= 0 || (energy === 0 && intensity <= 0)) return;
      const target: number = Math.min(1, Math.max(0, intensity));
      energy += (target - energy) * -Math.expm1(-PHYSIQUE.motionEase * dt);
      if (target === 0 && energy < PHYSIQUE.motionStill) energy = 0;
      phase = (phase + dt * (PHYSIQUE.motionRate + target * PHYSIQUE.motionPace)) % (Math.PI * 2);
      motion = Math.sin(phase) * energy;
      applyAll();
    },
    dispose(): void {
      for (const mesh of shaped.keys()) detach(mesh);
    },
  };
}
