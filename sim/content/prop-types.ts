import type { ReadonlyVec2 } from '../math.ts';
import type { ServiceKind } from './trade-types.ts';

export const PROP_LIGHT_FORMS = ['flame', 'glow', 'beam'] as const;

interface PropLightBase {
  readonly color: string;
  readonly intensity: number;
  readonly distance: number;
  readonly height: number;
  readonly decay: number;
}

export interface FlameLight extends PropLightBase {
  readonly form: 'flame';
  readonly reach: number;
  readonly lift: number;
}

export interface GlowLight extends PropLightBase {
  readonly form: 'glow';
}

export interface BeamLight extends PropLightBase {
  readonly form: 'beam';
  readonly radius: number;
}

export type PropLight = FlameLight | GlowLight | BeamLight;

export type GlowLit = 'tint' | 'vein' | 'pool';

export interface SurfaceGlow {
  readonly color: string;
  readonly strength: number;
  readonly cover: number;
  readonly cracks: number;
  readonly scale: number;
  readonly flow: number;
  readonly pulse: number;
  readonly lit: GlowLit;
}

export interface SurfaceGem {
  readonly color: string;
  readonly strength: number;
  readonly roughness: number;
}

export interface SurfaceHeat {
  readonly skill: string;
  readonly lifeShare: number;
  readonly hurtsMonsters: boolean;
}

export interface SurfaceDef {
  readonly id: string;
  readonly color: string;
  readonly normal: string | null;
  readonly orm: string | null;
  readonly metres: number;
  readonly tint: string;
  readonly roughness: number;
  readonly metalness: number;
  readonly normalScale: number;
  readonly spill: number;
  readonly pace: number;
  readonly glow: SurfaceGlow | null;
  readonly heat: SurfaceHeat | null;
  readonly gem?: SurfaceGem;
  readonly weathered?: boolean;
  readonly still?: boolean;
  readonly blocks: boolean;
}

export interface PropCache {
  readonly goldMin: number;
  readonly goldMax: number;
  readonly itemChance: number;
  readonly opened: string | null;
}

export interface PropLid {
  readonly seam: number;
  readonly hinge: number;
  readonly degrees: number;
}

export interface PropSeat {
  readonly x: number;
  readonly z: number;
  readonly facingDegrees: number;
}

export const RISE_SIDES = ['+x', '-x', '+z', '-z'] as const;
export type RiseSide = (typeof RISE_SIDES)[number];

export interface PropClimb {
  readonly steps: number;
  readonly rise: number;
  readonly depth: number;
  readonly width: number;
  readonly walls: readonly (readonly ReadonlyVec2[])[];
}

export interface PropDef {
  readonly id: string;
  readonly model: string;
  readonly footprint: string;
  readonly scale: number;
  readonly blockRadius: number;
  readonly blockLength: number;
  readonly solid: boolean | null;
  readonly walkOn: boolean;
  readonly climb: PropClimb | null;
  readonly rises: RiseSide | null;
  readonly shadow: boolean;
  readonly occluder: boolean;
  readonly float?: boolean;
  readonly groundPatch?: boolean;
  readonly sway?: number;
  readonly footprints: readonly (readonly ReadonlyVec2[])[];
  readonly height: number;
  readonly light: PropLight | null;
  readonly surfaces: Readonly<Record<string, string>>;
  readonly tint: string | null;
  readonly gain?: number;
  readonly sink?: number;
  readonly service: ServiceKind | null;
  readonly label: string | null;
  readonly cache: PropCache | null;
  readonly lid: PropLid | null;
  readonly seat: PropSeat | null;
}
