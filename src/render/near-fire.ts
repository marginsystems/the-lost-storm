import { FAR_LIGHT } from './far-light.ts';
import { glsl } from './glsl.ts';

interface NearFireTuning {
  readonly most: number;
  readonly read: string;
}

export const NEAR_FIRE: NearFireTuning = {
  most: 13,
  read: 'getPointLightInfo( pointLight, geometryPosition, directLight );',
};

export function nearFireShare(light: number): number {
  return 1 / Math.sqrt(1 + (light / NEAR_FIRE.most) ** 2);
}

export function softNearFires(chunk: string): string {
  if (!chunk.includes(NEAR_FIRE.read)) throw new Error('The lights chunk has no point light to soften up close');
  return chunk.replaceAll(
    NEAR_FIRE.read,
    `${NEAR_FIRE.read}\n\t\tif ( ${FAR_LIGHT.near} ) directLight.color /= sqrt( 1.0 + pow2( max( max( directLight.color.r, directLight.color.g ), directLight.color.b ) / ${glsl(NEAR_FIRE.most)} ) );`,
  );
}
