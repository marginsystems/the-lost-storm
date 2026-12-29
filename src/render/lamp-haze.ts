import type { IUniform, PointLight, Scene } from 'three';
import { Color, Vector3, Vector4 } from 'three';
import { glsl } from './glsl.ts';
import { ZONE_LAMPS } from './zone-light-slots.ts';

const AIR = {
  power: 0.007,
  peak: 0.32,
  minHeight: 0.86,
  spread: 2.45,
  reach: 0.29,
  near: 0.28,
  far: 1.36,
  core: 4.8,
  coreScale: 16,
  zeroExponent: 160,
  falloff: 0.69,
  smoke: 0.34,
} as const;

export interface LampAir {
  readonly mistPoints: IUniform<readonly Vector4[]>;
  readonly mistTints: IUniform<readonly Color[]>;
  readonly mistCount: IUniform<number>;
}

const lampPosition: Vector3 = new Vector3();
const mounted: WeakMap<Scene, readonly PointLight[]> = new WeakMap();

export function mountLamps(scene: Scene, lamps: readonly PointLight[]): () => void {
  mounted.set(scene, lamps);
  return (): void => {
    if (mounted.get(scene) === lamps) mounted.delete(scene);
  };
}

export function lampAir(): LampAir {
  return {
    mistPoints: { value: Array.from({ length: ZONE_LAMPS.most }, (): Vector4 => new Vector4()) },
    mistTints: { value: Array.from({ length: ZONE_LAMPS.most }, (): Color => new Color()) },
    mistCount: { value: 0 },
  };
}

export function lightTheAir(air: LampAir, floor: number, scene?: Scene): void {
  air.mistCount.value = 0;
  const lamps: readonly PointLight[] | undefined = scene === undefined ? undefined : mounted.get(scene);
  if (lamps === undefined) return;
  for (const lamp of lamps) {
    if (!lamp.visible || lamp.intensity <= 0 || lamp.distance <= 0) continue;
    const point: Vector4 | undefined = air.mistPoints.value[air.mistCount.value];
    const tint: Color | undefined = air.mistTints.value[air.mistCount.value];
    if (point === undefined || tint === undefined) break;
    lamp.getWorldPosition(lampPosition);
    if (lampPosition.y < floor + AIR.minHeight) continue;
    point.set(lampPosition.x, lampPosition.y, lampPosition.z, Math.min(lamp.distance * AIR.reach, AIR.spread));
    tint.copy(lamp.color).multiplyScalar(Math.min(AIR.peak, lamp.intensity * AIR.power));
    air.mistCount.value += 1;
  }
}

export const LAMP_SCATTER: string = `
uniform vec4 mistPoints[${ZONE_LAMPS.most}];
uniform vec3 mistTints[${ZONE_LAMPS.most}];
uniform int mistCount;
vec3 lampEnergy(vec3 eye, vec3 surface) {
  if (mistCount == 0) return vec3(0.0);
  vec3 path = surface - eye;
  float depth = max(length(path), 0.001);
  vec3 ray = path / depth;
  vec3 energy = vec3(0.0);
  for (int i = 0; i < ${ZONE_LAMPS.most}; ++i) {
    if (i >= mistCount) break;
    vec3 delta = mistPoints[i].xyz - eye;
    float along = dot(delta, ray);
    if (depth - along <= -${glsl(AIR.near)}) continue;
    float radius = mistPoints[i].w;
    vec3 offset = delta - along * ray;
    float d2 = dot(offset, offset) / (radius * radius);
    if (d2 > ${glsl(Math.max(1, AIR.zeroExponent / (AIR.core * AIR.coreScale)))}) continue;
    float through = smoothstep(-${glsl(AIR.near)}, ${glsl(AIR.far)}, depth - along);
    float haze = (1.0 - smoothstep(0.0, 1.0, d2)) / (1.0 + d2 * 12.0);
    float glow = exp2(-${glsl(AIR.core)} * d2 * ${glsl(AIR.coreScale)});
    energy += mistTints[i] * through * mix(haze, glow, ${glsl(AIR.falloff)});
  }
  return energy;
}
vec3 lampScatter(vec3 energy, float mist) {
  return energy * mix(1.0, mist, ${glsl(AIR.smoke)});
}
`;
