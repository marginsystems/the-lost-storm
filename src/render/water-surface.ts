import { glsl } from './glsl.ts';

export const STILL_LAID: string = 'outgoingLight += stillMirror * stillCover;';

export interface WaterMotion {
  readonly least: number;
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

export interface WaterMirror {
  readonly least: number;
  readonly mirrorDepth: number;
  readonly mirrorLeast: number;
  readonly mirror: number;
  readonly mirrorMost: number;
  readonly mirrorCool: number;
  readonly coolFrom: number;
  readonly warmTo: number;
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
}

export interface SlopeNames {
  readonly slope: string;
  readonly noise: string;
  readonly hash: string;
  readonly clock: string;
}

export interface MirrorNames {
  readonly water: string;
  readonly noise: string;
  readonly place: string;
  readonly slope: string;
  readonly inside: string;
}

export function waterSlope(names: SlopeNames, motion: WaterMotion): readonly string[] {
  const { slope, noise, hash, clock } = names;
  const m: WaterMotion = motion;
  return [
    `vec2 ${slope}( vec2 p ) {`,
    `  vec2 swell = p * ${glsl(m.swellScale)};`,
    `  float pace = ${clock} * ${glsl(m.swellPace)};`,
    `  vec2 slope = ( vec2( ${noise}( swell + pace ), ${noise}( swell - pace + ${glsl(m.swellTurn)} ) ) - 0.5 ) * ${glsl(m.swellTilt)};`,
    `  vec2 cell = floor( p / ${glsl(m.dripCell)} );`,
    `  float beat = ${clock} / ${glsl(m.dripTime)} + ${hash}( cell );`,
    `  vec2 fall = vec2( ${hash}( cell + floor( beat ) ), ${hash}( cell - floor( beat ) + 0.5 ) );`,
    `  vec2 away = p - ( cell + mix( vec2( ${glsl(m.dripInset)} ), vec2( 1.0 - ${glsl(m.dripInset)} ), fall ) ) * ${glsl(m.dripCell)};`,
    `  vec2 inside = min( p / ${glsl(m.dripCell)} - cell, cell + 1.0 - p / ${glsl(m.dripCell)} );`,
    '  float far = length( away );',
    '  float age = fract( beat );',
    `  float front = far - age * ${glsl(m.dripReach)};`,
    `  float ring = cos( front * ${glsl(m.dripWave)} ) * exp( -abs( front ) * ${glsl(m.dripTight)} ) * ( 1.0 - age ) * ( 1.0 - age ) * smoothstep( 0.0, ${glsl(m.dripStart)}, age ) * smoothstep( 0.0, ${glsl(m.dripFade)}, min( inside.x, inside.y ) );`,
    `  return slope + away / max( far, ${glsl(m.least)} ) * ring * ${glsl(m.dripTilt)};`,
    '}',
  ];
}

export function waterMirror(names: MirrorNames, mirror: WaterMirror): readonly string[] {
  const { water, noise, place, slope, inside } = names;
  const m: WaterMirror = mirror;
  return [
    `vec3 ${water}Light = totalDiffuse / max( material.diffuseContribution, vec3( ${glsl(m.least)} ) );`,
    `float ${water}Lit = smoothstep( ${glsl(m.litFrom)}, ${glsl(m.litTo)}, dot( ${water}Light, vec3( 0.333 ) ) );`,
    `vec2 ${water}Lie = ${place} + ${slope} * ${glsl(m.mirrorBend)};`,
    `float ${water}Sheen = smoothstep( ${glsl(m.mirrorFrom)}, ${glsl(m.mirrorTo)}, ${noise}( vec2( ( ${water}Lie.x - ${water}Lie.y ) * ${glsl(m.mirrorAcross)}, ( ${water}Lie.x + ${water}Lie.y ) * ${glsl(m.mirrorAlong)} ) ) );`,
    `vec3 ${water}Mirror = ${water}Light * ( ${glsl(m.mirrorLeast)} + ${glsl(m.mirror)} * ${water}Sheen ) * smoothstep( 0.0, ${glsl(m.mirrorDepth)}, ${inside} );`,
    `${water}Mirror *= min( 1.0, mix( ${glsl(m.mirrorMost)}, ${glsl(m.litMost)}, ${water}Lit * ${water}Sheen ) / max( max( ${water}Mirror.r, max( ${water}Mirror.g, ${water}Mirror.b ) ), ${glsl(m.least)} ) );`,
    `${water}Mirror *= mix( ${glsl(m.mirrorCool)}, 1.0, smoothstep( ${glsl(m.coolFrom)}, ${glsl(m.warmTo)}, ${water}Light.r / max( ${water}Light.b, ${glsl(m.least)} ) ) );`,
    '#if NUM_HEMI_LIGHTS > 0',
    `vec3 ${water}Sky = hemisphereLights[ 0 ].skyColor;`,
    `${water}Sky = mix( ${water}Sky, vec3( dot( ${water}Sky, vec3( 0.333 ) ) ), ${glsl(m.skyGrey)} ) * ( ${glsl(m.skyLeast)} + ${glsl(m.sky)} * ${water}Sheen ) * smoothstep( 0.0, ${glsl(m.mirrorDepth)}, ${inside} ) * mix( 1.0, ${glsl(m.litSky)}, ${water}Lit );`,
    `${water}Mirror = max( ${water}Mirror, ${water}Sky * min( 1.0, ${glsl(m.skyMost)} / max( max( ${water}Sky.r, max( ${water}Sky.g, ${water}Sky.b ) ), ${glsl(m.least)} ) ) );`,
    '#endif',
  ];
}
