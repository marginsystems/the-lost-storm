import type { IUniform } from 'three';
import { Color } from 'three';
import type { ZoneAmbience } from '../../sim/content/types.ts';
import { glsl } from './glsl.ts';

interface MoonEdgeTuning {
  readonly strength: number;
  readonly keyFull: number;
  readonly falloff: number;
  readonly from: readonly [number, number, number];
  readonly faceFrom: number;
  readonly faceFull: number;
  readonly power: number;
}

export const MOON_EDGE_LOOK: MoonEdgeTuning = {
  strength: 0.66,
  keyFull: 2,
  falloff: 5,
  from: [-0.67, 0.73, 0.13],
  faceFrom: 0.1,
  faceFull: 0.85,
  power: 1.9,
};

const LUMA: readonly [number, number, number] = [0.2126, 0.7152, 0.0722];

export const MOON_EDGE: IUniform<Color> = { value: new Color(0x000000) };

export const MOON_EDGE_HEAD: string = 'uniform vec3 uMoonEdge;';

export function moonEdgeFor(ambience: ZoneAmbience): Color {
  const background: Color = new Color(ambience.background);
  const darkness: number = 1 - Math.min(1, background.r * LUMA[0] + background.g * LUMA[1] + background.b * LUMA[2]);
  const key: number = Math.min(1, ambience.keyIntensity / MOON_EDGE_LOOK.keyFull);
  return new Color(ambience.keyColor).multiplyScalar(MOON_EDGE_LOOK.strength * key * Math.pow(darkness, MOON_EDGE_LOOK.falloff));
}

export function moonEdge(normal: string, facing: string): string {
  const look: MoonEdgeTuning = MOON_EDGE_LOOK;
  const from: string = look.from.map(glsl).join(', ');
  return `uMoonEdge * smoothstep( ${glsl(look.faceFrom)}, ${glsl(look.faceFull)}, dot( ${normal}, vec3( ${from} ) ) ) * pow( ${facing}, ${glsl(look.power)} )`;
}

export function withoutMoonEdge<T>(work: () => T): T {
  const { r, g, b }: Color = MOON_EDGE.value;
  MOON_EDGE.value.setRGB(0, 0, 0);
  try {
    return work();
  } finally {
    MOON_EDGE.value.setRGB(r, g, b);
  }
}
