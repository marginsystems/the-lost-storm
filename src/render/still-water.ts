import type { IUniform } from 'three';
import { Vector4 } from 'three';
import { FLOOR_STACK } from './floor-stack.ts';
import { glsl } from './glsl.ts';
import { GROUND_FILM } from './ground-film.ts';
import { HERO_GLINT } from './hero-glint.ts';
import type { WaterMirror, WaterMotion } from './water-surface.ts';
import { waterMirror, waterSlope } from './water-surface.ts';
import { groundEdgeReach } from './wet-ground.ts';

type Rgb = readonly [number, number, number];

interface StillShore {
  readonly bank: number;
  readonly wanderScale: number;
  readonly wanderShift: number;
  readonly wander: number;
  readonly edgePixels: number;
  readonly edgeSoft: number;
  readonly deepFrom: number;
  readonly deepTo: number;
  readonly barScale: number;
  readonly barShift: number;
  readonly barFrom: number;
  readonly barTo: number;
  readonly bar: number;
  readonly shallowRgb: Rgb;
  readonly deepRgb: Rgb;
  readonly bodyRgb: Rgb;
  readonly rough: number;
  readonly lip: number;
  readonly lipTilt: number;
  readonly slightest: number;
  readonly blockReach: number;
}

export const STILL_SHORE: StillShore = {
  bank: 0.2,
  wanderScale: 0.45,
  wanderShift: 21.7,
  wander: 0.3,
  edgePixels: 1.5,
  edgeSoft: 0.03,
  deepFrom: 0.36,
  deepTo: 0.92,
  barScale: 0.21,
  barShift: 9.1,
  barFrom: 0.34,
  barTo: 0.6,
  bar: 0.5,
  shallowRgb: [0.62, 0.7, 0.7],
  deepRgb: [0.24, 0.36, 0.4],
  bodyRgb: [0.008, 0.021, 0.024],
  rough: 0.12,
  lip: 0.12,
  lipTilt: 0.1,
  slightest: 0.000001,
  blockReach: 1.5,
};

export const STILL_MOTION: WaterMotion = {
  least: GROUND_FILM.least,
  swellScale: 1.7,
  swellPace: 0.14,
  swellTurn: 9.7,
  swellTilt: 0.055,
  dripCell: 5.2,
  dripInset: 0.36,
  dripTime: 5.6,
  dripReach: 1.7,
  dripWave: 21,
  dripTight: 4.2,
  dripTilt: 0.16,
  dripStart: 0.04,
  dripFade: 0.1,
};

export const STILL_MIRROR: WaterMirror = { ...GROUND_FILM, skyLeast: 0.005, sky: 0.026, mirrorFrom: 0.26, mirrorTo: 0.82, mirrorAcross: 0.95, mirrorAlong: 0.3, mirrorBend: 7 };

interface GrazeTuning {
  readonly from: number;
  readonly to: number;
  readonly least: number;
}

export const STILL_GRAZE: GrazeTuning = { from: 0.08, to: 0.6, least: 0.45 };

interface StepTuning {
  readonly most: number;
  readonly life: number;
  readonly pace: number;
  readonly wave: number;
  readonly tight: number;
  readonly tilt: number;
  readonly rise: number;
  readonly core: number;
}

export const STILL_STEPS: StepTuning = { most: 6, life: 1.9, pace: 0.85, wave: 24, tight: 4.6, tilt: 0.24, rise: 0.05, core: 0.05 };

export const STILL_STEP_SLOTS: readonly Vector4[] = Array.from({ length: STILL_STEPS.most }, (): Vector4 => new Vector4());

export const STILL_UNIFORMS: Readonly<Record<string, IUniform>> = { uStillSteps: { value: STILL_STEP_SLOTS } };

const ring: { next: number } = { next: 0 };

export function pressStill(x: number, z: number, time: number): void {
  STILL_STEP_SLOTS[ring.next]?.set(x, z, time, 1);
  ring.next = (ring.next + 1) % STILL_STEP_SLOTS.length;
}

export interface StillLayers {
  readonly layers: readonly number[];
  readonly fringes: readonly number[];
}

export function stillKey(still: StillLayers): string {
  return still.layers.length === 0 ? '' : `-still-${still.layers.join('.')}-${still.fringes.join('.')}`;
}

function rgb(value: Rgb): string {
  return `vec3( ${value.map((part: number): string => glsl(part)).join(', ')} )`;
}

function treadHelper(): readonly string[] {
  const s: StepTuning = STILL_STEPS;
  return [
    'vec2 stillTread( vec2 p ) {',
    '  vec2 found = vec2( 0.0 );',
    `  for ( int index = 0; index < ${s.most}; index ++ ) {`,
    '    vec4 pressed = uStillSteps[ index ];',
    '    float age = uGlowTime - pressed.z;',
    `    if ( pressed.w <= 0.0 || age < 0.0 || age > ${glsl(s.life)} ) continue;`,
    '    vec2 away = p - pressed.xy;',
    '    float far = length( away );',
    `    float front = far - age * ${glsl(s.pace)};`,
    `    float held = smoothstep( 0.0, ${glsl(s.rise)}, age ) * ( 1.0 - age / ${glsl(s.life)} ) * ( 1.0 - age / ${glsl(s.life)} );`,
    `    found += away / max( far, ${glsl(s.core)} ) * cos( front * ${glsl(s.wave)} ) * exp( -abs( front ) * ${glsl(s.tight)} ) * held;`,
    '  }',
    `  return found * ${glsl(s.tilt)};`,
    '}',
  ];
}

