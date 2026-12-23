import type { IUniform } from 'three';
import { glsl } from './glsl.ts';
import { GLOW_CLOCK } from './surface-glow.ts';

interface FilmTuning {
  readonly gloss: number;
  readonly key: string;
  readonly order: number;
  readonly shineAnchor: string;
  readonly least: number;
  readonly slightest: number;
  readonly place: string;
  readonly reach: number;
  readonly guard: number;
  readonly guardSoft: number;
  readonly shoreScale: number;
  readonly shoreShift: number;
  readonly shoreFrom: number;
  readonly shoreTo: number;
  readonly shoreLow: number;
  readonly shoreHigh: number;
  readonly shorePixels: number;
  readonly shoreSoft: number;
  readonly damp: number;
  readonly dampShare: number;
  readonly dampBody: number;
  readonly dampRough: number;
  readonly unseen: number;
  readonly depth: number;
  readonly shallow: number;
  readonly deep: number;
  readonly body: number;
  readonly lip: number;
  readonly lipTilt: number;
  readonly mirrorDepth: number;
  readonly mirrorLeast: number;
  readonly mirror: number;
  readonly mirrorMost: number;
  readonly skyLeast: number;
  readonly sky: number;
  readonly skyMost: number;
  readonly skyGrey: number;
  readonly litFrom: number;
  readonly litTo: number;
  readonly litSky: number;
  readonly litMost: number;
  readonly mirrorFrom: number;
  readonly mirrorTo: number;
  readonly mirrorAcross: number;
  readonly mirrorAlong: number;
  readonly mirrorBend: number;
  readonly swellScale: number;
  readonly swellPace: number;
  readonly swellTurn: number;
  readonly swellTilt: number;
  readonly dripCell: number;
  readonly dripInset: number;
  readonly dripTime: number;
  readonly dripReach: number;
  readonly dripWave: number;
  readonly dripTight: number;
  readonly dripTilt: number;
  readonly dripStart: number;
  readonly dripFade: number;
}

export const GROUND_FILM: FilmTuning = {
  gloss: 0.5,
  key: 'film',
  order: -1,
  shineAnchor: '#include <opaque_fragment>',
  least: 0.001,
  slightest: 0.000001,
  place: 'patchPlace',
  reach: 1.12,
  guard: 1.7,
  guardSoft: 0.22,
  shoreScale: 1.5,
  shoreShift: 3.7,
  shoreFrom: 0.28,
  shoreTo: 0.72,
  shoreLow: 0.2,
  shoreHigh: 0.58,
  shorePixels: 1.5,
  shoreSoft: 0.05,
  damp: 0.19,
  dampShare: 0.42,
  dampBody: 0.5,
  dampRough: 0.55,
  unseen: 0.01,
  depth: 0.3,
  shallow: 0.46,
  deep: 0.84,
  body: 0.3,
  lip: 0.2,
  lipTilt: 0.12,
  mirrorDepth: 0.2,
  mirrorLeast: 0.0015,
  mirror: 0.012,
  mirrorMost: 0.04,
  skyLeast: 0.02,
  sky: 0.045,
  skyMost: 0.05,
  skyGrey: 0.55,
  litFrom: 0.5,
  litTo: 2.6,
  litSky: 0.12,
  litMost: 0.12,
  mirrorFrom: 0.36,
  mirrorTo: 0.78,
  mirrorAcross: 2.3,
  mirrorAlong: 0.55,
  mirrorBend: 5,
  swellScale: 3.2,
  swellPace: 0.16,
  swellTurn: 9.7,
  swellTilt: 0.07,
  dripCell: 1.3,
  dripInset: 0.3,
  dripTime: 2.6,
  dripReach: 0.62,
  dripWave: 46,
  dripTight: 9,
  dripTilt: 0.2,
  dripStart: 0.06,
  dripFade: 0.22,
};

export const FILM_UNIFORMS: Readonly<Record<string, IUniform>> = { uPatchTime: GLOW_CLOCK };

export function liesAsFilm(gloss: number): boolean {
  return gloss >= GROUND_FILM.gloss;
}

