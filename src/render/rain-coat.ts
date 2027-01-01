import type { IUniform, Vector4 } from 'three';
import { glsl } from './glsl.ts';
import { RAIN_MIRROR_UNIFORMS } from './rain-mirror.ts';
import { PUDDLES, RAIN_STEPS, rainStepCount, rainWaves, WAKE } from './rain-steps.ts';
import { STILL_LAID, waterSlope, type WaterMotion } from './water-surface.ts';

export const RAIN_COAT = {
  dryTilt: 0.93,
  flatTilt: 0.995,
  bankRough: 0.54,
  poolRough: 0.128,
  bankDarken: 0.74,
  poolDarken: 0.42,
  clearDarken: 0.82,
  poolCool: [0.004, 0.009, 0.012],
  grit: 0.035,
  crack: 0.062,
  grain: 0.066,
  shallows: 0.26,
  worn: 0.18,
  joint: 0.47,
  relief: 0.25,
  textureRough: 0.56,
  edge: 0.04,
  outside: 0.012,
  chop: 0.064,
  glint: 0.48,
  mirror: 0.62,
  grazing: 0.92,
  bend: 1.18,
  least: 0.001,
  most: 3,
  drops: 1.7,
} as const;

const SHOWERS: WaterMotion = {
  least: RAIN_COAT.least,
  swellScale: 2.4,
  swellPace: 0.27,
  swellTurn: 8.7,
  swellTilt: 0.054,
  dripCell: 1.6,
  dripInset: 0.33,
  dripTime: 1.22,
  dripReach: 0.51,
  dripWave: 53,
  dripTight: 10.2,
  dripTilt: 0.17,
  dripStart: 0.04,
  dripFade: 0.17,
};

const BASINS: string = `
const uvec2 rainStride = uvec2( ${PUDDLES.hashX}u, ${PUDDLES.hashZ}u );
float rainHash( uint seed ) {
  uint bits = ( seed ^ ( seed >> 16u ) ) * ${PUDDLES.scramble}u;
  return float( ( bits ^ ( bits >> 13u ) ) & ${PUDDLES.mask}u ) / ${glsl(PUDDLES.mask)};
}
float rainDripHash( vec2 p ) {
  uvec2 cell = uvec2( ivec2( floor( p * 2.0 ) ) ) * rainStride;
  return rainHash( cell.x ^ cell.y );
}
float rainHollow( vec2 p ) {
  uvec2 cell = uvec2( ivec2( floor( p ) ) ) * rainStride;
  uvec2 nextCell = cell + rainStride;
  vec2 f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  float low = mix( rainHash( cell.x ^ cell.y ), rainHash( nextCell.x ^ cell.y ), u.x );
  float high = mix( rainHash( cell.x ^ nextCell.y ), rainHash( nextCell.x ^ nextCell.y ), u.x );
  return mix( low, high, u.y );
}
float rainDepth( vec2 p, float wet ) {
  float level = wet * ${glsl(PUDDLES.fill)} - ${glsl(PUDDLES.threshold)};
  ${PUDDLES.lobes.map((band: (typeof PUDDLES.lobes)[number]): string => `level += ${glsl(band.weight)} * rainHollow( p * ${glsl(band.scale)} + vec2( ${glsl(band.x)}, ${glsl(band.z)} ) );`).join('\n  ')}
  return level;
}
`;

