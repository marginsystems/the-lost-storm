import type { Color } from 'three';
import { PointLight, ShaderChunk } from 'three';
import { POINT_LIGHT_LOOP } from './point-light-loop.ts';

const FAINTEST: number = 5e-4;

export const LIT_LAMPS = {
  faintest: FAINTEST,
  passOver: 'if ( pointLights[ i ].color == vec3( 0.0 ) ) continue;\n\t\tpointLight = pointLights[ i ];',
  stop: `pointLight = pointLights[ i ];\n\t\tif ( max( max( pointLight.color.r, pointLight.color.g ), pointLight.color.b ) <= ${FAINTEST.toFixed(4)} ) break;`,
} as const;

export function isBright({ r, g, b }: Pick<Color, 'r' | 'g' | 'b'>): boolean {
  return Math.max(r, g, b) > LIT_LAMPS.faintest;
}

export function isLit({ color, intensity }: Pick<PointLight, 'color' | 'intensity'>): boolean {
  return Math.max(color.r, color.g, color.b) * intensity > LIT_LAMPS.faintest;
}

export function stopAtDarkLamp(chunk: string): string {
  if (chunk.includes(LIT_LAMPS.stop)) return chunk;
  if (!chunk.includes(POINT_LIGHT_LOOP.mark) || !chunk.includes(LIT_LAMPS.passOver)) throw new Error('Loop the point lights before the loop is stopped at the first dark one');
  return chunk.replace(LIT_LAMPS.passOver, LIT_LAMPS.stop);
}

export function installLitLampsFirst(): void {
  Object.defineProperty(PointLight.prototype, 'map', {
    configurable: true,
    get(this: PointLight): PointLight | null {
      return isLit(this) ? this : null;
    },
  });
  ShaderChunk.lights_fragment_begin = stopAtDarkLamp(ShaderChunk.lights_fragment_begin);
}
