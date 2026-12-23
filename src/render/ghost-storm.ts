import type { IUniform } from 'three';
import { Vector3, Vector4 } from 'three';

export const GHOST_STORM = {
  floor: 0.1,
  contrast: 0.7,
  sheet: { across: 8, along: 1.7, speed: 2.3, dark: 0.45, bright: 1.35 },
  rim: { least: 0.35, most: 1.5 },
  vein: { size: 3.6, drift: 0.55, thin: 16, bright: 2.6, beat: 7, quiet: 0.42 },
  eye: { bright: 6.5, waver: 0.3, speed: 5.7 },
  heart: { height: 0.66, reach: 0.17, bright: 1.1, pulse: 3.1, swing: 0.22 },
  mist: { height: 0.3, torn: 0.34 },
  burn: { size: 7, fine: 19, lace: 0.32, soft: 0.1, edge: 0.18, lastEdge: 0.05, bright: 3.4, lastBright: 0.3, over: 1.08, closing: 0.62 },
  lifeFade: 0.35,
  apart: 7.31,
  round: 60,
} as const;

export interface GhostStorm {
  readonly state: IUniform<Vector3>;
  readonly stand: IUniform<Vector4>;
}

let made: number = 0;

export function calmStorm(): GhostStorm {
  made = (made + GHOST_STORM.apart) % GHOST_STORM.round;
  return { state: { value: new Vector3(0, made, 1) }, stand: { value: new Vector4(0, 0, 0, 1) } };
}

export interface StormBody {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly height: number;
  readonly alive: boolean;
}

export function stormRise(turning: number): number {
  return 1 - (1 - turning) * (1 - turning);
}

export function stirStorm(storm: GhostStorm, dt: number, amount: number, body: StormBody | null): void {
  const { value } = storm.state;
  value.x = amount;
  value.y += dt;
  if (body === null) return;
  value.z = body.alive ? 1 : Math.max(0, value.z - dt / GHOST_STORM.lifeFade);
  storm.stand.value.set(body.x, body.y, body.z, Math.max(0.1, body.height));
}

const { sheet, rim, vein, eye, heart, mist, burn } = GHOST_STORM;

function glsl(value: number): string {
  return value.toFixed(3);
}

export const STORM_DECLARE: string = [
  'uniform vec3 uGhostStorm;',
  'uniform float uGhostEye;',
  'uniform vec4 uGhostStand;',
  'float stormHash( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ) * 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }',
  'float stormNoise( vec3 p ) {',
  '  vec3 i = floor( p );',
  '  vec3 f = fract( p );',
  '  f = f * f * ( 3.0 - 2.0 * f );',
  '  return mix( mix( mix( stormHash( i ), stormHash( i + vec3( 1.0, 0.0, 0.0 ) ), f.x ), mix( stormHash( i + vec3( 0.0, 1.0, 0.0 ) ), stormHash( i + vec3( 1.0, 1.0, 0.0 ) ), f.x ), f.y ), mix( mix( stormHash( i + vec3( 0.0, 0.0, 1.0 ) ), stormHash( i + vec3( 1.0, 0.0, 1.0 ) ), f.x ), mix( stormHash( i + vec3( 0.0, 1.0, 1.0 ) ), stormHash( i + vec3( 1.0, 1.0, 1.0 ) ), f.x ), f.y ), f.z );',
  '}',
].join('\n');

