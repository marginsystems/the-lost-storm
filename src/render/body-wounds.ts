import type { IUniform } from 'three';
import { Vector4 } from 'three';
import type { BodyMaterial } from '../../sim/content/types.ts';
import type { MonsterState } from '../../sim/world/types.ts';
import type { BodyLook } from './body-build.ts';

export const BODY_WOUNDS = {
  settle: 0.09,
  close: 1 / 512,
  curve: 0.8,
  cluster: 3.1,
  trunk: 0.3,
  reach: 0.78,
  limb: 0.24,
  rag: 42,
  ragged: 0.16,
  gash: { across: 4.2, along: 21, tilt: 0.75, deep: 6, near: 0.35, least: 1.02, most: 0.8, soft: 0.035 },
  spill: { across: 17, along: 2.9, run: 0.42, sink: 0.16, even: 0.3, ragged: 1.5, least: 0.96, most: 0.63, soft: 0.085 },
  soak: 0.14,
  grain: 37,
  vein: 11,
} as const;

interface WoundLook {
  readonly film: readonly [number, number, number];
  readonly core: readonly [number, number, number];
  readonly rough: number;
}

export const WOUND_LOOKS: Readonly<Record<BodyMaterial, WoundLook>> = {
  flesh: { film: [0.46, 0.045, 0.04], core: [0.05, 0.003, 0.003], rough: 0.54 },
  hide: { film: [0.42, 0.06, 0.05], core: [0.045, 0.004, 0.003], rough: 0.58 },
  chitin: { film: [0.5, 0.56, 0.2], core: [0.02, 0.022, 0.006], rough: 0.56 },
  armour: { film: [0.42, 0.42, 0.45], core: [0.02, 0.02, 0.023], rough: 0.88 },
  bone: { film: [0.55, 0.49, 0.41], core: [0.035, 0.028, 0.022], rough: 0.95 },
};

export type Woundable = Pick<MonsterState, 'alive' | 'life' | 'maxLife'>;

export function woundsOf({ alive, life, maxLife }: Woundable): number {
  if (!alive) return 1;
  if (maxLife <= 0) return 0;
  return Math.min(1, Math.max(0, 1 - life / maxLife)) ** BODY_WOUNDS.curve;
}

export interface Wounds {
  of(monster: Woundable, dt: number): number;
}

export function createWounds(): Wounds {
  const known: WeakMap<Woundable, number> = new WeakMap<Woundable, number>();
  return {
    of(monster: Woundable, dt: number): number {
      const target: number = woundsOf(monster);
      const from: number = known.get(monster) ?? target;
      const next: number = from + (target - from) * -Math.expm1(-dt / BODY_WOUNDS.settle);
      const shown: number = Math.abs(target - next) < BODY_WOUNDS.close ? target : next;
      known.set(monster, shown);
      return shown;
    },
  };
}

export interface WoundUniforms {
  readonly uWoundFilm: IUniform<Vector4>;
  readonly uWoundCore: IUniform<Vector4>;
}

export function woundUniforms(material: BodyMaterial, look: Pick<BodyLook, 'grain' | 'vein'>): WoundUniforms {
  const { film, core, rough }: WoundLook = WOUND_LOOKS[material];
  return {
    uWoundFilm: { value: new Vector4(...film, rough) },
    uWoundCore: { value: new Vector4(...core, look.grain * BODY_WOUNDS.grain + look.vein * BODY_WOUNDS.vein) },
  };
}

function glsl(value: number): string {
  return value.toFixed(3);
}

const { gash, spill } = BODY_WOUNDS;

export const WOUND_DECLARE: string = [
  'uniform vec4 uWoundFilm;',
  'uniform vec4 uWoundCore;',
  'uniform float uWounds;',
  'float woundHash(vec3 p) { p = fract(p * 0.3183099 + 0.1) * 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }',
  'float woundNoise(vec3 p) {',
  '  vec3 i = floor(p);',
  '  vec3 f = fract(p);',
  '  f = f * f * (3.0 - 2.0 * f);',
  '  vec4 low = vec4(woundHash(i), woundHash(i + vec3(1.0, 0.0, 0.0)), woundHash(i + vec3(0.0, 1.0, 0.0)), woundHash(i + vec3(1.0, 1.0, 0.0)));',
  '  vec4 high = vec4(woundHash(i + vec3(0.0, 0.0, 1.0)), woundHash(i + vec3(1.0, 0.0, 1.0)), woundHash(i + vec3(0.0, 1.0, 1.0)), woundHash(i + vec3(1.0, 1.0, 1.0)));',
  '  vec4 near = mix(low, high, f.z);',
  '  return mix(mix(near.x, near.y, f.x), mix(near.z, near.w, f.x), f.y);',
  '}',
].join('\n');

export const WOUND_SHADE: string = [
  '  if (uWounds > 0.0) {',
  `    float woundNear = woundNoise(vDread * ${glsl(BODY_WOUNDS.cluster)} + uWoundCore.w) - ${glsl(BODY_WOUNDS.limb)} * smoothstep(${glsl(BODY_WOUNDS.trunk)}, ${glsl(BODY_WOUNDS.reach)}, abs(vDread.x));`,
  `    float woundRag = (woundNoise(vDread * ${glsl(BODY_WOUNDS.rag)}) - 0.5) * ${glsl(BODY_WOUNDS.ragged)};`,
  `    float woundTorn = woundNoise(vec3((vDread.x + vDread.y * ${glsl(gash.tilt)}) * ${glsl(gash.across)} + uWoundCore.w, (vDread.y - vDread.x * ${glsl(gash.tilt)}) * ${glsl(gash.along)}, vDread.z * ${glsl(gash.deep)}));`,
  `    float woundCut = smoothstep(0.0, ${glsl(gash.soft)}, woundTorn + (woundNear - 0.5) * ${glsl(gash.near)} + woundRag - mix(${glsl(gash.least)}, ${glsl(gash.most)}, uWounds));`,
  `    float woundRun = woundNoise(vDread * vec3(${glsl(spill.across)}, ${glsl(spill.along)}, ${glsl(spill.across)}) + 11.0);`,
  `    float woundSink = (${glsl(spill.even)} - dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))) * ${glsl(spill.sink)};`,
  `    float woundBled = smoothstep(0.0, ${glsl(spill.soft)}, mix(woundNear, woundRun, ${glsl(spill.run)}) + woundRag * ${glsl(spill.ragged)} + woundSink - mix(${glsl(spill.least)}, ${glsl(spill.most)}, uWounds));`,
  `    vec3 woundWet = diffuseColor.rgb * uWoundFilm.rgb + uWoundCore.rgb * ${glsl(BODY_WOUNDS.soak)};`,
  '    diffuseColor.rgb = mix(mix(diffuseColor.rgb, woundWet, woundBled), uWoundCore.rgb, woundCut);',
  '    roughnessFactor = mix(roughnessFactor, uWoundFilm.a, max(woundCut, woundBled));',
  '    metalnessFactor *= 1.0 - max(woundCut, woundBled);',
  '  }',
].join('\n');