const CONTACTS: string = `
uniform vec4 uRainWaves[ ${RAIN_STEPS.length} ];
uniform int uRainStepCount;
vec2 rainWakes( vec2 p, float span ) {
  if ( uRainStepCount == 0 ) return vec2( 0.0 );
  float resolved = 1.0 - smoothstep( ${glsl(WAKE.fadeFrom)}, ${glsl(WAKE.fadeTo)}, span * ${glsl(WAKE.frequency)} );
  if ( resolved <= 0.0 ) return vec2( 0.0 );
  vec2 slope = vec2( 0.0 );
  for ( int i = 0; i < uRainStepCount; i++ ) {
    vec4 wake = uRainWaves[ i ];
    if ( wake.w <= 0.0 ) break;
    vec2 radial = p - wake.xy;
    float distanceOut = length( radial );
    float front = distanceOut - wake.z;
    float wave = cos( ${glsl(WAKE.frequency)} * front ) * exp( -${glsl(WAKE.envelope)} * abs( front ) );
    slope += radial / max( distanceOut, ${glsl(WAKE.least)} ) * wake.w * wave;
  }
  return slope * ${glsl(WAKE.tilt)} * resolved;
}
vec2 rainWind( vec2 p, float time ) {
  vec2 along = vec2( p.x - p.y, p.x + p.y );
  float gust = rainHollow( along * vec2( 0.73, 1.8 ) - vec2( 0.3, 0.5 ) * time );
  float crest = rainHollow( along * vec2( 1.5, 8.2 ) - vec2( 0.1, 1.85 ) * time + gust );
  float crossWind = rainHollow( along * vec2( 3.6, 5.15 ) - vec2( 0.36, 1.4 ) * time );
  vec2 swell = vec2( crest - 0.5 ) + vec2( 0.4, -0.4 ) * ( crossWind - 0.5 );
  return swell * ( 0.35 + gust ) * ${glsl(RAIN_COAT.chop)};
}
`;

const HEADER: string = [
  'uniform sampler2D uRainMirror;',
  'uniform mat4 uRainLens;',
  'uniform float uRainLevel;',
  'uniform float uRainOn;',
  'uniform float uRainShow;',
  'uniform float uRainFall;',
  'uniform float uRainTime;',
  'uniform float uRainSheet;',
  BASINS,
  CONTACTS,
  ...waterSlope({ slope: 'rainDrips', noise: 'rainHollow', hash: 'rainDripHash', clock: 'uRainTime' }, SHOWERS),
].join('\n');

export type RainBed = 'tile' | 'layers' | 'lake' | 'film';

