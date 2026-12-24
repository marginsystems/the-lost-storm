import { Color, Vector3, type IUniform } from 'three';
import type { SurfaceGem } from '../../sim/content/prop-types.ts';
import { glsl } from './glsl.ts';

export const PROP_GEM = {
  bend: 0.64,
  near: 0.1,
  far: 0.42,
  nearScale: 6.5,
  farScale: 3.1,
  cloudFrom: 0.28,
  cloudTo: 0.72,
  shardScale: 2.7,
  shardLow: 0.6,
  shardHigh: 1.4,
  flashFrom: 0.87,
  flashGain: 0.3,
  shardAcross: [0.86, 0.31, -0.41],
  shardAlong: [-0.24, 0.62, 0.35],
  shardThrough: [0.38, -0.2, 0.9],
  facetLow: 0.5,
  facetHigh: 1.3,
  facetX: 7.3,
  facetY: 3.7,
  facetZ: 9.1,
  footLow: 0.07,
  footFrom: 0.02,
  footTo: 0.95,
  deepGain: 0.22,
  clearGain: 1.25,
  faceGain: 0.6,
  paleShare: 0.55,
  rimPower: 3,
  rimGain: 0.38,
  skin: 0.6,
  growthTall: 31,
  growthWide: 2.6,
  growthLow: 0.62,
  growthHigh: 1.22,
  growthRoughness: 0.35,
} as const;

export interface GemUniforms {
  readonly uGemColor: IUniform<Vector3>;
  readonly uGemPale: IUniform<Vector3>;
  readonly uGemRoughness: IUniform<number>;
}

interface GemShader {
  fragmentShader: string;
  readonly uniforms: Record<string, IUniform>;
}

export function gemUniforms(gem: SurfaceGem): GemUniforms {
  const body: Color = new Color(gem.color);
  const pale: Color = body.clone().lerp(new Color(1, 1, 1), PROP_GEM.paleShare);
  return {
    uGemColor: { value: new Vector3(body.r, body.g, body.b).multiplyScalar(gem.strength) },
    uGemPale: { value: new Vector3(pale.r, pale.g, pale.b).multiplyScalar(gem.strength) },
    uGemRoughness: { value: gem.roughness },
  };
}

function axis(values: readonly number[]): string {
  return `vec3( ${values.map(glsl).join(', ')} )`;
}

export const GEM_HEAD: string = [
  'uniform vec3 uGemColor;',
  'uniform vec3 uGemPale;',
  'uniform float uGemRoughness;',
  'float gemHash( vec3 p ) { return fract( sin( dot( p, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 ); }',
  'float gemNoise( vec3 p ) {',
  '  vec3 i = floor( p ); vec3 f = fract( p ); vec3 u = f * f * ( 3.0 - 2.0 * f );',
  '  vec4 low = vec4( gemHash( i ), gemHash( i + vec3( 1.0, 0.0, 0.0 ) ), gemHash( i + vec3( 0.0, 1.0, 0.0 ) ), gemHash( i + vec3( 1.0, 1.0, 0.0 ) ) );',
  '  vec4 high = vec4( gemHash( i + vec3( 0.0, 0.0, 1.0 ) ), gemHash( i + vec3( 1.0, 0.0, 1.0 ) ), gemHash( i + vec3( 0.0, 1.0, 1.0 ) ), gemHash( i + vec3( 1.0, 1.0, 1.0 ) ) );',
  '  vec4 deep = mix( low, high, u.z );',
  '  return mix( mix( deep.x, deep.y, u.x ), mix( deep.z, deep.w, u.x ), u.y );',
  '}',
].join('\n');

export const GEM_SHADE: string = [
  'vec3 gemOut = normalize( vPropNormal );',
  'vec3 gemSight = normalize( cameraPosition - vPropWorld );',
  'float gemFacing = clamp( dot( gemOut, gemSight ), 0.0, 1.0 );',
  'float gemTurned = clamp( 1.0 - gemFacing, 0.0, 1.0 );',
  `vec3 gemRay = refract( - gemSight, gemOut, ${glsl(PROP_GEM.bend)} );`,
  `float gemCloud = 0.5 * ( gemNoise( ( vPropWorld + gemRay * ${glsl(PROP_GEM.near)} ) * ${glsl(PROP_GEM.nearScale)} ) + gemNoise( ( vPropWorld + gemRay * ${glsl(PROP_GEM.far)} ) * ${glsl(PROP_GEM.farScale)} ) );`,
  `float gemClear = smoothstep( ${glsl(PROP_GEM.cloudFrom)}, ${glsl(PROP_GEM.cloudTo)}, gemCloud );`,
  `vec3 gemInside = ( vPropWorld + gemRay * ${glsl(PROP_GEM.far)} ) * ${glsl(PROP_GEM.shardScale)};`,
  `float gemShard = gemHash( floor( vec3( dot( gemInside, ${axis(PROP_GEM.shardAcross)} ), dot( gemInside, ${axis(PROP_GEM.shardAlong)} ), dot( gemInside, ${axis(PROP_GEM.shardThrough)} ) ) ) );`,
  `float gemFlash = smoothstep( ${glsl(PROP_GEM.flashFrom)}, 1.0, gemShard ) * gemFacing;`,
  `float gemFacet = mix( ${glsl(PROP_GEM.facetLow)}, ${glsl(PROP_GEM.facetHigh)}, 0.5 + 0.5 * sin( dot( gemOut, vec3( ${glsl(PROP_GEM.facetX)}, ${glsl(PROP_GEM.facetY)}, ${glsl(PROP_GEM.facetZ)} ) ) ) );`,
  `float gemGrown = gemNoise( vPropWorld * vec3( ${glsl(PROP_GEM.growthWide)}, ${glsl(PROP_GEM.growthTall)}, ${glsl(PROP_GEM.growthWide)} ) );`,
  `float gemGrowth = mix( ${glsl(PROP_GEM.growthLow)}, ${glsl(PROP_GEM.growthHigh)}, gemGrown );`,
  `float gemRise = mix( ${glsl(PROP_GEM.footLow)}, 1.0, smoothstep( ${glsl(PROP_GEM.footFrom)}, ${glsl(PROP_GEM.footTo)}, propAbove ) );`,
  `float gemRim = pow( gemTurned, ${glsl(PROP_GEM.rimPower)} ) * ${glsl(PROP_GEM.rimGain)};`,
  `vec3 gemBody = uGemColor * mix( ${glsl(PROP_GEM.deepGain)}, ${glsl(PROP_GEM.clearGain)}, gemClear ) * mix( ${glsl(PROP_GEM.faceGain)}, 1.0, gemFacing ) * gemFacet * gemGrowth * mix( ${glsl(PROP_GEM.shardLow)}, ${glsl(PROP_GEM.shardHigh)}, gemShard );`,
  `totalEmissiveRadiance += ( gemBody + uGemPale * ( gemFlash * ${glsl(PROP_GEM.flashGain)} + gemRim ) ) * gemRise;`,
  `diffuseColor.rgb *= ${glsl(PROP_GEM.skin)};`,
  `roughnessFactor = clamp( uGemRoughness + ( 1.0 - gemGrown ) * ${glsl(PROP_GEM.growthRoughness)}, 0.0, 1.0 );`,
].join('\n');

export function patchGem(shader: GemShader, gem: SurfaceGem): void {
  Object.assign(shader.uniforms, gemUniforms(gem));
  shader.fragmentShader = shader.fragmentShader.replace('void main() {', `${GEM_HEAD}\nvoid main() {`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${GEM_SHADE}`);
}
