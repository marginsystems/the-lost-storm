import { BufferGeometry, Float32BufferAttribute, Uint16BufferAttribute } from 'three';
import type { Bone, Color, Skeleton } from 'three';

export type Hand = -1 | 1;
export type Mount = readonly [primary: number, secondary: number, blend: number];
export type Panel = (u: number, v: number) => Stitch;

export interface Stitch {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly joint: Mount;
  readonly tone: Color;
  readonly free?: number;
}

export interface Shoulder {
  readonly clavicle: number;
  readonly arm: number;
  readonly thigh: number;
}

export interface Cut {
  readonly neck: number;
  readonly centre: number;
  readonly width: number;
  readonly shoulder: number;
  readonly height: number;
  readonly depth: number;
  readonly tilt: number;
  readonly scale: number;
  readonly hips: number;
  readonly ribs: number;
  readonly waist: number;
  readonly left: Shoulder;
  readonly right: Shoulder;
  readonly wight: boolean;
  readonly mage: boolean;
}

const MEASURE = {
  man: { neck: 1.523, centre: -0.042, width: 0.174, shoulder: 0.192, height: 1.456, depth: -0.065, tilt: 0, scale: 1 },
  woman: { neck: 1.484, centre: -0.048, width: 0.15, shoulder: 0.152, height: 1.418, depth: -0.054, tilt: 0, scale: 0.94 },
  mage: { neck: 1.268, centre: -0.028, width: 0.126, shoulder: 0.119, height: 1.227, depth: -0.022, tilt: 0.61, scale: 0.814 },
} as const;

const DRAPE = {
  trail: 0.32, lift: 0.21, spread: 0.15, twist: 0.25, ripple: 0.032, folds: 26, rise: 0.064,
} as const;

export function mantleCut(id: string, skeleton: Skeleton): Cut | null {
  const mage: boolean = id === 'hero_mage';
  const frame = mage ? MEASURE.mage : id === 'hero_wight_woman' ? MEASURE.woman : MEASURE.man;
  const joints: Map<string, number> = new Map(skeleton.bones.map((bone: Bone, index: number): [string, number] => [bone.name.replaceAll('.', ''), index]));
  const joint = (normal: string, dawn: string): number => joints.get(mage ? dawn : normal) ?? -1;
  const hips: number = joint('pelvis', 'DEF-spine');
  const ribs: number = joint('spine_03', 'DEF-spine003');
  const waist: number = joint('spine_01', 'DEF-spine001');
  const left: Shoulder = { clavicle: joint('clavicle_l', 'DEF-shoulderL'), arm: joint('upperarm_l', 'DEF-upper_armL'), thigh: joint('thigh_l', 'DEF-thighL') };
  const right: Shoulder = { clavicle: joint('clavicle_r', 'DEF-shoulderR'), arm: joint('upperarm_r', 'DEF-upper_armR'), thigh: joint('thigh_r', 'DEF-thighR') };
  if (Math.min(hips, waist, ribs, left.thigh, right.thigh, left.clavicle, left.arm, right.clavicle, right.arm) < 0) return null;
  return { ...frame, mage, wight: id.startsWith('hero_wight_'), hips, ribs, waist, left, right };
}

export function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smooth(t: number): number {
  const k: number = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
}

export class Pattern {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private readonly indices: number[] = [];
  private readonly joints: number[] = [];
  private readonly weights: number[] = [];
  private readonly uv: number[] = [];
  private readonly sweep: number[] = [];
  private readonly turn: number[] = [];

  get vertexCount(): number {
    return this.positions.length / 3;
  }

  panel(across: number, down: number, point: Panel): void {
    const start: number = this.vertexCount;
    const stride: number = across + 1;
    for (let row: number = 0; row <= down; row += 1) {
      for (let col: number = 0; col <= across; col += 1) {
        const { x, y, z, joint, tone, free = 0 } = point(col / across, row / down);
        const [a, b, weight] = joint;
        this.positions.push(x, y, z);
        this.colors.push(tone.r, tone.g, tone.b);
        this.uv.push(x + z * 0.43, y - z * 0.62);
        this.joints.push(a, b, 0, 0);
        this.weights.push(1 - weight, weight, 0, 0);
        const trail: number = free * free;
        this.sweep.push(x * trail * DRAPE.spread, trail * (DRAPE.lift + DRAPE.ripple * Math.sin(DRAPE.folds * x)), -free * DRAPE.trail);
        this.turn.push(trail * DRAPE.twist, free * x * DRAPE.lift, free * x * DRAPE.twist + trail * DRAPE.rise * Math.sin(DRAPE.folds * x));
        if (row === 0 || col === 0) continue;
        const i: number = start + row * stride + col;
        this.indices.push(i - stride - 1, i - stride, i, i - stride - 1, i, i - 1);
      }
    }
  }

  finish(moving: boolean): BufferGeometry {
    const geometry: BufferGeometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    geometry.setAttribute('skinIndex', new Uint16BufferAttribute(this.joints, 4));
    geometry.setAttribute('skinWeight', new Float32BufferAttribute(this.weights, 4));
    geometry.setIndex(this.indices);
    if (moving) {
      geometry.morphTargetsRelative = true;
      geometry.morphAttributes.position = [new Float32BufferAttribute(this.sweep, 3), new Float32BufferAttribute(this.turn, 3)];
    }
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  }
}