function rainBed(kind: RainBed, wet: number): string {
  const s = RAIN_COAT;
  const p = PUDDLES;
  if (kind === 'film') return 'float rainPool = patchCover; float rainStone = 0.0;';
  const natural: string = kind === 'lake' ? 'max( stillCover, floorWater.x )' : kind === 'layers' ? 'floorWater.x' : 'uRainSheet';
  const crack: string = kind === 'tile' ? 'groundCrack' : 'floorWater.y';
  const contour: string = kind === 'tile' ? `rainBasin + ${glsl(s.grit)} * ( 1.0 - rainRimRough )` : 'rainBasin';
  return `
float rainWet = ${glsl(wet)};
${kind === 'tile' ? `#if defined( USE_AOMAP ) && ! defined( USE_ROUGHNESSMAP )
float rainTextureRough = mix( 1.0, texture2D( aoMap, vAoMapUv ).g, ${glsl(s.textureRough)} * rainWet );
rainRimRough *= rainTextureRough;
roughnessFactor *= rainTextureRough;
#endif` : ''}
float rainBasin = rainDepth( rainPoint.xz, rainWet );
float rainRim = ${glsl(p.edge)} + fwidth( ${contour} );
float rainDepthHere = rainBasin + ${glsl(s.grit)} * ( 1.0 - roughnessFactor );
rainDepthHere += ${glsl(s.crack)} * ${crack};
float rainDamp = smoothstep( -${glsl(p.bank)}, rainRim, rainDepthHere );
float rainDepthMask = smoothstep( -rainRim, rainRim, rainDepthHere );
float rainFill = smoothstep( ${glsl(p.wetFrom)}, ${glsl(p.wetFull)}, rainWet );
float rainSolid = clamp( ${natural}, 0.0, 1.0 );
float rainShallow = ( 1.0 - rainSolid ) * ( 1.0 - 0.75 * smoothstep( 0.0, ${glsl(s.shallows)}, rainDepthHere ) );
float rainWear = smoothstep( 0.002, 0.08, 1.0 - dot( normal, nonPerturbedNormal ) );
float rainStone = rainShallow * ( ${glsl(s.worn)} + ${glsl(s.joint)} * ${crack} + ${glsl(s.relief)} * rainWear );
float rainPool = max( rainSolid, rainDepthMask * rainFill );
float rainFilm = max( rainPool, rainDamp * rainWet ) * rainLevel;
float rainDeep = rainPool * rainLevel * ( 1.0 - rainSolid );
diffuseColor.rgb *= mix( 1.0, ${glsl(s.bankDarken)}, rainFilm );
float rainShade = mix( ${glsl(s.clearDarken)}, ${glsl(s.poolDarken)}, uRainShow );
diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * mix( rainShade, 1.0, rainStone ) + vec3( ${s.poolCool.map(glsl).join(', ')} ), rainDeep );
roughnessFactor *= mix( 1.0, ${glsl(s.bankRough)}, rainFilm );
roughnessFactor = mix( roughnessFactor, ${glsl(s.poolRough)}, rainPool * rainLevel );
normal = normalize( mix( normal, mat3( viewMatrix )[ 1 ], rainLevel * rainPool * ( 1.0 - ${glsl(s.grain)} ) * ${kind === 'lake' ? '( 1.0 - stillCover )' : '1.0'} ) );
`;
}

function rainNormal(kind: RainBed, wet: number): string {
  const s = RAIN_COAT;
  return [
    'vec3 rainPoint = cameraPosition - vViewPosition * mat3( viewMatrix );',
    'float rainUp = dot( nonPerturbedNormal.zyx, mat3( viewMatrix )[ 1 ].zyx );',
    `float rainLevel = uRainOn * smoothstep( ${glsl(s.dryTilt)}, ${glsl(s.flatTilt)}, rainUp ) * ( 1.0 - smoothstep( ${glsl(PUDDLES.bed)}, ${glsl(PUDDLES.rise)}, abs( rainPoint.y - uRainLevel ) ) );`,
    rainBed(kind, wet),
    'vec2 rainAcross = dFdx( rainPoint.xz );',
    'vec2 rainDown = dFdy( rainPoint.xz );',
    'float rainCover = rainLevel * rainPool;',
    'float rainCrest = 0.0;',
    'if ( rainCover > 0.0 ) {',
    '  float rainSpan = sqrt( max( dot( rainAcross, rainAcross ), dot( rainDown, rainDown ) ) );',
    '  vec2 rainSlope = rainWakes( rainPoint.xz, rainSpan );',
    ...(kind === 'film' ? [] : [
      `  float rainFine = 1.0 - smoothstep( ${glsl(WAKE.fadeFrom)}, ${glsl(WAKE.fadeTo)}, rainSpan * ${glsl(SHOWERS.dripWave)} );`,
      `  if ( rainFine > 0.0 && uRainFall > 0.0 ) rainSlope += ( rainDrips( rainPoint.xz ) + rainWind( rainPoint.xz, uRainTime ) ) * rainFine * min( 1.0, uRainFall * ${glsl(s.drops)} );`,
    ]),
    '  rainCrest = clamp( -dot( rainSlope, vec2( 0.707 ) ) * 9.0, 0.0, 1.0 );',
    '  normal = normalize( normal - mat3( viewMatrix ) * vec3( rainSlope.x, 0.0, rainSlope.y ) * rainCover );',
    '}',
  ].join('\n');
}

const MIRRORED: string = `
  vec3 rainFacing = inverseTransformDirection( normal, viewMatrix );
  vec4 rainAt = uRainLens * vec4( rainPoint, 1.0 );
  vec2 rainUv = rainAt.xy / max( rainAt.w, ${glsl(RAIN_COAT.least)} ) * 0.5 + 0.5;
  vec2 rainBorder = min( rainUv, 1.0 - rainUv );
  float rainFade = smoothstep( 0.0, ${glsl(RAIN_COAT.edge)}, min( rainBorder.x, rainBorder.y ) );
  vec4 rainBend = uRainLens * vec4( rainFacing.x, 0.0, rainFacing.z, 0.0 ) * ${glsl(RAIN_COAT.bend)};
  vec4 rainBent = rainAt + rainBend * rainFade * rainCover;
  vec2 rainTap = rainBent.xy / max( rainBent.w, ${glsl(RAIN_COAT.least)} ) * 0.5 + 0.5;
  vec2 rainTapBorder = min( rainTap, 1.0 - rainTap );
  vec4 rainImage = textureLod( uRainMirror, clamp( rainTap, 0.0, 1.0 ), 0.0 );
  float rainAngle = 1.0 - clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 );
  float rainFresnel = mix( ${glsl(RAIN_COAT.mirror)}, ${glsl(RAIN_COAT.grazing)}, rainAngle * rainAngle * rainAngle );
  float rainValid = smoothstep( -${glsl(RAIN_COAT.outside)}, 0.0, min( rainTapBorder.x, rainTapBorder.y ) );
  float rainShare = rainFresnel * rainCover * rainValid;
  float rainBright = max( 0.0, max( rainImage.r, max( rainImage.g, rainImage.b ) ) );
  rainShare *= 1.0 - rainStone * ( 1.0 - rainAngle * rainAngle ) * ( 1.0 - smoothstep( 0.3, 1.2, rainBright ) );
  vec3 rainLight = max( rainImage.rgb, vec3( 0.0 ) ) / ( 1.0 + rainBright / ${glsl(RAIN_COAT.most)} );
  rainLight *= 1.0 + ${glsl(RAIN_COAT.glint)} * rainCrest;
  rainShare *= uRainShow;
  float rainHide = clamp( rainImage.a, 0.0, 1.0 ) * rainShare;