export const FILM_HEAD: string = [
  'uniform float uPatchTime;',
  'varying vec2 vPatchPlace;',
  'vec2 filmSlope( vec2 p ) {',
  `  vec2 swell = p * ${glsl(GROUND_FILM.swellScale)};`,
  `  float pace = uPatchTime * ${glsl(GROUND_FILM.swellPace)};`,
  `  vec2 slope = ( vec2( patchNoise( swell + pace ), patchNoise( swell - pace + ${glsl(GROUND_FILM.swellTurn)} ) ) - 0.5 ) * ${glsl(GROUND_FILM.swellTilt)};`,
  `  vec2 cell = floor( p / ${glsl(GROUND_FILM.dripCell)} );`,
  `  float beat = uPatchTime / ${glsl(GROUND_FILM.dripTime)} + propHash( cell );`,
  '  vec2 fall = vec2( propHash( cell + floor( beat ) ), propHash( cell - floor( beat ) + 0.5 ) );',
  `  vec2 away = p - ( cell + mix( vec2( ${glsl(GROUND_FILM.dripInset)} ), vec2( 1.0 - ${glsl(GROUND_FILM.dripInset)} ), fall ) ) * ${glsl(GROUND_FILM.dripCell)};`,
  `  vec2 inside = min( p / ${glsl(GROUND_FILM.dripCell)} - cell, cell + 1.0 - p / ${glsl(GROUND_FILM.dripCell)} );`,
  '  float far = length( away );',
  '  float age = fract( beat );',
  `  float front = far - age * ${glsl(GROUND_FILM.dripReach)};`,
  `  float ring = cos( front * ${glsl(GROUND_FILM.dripWave)} ) * exp( -abs( front ) * ${glsl(GROUND_FILM.dripTight)} ) * ( 1.0 - age ) * ( 1.0 - age ) * smoothstep( 0.0, ${glsl(GROUND_FILM.dripStart)}, age ) * smoothstep( 0.0, ${glsl(GROUND_FILM.dripFade)}, min( inside.x, inside.y ) );`,
  `  return slope + away / max( far, ${glsl(GROUND_FILM.least)} ) * ring * ${glsl(GROUND_FILM.dripTilt)};`,
  '}',
].join('\n');

export const FILM_VERTEX: string = `attribute vec2 ${GROUND_FILM.place};\nvarying vec2 vPatchPlace;`;

export const FILM_PLACE: string = `vPatchPlace = ${GROUND_FILM.place};`;

export const FILM_EDGE: string = [
  `float filmRound = ${glsl(GROUND_FILM.reach)} - length( vPatchPlace );`,
  `float filmGuard = vPatchShare * ${glsl(GROUND_FILM.guard)};`,
  `float filmMeet = clamp( 0.5 + 0.5 * ( filmGuard - filmRound ) / ${glsl(GROUND_FILM.guardSoft)}, 0.0, 1.0 );`,
  `float filmInside = mix( filmGuard, filmRound, filmMeet ) - ${glsl(GROUND_FILM.guardSoft)} * filmMeet * ( 1.0 - filmMeet );`,
  `float filmShape = filmInside - mix( ${glsl(GROUND_FILM.shoreLow)}, ${glsl(GROUND_FILM.shoreHigh)}, smoothstep( ${glsl(GROUND_FILM.shoreFrom)}, ${glsl(GROUND_FILM.shoreTo)}, patchNoise( vPropWorld.xz * ${glsl(GROUND_FILM.shoreScale)} + ${glsl(GROUND_FILM.shoreShift)} ) ) );`,
  `float patchCover = smoothstep( 0.0, fwidth( filmShape ) * ${glsl(GROUND_FILM.shorePixels)} + ${glsl(GROUND_FILM.shoreSoft)}, filmShape );`,
  `float filmDamp = smoothstep( -${glsl(GROUND_FILM.damp)}, 0.0, filmShape );`,
  `if ( filmDamp <= ${glsl(GROUND_FILM.unseen)} ) discard;`,
  `diffuseColor.a = max( filmDamp * filmDamp * ${glsl(GROUND_FILM.dampShare)}, patchCover * mix( ${glsl(GROUND_FILM.shallow)}, ${glsl(GROUND_FILM.deep)}, smoothstep( 0.0, ${glsl(GROUND_FILM.depth)}, filmShape ) ) );`,
  `diffuseColor.rgb *= mix( ${glsl(GROUND_FILM.dampBody)}, ${glsl(GROUND_FILM.body)}, patchCover );`,
].join('\n');

