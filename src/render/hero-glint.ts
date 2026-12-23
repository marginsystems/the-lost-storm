import type { IUniform } from 'three';
import { ShaderChunk, Vector3 } from 'three';
import { glsl } from './glsl.ts';

interface HeroGlintTuning {
  readonly share: number;
  readonly near: number;
  readonly loop: string;
  readonly read: string;
  readonly lit: string;
}

export const HERO_GLINT: HeroGlintTuning = {
  share: 0.1,
  near: 0.25,
  loop: 'PointLight pointLight;',
  read: 'getPointLightInfo( pointLight, geometryPosition, directLight );',
  lit: 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );',
};

export const HERO_LIGHT_AT: IUniform<Vector3> = { value: new Vector3() };

export const HERO_GLINT_UNIFORMS: Readonly<Record<string, IUniform>> = { uHeroLightAt: HERO_LIGHT_AT };

export const HERO_GLINT_HEAD: string = 'uniform vec3 uHeroLightAt;';

export function dimHeroGlint(chunk: string = ShaderChunk.lights_fragment_begin): string {
  const start: number = chunk.indexOf(HERO_GLINT.loop);
  const read: number = chunk.indexOf(HERO_GLINT.read, start);
  const lit: number = chunk.indexOf(HERO_GLINT.lit, read);
  if (start < 0 || read < 0 || lit < 0) throw new Error('The lights chunk has no point light loop to take the glint of the hero light from');
  return [
    chunk.slice(0, start),
    'vec3 heroGlintBefore = vec3( 0.0 );\n\tvec3 heroGlintAt = ( viewMatrix * vec4( uHeroLightAt, 1.0 ) ).xyz;\n\t',
    chunk.slice(start, read),
    'heroGlintBefore = reflectedLight.directSpecular;\n\t\t',
    chunk.slice(read, lit + HERO_GLINT.lit.length),
    `\n\t\tif ( distance( pointLight.position, heroGlintAt ) < ${glsl(HERO_GLINT.near)} ) reflectedLight.directSpecular = mix( heroGlintBefore, reflectedLight.directSpecular, ${glsl(HERO_GLINT.share)} );`,
    chunk.slice(lit + HERO_GLINT.lit.length),
  ].join('');
}