`;

const LAID_BEFORE_LAMPS: string = `
float rainClear = 1.0;
if ( rainCover * uRainShow > 0.0 ) {
${MIRRORED}
  rainClear -= rainHide;
  material.diffuseColor *= rainClear;
  material.diffuseContribution *= rainClear;
  reflectedLight.directDiffuse *= rainClear;
  reflectedLight.directSpecular += rainLight * rainShare;
}
`;

const LAID_OVER_FILM: string = `
if ( rainCover * uRainShow > 0.0 ) {
${MIRRORED}
  vec3 rainBase = max( vec3( 0.0 ), outgoingLight - totalSpecular - totalEmissiveRadiance );
  outgoingLight += rainLight * rainShare - rainBase * rainHide;
}
`;

const LAMPS: readonly string[] = ['#include <lights_fragment_begin>', 'vec3 geometryPosition = - vViewPosition;'];

function layBeforeLamps(source: string): string {
  const lamps: string | undefined = LAMPS.find((start: string): boolean => source.includes(start));
  if (lamps === undefined) throw new Error('The floor has no lamps to lay its reflection before');
  return source.replace(lamps, `${LAID_BEFORE_LAMPS}\n${lamps}`).replace(STILL_LAID, STILL_LAID.replace(';', ' * rainClear;'));
}

interface RainShader {
  fragmentShader: string;
  readonly uniforms: Record<string, IUniform>;
}

export function patchRainShader(shader: RainShader, kind: RainBed, wet: number, clock: IUniform<number>, sheet: boolean = false): void {
  if (wet <= PUDDLES.wetFrom) return;
  const waves: IUniform<readonly Vector4[]> = { get value(): readonly Vector4[] { return rainWaves(clock.value); } };
  const uRainStepCount: IUniform<number> = { get value(): number { return rainStepCount(clock.value); } };
  Object.assign(shader.uniforms, RAIN_MIRROR_UNIFORMS, { uRainWaves: waves, uRainStepCount, uRainTime: clock, uRainSheet: { value: sheet ? 1 : 0 } });
  const normal: string = '#include <lights_physical_fragment>';
  const film: string = '#include <opaque_fragment>';
  if (kind === 'tile') {
    const surface: string = '#include <normal_fragment_begin>';
    shader.fragmentShader = shader.fragmentShader.replace(surface, `float rainRimRough = roughnessFactor;\n${surface}`);
  }
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', `${HEADER}\nvoid main() {`)
    .replace(normal, `${rainNormal(kind, wet)}\n${normal}`);
  shader.fragmentShader = kind === 'film' ? shader.fragmentShader.replace(film, `${LAID_OVER_FILM}\n${film}`) : layBeforeLamps(shader.fragmentShader);
}