export const FILM_TILT: string = [
  `roughnessFactor = mix( ${glsl(GROUND_FILM.dampRough)}, roughnessFactor, patchCover );`,
  'vec2 patchSlope = filmSlope( vPropWorld.xz ) * patchCover;',
  'vec2 filmRise = vec2( dFdx( filmShape ), dFdy( filmShape ) );',
  `float filmLip = patchCover * ( 1.0 - smoothstep( 0.0, ${glsl(GROUND_FILM.lip)}, filmShape ) ) * ${glsl(GROUND_FILM.lipTilt)};`,
  `normal = normalize( normal + ( viewMatrix * vec4( patchSlope.x, 0.0, patchSlope.y, 0.0 ) ).xyz - vec3( filmRise / max( length( filmRise ), ${glsl(GROUND_FILM.slightest)} ) * filmLip, 0.0 ) );`,
].join('\n');

export const FILM_SHINE: string = [
  `vec3 filmLight = totalDiffuse / max( material.diffuseContribution, vec3( ${glsl(GROUND_FILM.least)} ) );`,
  `float filmLit = smoothstep( ${glsl(GROUND_FILM.litFrom)}, ${glsl(GROUND_FILM.litTo)}, dot( filmLight, vec3( 0.333 ) ) );`,
  `vec2 filmLie = vPropWorld.xz + patchSlope * ${glsl(GROUND_FILM.mirrorBend)};`,
  `float filmSheen = smoothstep( ${glsl(GROUND_FILM.mirrorFrom)}, ${glsl(GROUND_FILM.mirrorTo)}, patchNoise( vec2( ( filmLie.x - filmLie.y ) * ${glsl(GROUND_FILM.mirrorAcross)}, ( filmLie.x + filmLie.y ) * ${glsl(GROUND_FILM.mirrorAlong)} ) ) );`,
  `vec3 filmMirror = filmLight * ( ${glsl(GROUND_FILM.mirrorLeast)} + ${glsl(GROUND_FILM.mirror)} * filmSheen ) * smoothstep( 0.0, ${glsl(GROUND_FILM.mirrorDepth)}, filmShape );`,
  `filmMirror *= min( 1.0, mix( ${glsl(GROUND_FILM.mirrorMost)}, ${glsl(GROUND_FILM.litMost)}, filmLit * filmSheen ) / max( max( filmMirror.r, max( filmMirror.g, filmMirror.b ) ), ${glsl(GROUND_FILM.least)} ) );`,
  '#if NUM_HEMI_LIGHTS > 0',
  'vec3 filmSky = hemisphereLights[ 0 ].skyColor;',
  `filmSky = mix( filmSky, vec3( dot( filmSky, vec3( 0.333 ) ) ), ${glsl(GROUND_FILM.skyGrey)} ) * ( ${glsl(GROUND_FILM.skyLeast)} + ${glsl(GROUND_FILM.sky)} * filmSheen ) * smoothstep( 0.0, ${glsl(GROUND_FILM.mirrorDepth)}, filmShape ) * mix( 1.0, ${glsl(GROUND_FILM.litSky)}, filmLit );`,
  `filmMirror = max( filmMirror, filmSky * min( 1.0, ${glsl(GROUND_FILM.skyMost)} / max( max( filmSky.r, max( filmSky.g, filmSky.b ) ), ${glsl(GROUND_FILM.least)} ) ) );`,
  '#endif',
  'vec3 filmGlint = ( totalSpecular + filmMirror ) * patchCover;',
  'vec3 filmBody = ( outgoingLight - totalSpecular ) * diffuseColor.a;',
  'diffuseColor.a = max( diffuseColor.a, min( 1.0, max( filmGlint.r, max( filmGlint.g, filmGlint.b ) ) ) );',
  `outgoingLight = ( filmBody + filmGlint ) / max( diffuseColor.a, ${glsl(GROUND_FILM.least)} );`,
].join('\n');
