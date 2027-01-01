import type { IUniform, PointLight } from 'three';
import { ShaderChunk, Vector3 } from 'three';
import { markLamp, PACKED_LAMPS } from '../three-kit/packed-lamps.ts';
import { POINT_LIGHT_LOOP } from '../three-kit/point-light-loop.ts';
import { FAR_LIGHT } from './far-light.ts';
import { glsl } from './glsl.ts';

interface HeroGlintTuning {
  readonly share: number;
  readonly near: number;
  readonly most: number;
  readonly rangeMargin: number;
  readonly loop: string;
  readonly read: string;
  readonly lit: string;
  readonly after: string;
  readonly packed: string;
}

export const HERO_GLINT: HeroGlintTuning = {
  share: 0.1,
  near: 0.25,
  most: 1,
  rangeMargin: 1.00001,
  loop: 'PointLight pointLight;',
  read: 'getPointLightInfo( pointLight, geometryPosition, directLight );',
  lit: 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );',
  after: 'SpotLight spotLight;',
  packed: `#if defined( ${PACKED_LAMPS.define} ) && NUM_POINT_LIGHT_SHADOWS == 0`,
};

export const HERO_LIGHT_AT: IUniform<Vector3> = { value: new Vector3() };

export const HERO_GLINT_UNIFORMS: Readonly<Record<string, IUniform>> = { uHeroLightAt: HERO_LIGHT_AT };

export function dullGlintOf(light: PointLight): void {
  HERO_LIGHT_AT.value.copy(light.position);
  markLamp(light);
}

export const HERO_GLINT_HEAD: string = '#ifndef HERO_GLINT\n#define HERO_GLINT\nuniform vec3 uHeroLightAt;\n#endif';

export function calmGlint(glint: number): number {
  return glint / Math.sqrt(Math.sqrt(1 + (glint / HERO_GLINT.most) ** 4));
}

function calm(share: string): string {
  return [
    'glintNow = reflectedLight.directSpecular - glintBefore;',
    `if ( ${FAR_LIGHT.near} ) glintNow /= sqrt( sqrt( 1.0 + pow4( max( max( glintNow.r, glintNow.g ), glintNow.b ) / ${glsl(HERO_GLINT.most)} ) ) );`,
    HERO_GLINT.packed,
    `if ( ${PACKED_LAMPS.marked} ) glintNow *= ${share};`,
    '#else',
    `if ( distance( pointLight.position, heroGlintAt ) < ${glsl(HERO_GLINT.near)} ) glintNow *= ${share};`,
    '#endif',
    'reflectedLight.directSpecular = glintBefore + glintNow;',
  ].join('\n\t\t');
}

function inReach(loop: string): string {
  const start: number = loop.indexOf(POINT_LIGHT_LOOP.mark);
  const end: number = loop.indexOf(POINT_LIGHT_LOOP.start, start);
  if (start < 0 || end < 0) return loop;
  const reject: string = [
    'vec3 toLamp = pointLight.position - geometryPosition;',
    `if ( pointLight.distance > 0.0 && dot( toLamp, toLamp ) > pointLight.distance * pointLight.distance * ${glsl(HERO_GLINT.rangeMargin)} ) continue;`,
    HERO_GLINT.read,
  ].join('\n\t\t');
  return loop.slice(0, start) + loop.slice(start, end).replace(HERO_GLINT.read, reject) + loop.slice(end);
}

export function calmGlints(chunk: string = ShaderChunk.lights_fragment_begin, share: string = glsl(HERO_GLINT.share)): string {
  const start: number = chunk.indexOf(HERO_GLINT.loop);
  const end: number = chunk.indexOf(HERO_GLINT.after, start);
  const loop: string = chunk.slice(start, end);
  if (start < 0 || end < 0 || !loop.includes(HERO_GLINT.read) || !loop.includes(HERO_GLINT.lit)) throw new Error('The lights chunk has no point light loop to calm the glints of');
  return [
    chunk.slice(0, start),
    'vec3 glintBefore = vec3( 0.0 );\n\tvec3 glintNow = vec3( 0.0 );\n\tvec3 heroGlintAt = ( viewMatrix * vec4( uHeroLightAt, 1.0 ) ).xyz;\n\t',
    inReach(loop).replaceAll(HERO_GLINT.read, `glintBefore = reflectedLight.directSpecular;\n\t\t${HERO_GLINT.read}`).replaceAll(HERO_GLINT.lit, `${HERO_GLINT.lit}\n\t\t${calm(share)}`),
    chunk.slice(end),
  ].join('');
}