export function stillHead(): readonly string[] {
  return [
    `uniform vec4 uStillSteps[ ${STILL_STEPS.most} ];`,
    ...waterSlope({ slope: 'stillSwell', noise: 'groundFbm', hash: 'groundHash', clock: 'uGlowTime' }, STILL_MOTION),
    ...treadHelper(),
  ];
}

function fringeWeight(slot: number): string {
  return slot < FLOOR_STACK.lanes ? `vFringeLow[ ${slot} ]` : `vFringeHigh[ ${slot - FLOOR_STACK.lanes} ]`;
}

export function stillBody(still: StillLayers): readonly string[] {
  const s: StillShore = STILL_SHORE;
  const stands: string = still.layers.map((layer: number): string => `abs( vFloorSolid - ${glsl(layer)} ) < 0.5`).join(' || ');
  return [
    `float stillShare = ( ${stands} ) ? 1.0 : 0.0;`,
    ...still.fringes.map((slot: number): string => `stillShare = max( stillShare, ${fringeWeight(slot)} );`),
    `float stillNear = stillShare - floorCut - ${glsl(s.bank)};`,
    `float stillReach = ${groundEdgeReach()} + ${still.fringes.reduce((most: string, slot: number): string => `max( ${most}, fwidth( ${fringeWeight(slot)} ) )`, '0.0')} * ${glsl(s.blockReach)};`,
    'float stillWander = 0.0;',
    `if ( stillNear + stillReach > ${glsl(-s.wander / 2)} ) stillWander = groundFbm( vGroundXZ * ${glsl(s.wanderScale)} + ${glsl(s.wanderShift)} );`,
    `float stillShape = stillNear + ( stillWander - 0.5 ) * ${glsl(s.wander)};`,
    `float stillCover = smoothstep( 0.0, fwidth( stillShape ) * ${glsl(s.edgePixels)} + ${glsl(s.edgeSoft)}, stillShape );`,
    'vec2 stillRise = vec2( dFdx( stillShape ), dFdy( stillShape ) );',
    'vec2 stillSlope = vec2( 0.0 );',
    'if ( stillCover > 0.0 ) {',
    `  float stillDepth = smoothstep( ${glsl(s.deepFrom)}, ${glsl(s.deepTo)}, stillShare ) * mix( ${glsl(s.bar)}, 1.0, smoothstep( ${glsl(s.barFrom)}, ${glsl(s.barTo)}, groundFbm( vGroundXZ * ${glsl(s.barScale)} + ${glsl(s.barShift)} ) ) );`,
    '  stillSlope = stillSwell( vGroundXZ ) + stillTread( vGroundXZ );',
    `  floorAlbedo *= mix( vec3( 1.0 ), mix( ${rgb(s.shallowRgb)}, ${rgb(s.deepRgb)}, stillDepth ), stillCover );`,
    `  floorAlbedo += ${rgb(s.bodyRgb)} * stillDepth * stillCover;`,
    `  floorRough = mix( floorRough, ${glsl(s.rough)}, stillCover );`,
    '  floorAo = mix( floorAo, 1.0, stillCover );',
    '  floorNormal = normalize( mix( floorNormal, vec3( stillSlope, 1.0 ), stillCover ) );',
    '}',
  ];
}

export function stillNormal(): string {
  const s: StillShore = STILL_SHORE;
  return [
    `float stillLip = stillCover * ( 1.0 - smoothstep( 0.0, ${glsl(s.lip)}, stillShape ) ) * ${glsl(s.lipTilt)};`,
    `normal = normalize( normal - vec3( stillRise / max( length( stillRise ), ${glsl(s.slightest)} ) * stillLip, 0.0 ) );`,
    'vec3 stillBed = diffuseColor.rgb;',
    'float stillGloss = roughnessFactor;',
    'vec3 stillUp = normal;',
  ].join('\n');
}

export function stillHeroGlint(): string {
  return `${glsl(HERO_GLINT.share)} * ( 1.0 - stillCover )`;
}

export const STILL_LANDSCAPE: readonly string[] = ['landCoat', 'landRim', 'landLight'];

export function stillOver(): string {
  return [
    'diffuseColor.rgb = mix( diffuseColor.rgb, stillBed, stillCover );',
    'roughnessFactor = mix( roughnessFactor, stillGloss, stillCover );',
    'normal = normalize( mix( normal, stillUp, stillCover ) );',
    ...STILL_LANDSCAPE.map((share: string): string => `${share} *= 1.0 - stillCover;`),
  ].join('\n');
}

export const STILL_LAY: string = '#include <lights_physical_fragment>';

export function layOverLandscape(shader: { fragmentShader: string }): void {
  const at: number = shader.fragmentShader.indexOf(STILL_LAY);
  for (const share of STILL_LANDSCAPE) {
    const made: number = shader.fragmentShader.indexOf(`float ${share} =`);
    if (made < 0 || made > at) throw new Error(`The floor has no ${share} to clear off its water`);
  }
  shader.fragmentShader = shader.fragmentShader.replace(STILL_LAY, `${stillOver()}\n${STILL_LAY}`);
}

export const STILL_ANCHOR: string = '#include <opaque_fragment>';

export function stillShine(): string {
  return [
    'if ( stillCover > 0.0 ) {',
    ...waterMirror({ water: 'still', noise: 'groundFbm', place: 'vGroundXZ', slope: 'stillSlope', inside: 'stillShape' }, STILL_MIRROR),
    `stillMirror *= mix( ${glsl(STILL_GRAZE.least)}, 1.0, smoothstep( ${glsl(STILL_GRAZE.from)}, ${glsl(STILL_GRAZE.to)}, 1.0 - dot( normal, normalize( vViewPosition ) ) ) );`,
    'outgoingLight += stillMirror * stillCover;',
    '}',
    STILL_ANCHOR,
  ].join('\n');
}