export const STORM_SHADE: string = [
  'float stormRim = 1.0;',
  'if ( uGhostStorm.x > 0.0 ) {',
  '  vec3 stormAt = vGhostWorld - uGhostStand.xyz;',
  '  float stormTime = uGhostStorm.y;',
  '  float stormHigh = stormAt.y / uGhostStand.w;',
  `  float stormSheet = stormNoise( vec3( stormAt.x * ${glsl(sheet.across)}, stormAt.y * ${glsl(sheet.along)} + stormTime * ${glsl(sheet.speed)}, stormAt.z * ${glsl(sheet.across)} ) );`,
  `  float stormRidge = clamp( 1.0 - abs( 2.0 * stormNoise( stormAt * ${glsl(vein.size)} + vec3( 0.0, stormTime * ${glsl(vein.drift)}, 0.0 ) ) - 1.0 ), 0.0, 1.0 );`,
  `  float stormBeat = smoothstep( ${glsl(vein.quiet)}, 1.0, stormNoise( vec3( stormTime * ${glsl(vein.beat)}, uGhostStand.w * 7.0, floor( stormHigh * 4.0 ) ) ) );`,
  `  vec3 stormCore = uGhostTint * ( ${glsl(GHOST_STORM.floor)} + ghostLuma * ghostLuma * ${glsl(GHOST_STORM.contrast)} ) * mix( ${glsl(sheet.dark)}, ${glsl(sheet.bright)}, stormSheet );`,
  '  diffuseColor.rgb = mix( diffuseColor.rgb, stormCore, uGhostStorm.x );',
  `  stormRim = mix( 1.0, mix( ${glsl(rim.least)}, ${glsl(rim.most)}, stormSheet ), uGhostStorm.x );`,
  `  float stormBeats = 1.0 + ${glsl(heart.swing)} * sin( stormTime * ${glsl(heart.pulse)} );`,
  `  float stormOff = ( stormHigh - ${glsl(heart.height)} ) / ${glsl(heart.reach)};`,
  '  float stormHeart = exp( -stormOff * stormOff ) * ( 1.0 - ghostFacing ) * stormSheet * stormBeats * uGhostStorm.z;',
  `  totalEmissiveRadiance += uGhostTint * uGhostStorm.x * ( pow( stormRidge, ${glsl(vein.thin)} ) * stormBeat * ${glsl(vein.bright)} + stormHeart * ${glsl(heart.bright)} );`,
  `  totalEmissiveRadiance += uGhostTint * uGhostEye * uGhostStorm.x * uGhostStorm.z * ${glsl(eye.bright)} * ( 1.0 - ${glsl(eye.waver)} * stormNoise( vec3( stormTime * ${glsl(eye.speed)}, 0.0, 0.0 ) ) );`,
  `  float stormFeet = smoothstep( 0.0, ${glsl(mist.height)}, stormHigh + ( stormSheet - 0.5 ) * ${glsl(mist.torn)} );`,
  '  diffuseColor.a *= mix( 1.0, stormFeet, uGhostStorm.x * uGhostStorm.z );',
  '}',
].join('\n');

export const STORM_BURN: string = [
  'if ( uGhostStorm.x > 0.0 && uGhostDissolve > 0.0 ) {',
  '  vec3 stormSpot = vGhostWorld - uGhostStand.xyz;',
  `  float stormGrain = mix( stormNoise( stormSpot * ${glsl(burn.size)} ), stormNoise( stormSpot * ${glsl(burn.fine)} ), ${glsl(burn.lace)} );`,
  `  float stormLeft = stormGrain - uGhostDissolve * ${glsl(burn.over)} + ${glsl(burn.soft)};`,
  `  diffuseColor.a *= smoothstep( 0.0, ${glsl(burn.soft)}, stormLeft ) * ( 1.0 - smoothstep( ${glsl(burn.closing)}, 1.0, uGhostDissolve ) );`,
  `  float stormEdge = 1.0 - smoothstep( 0.0, mix( ${glsl(burn.edge)}, ${glsl(burn.lastEdge)}, uGhostDissolve ), stormLeft );`,
  `  totalEmissiveRadiance += uGhostTint * stormEdge * ${glsl(burn.bright)} * mix( 1.0, ${glsl(burn.lastBright)}, uGhostDissolve ) * smoothstep( 0.0, 0.1, uGhostDissolve );`,
  '} else {',
  '  diffuseColor.a *= clamp( 1.0 - uGhostDissolve, 0.0, 1.0 );',
  '}',
].join('\n');
