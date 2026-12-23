import { glsl } from './glsl.ts';

interface WellTuning {
  readonly stone: number;
  readonly steps: number;
  readonly drop: number;
  readonly far: number;
  readonly sky: number;
  readonly skyFade: number;
  readonly skyWall: number;
  readonly lampRise: number;
  readonly lampPast: number;
  readonly lampFall: number;
  readonly lampGain: number;
  readonly lampWrap: number;
  readonly lampPale: number;
  readonly grain: number;
  readonly grainLeast: number;
  readonly course: number;
  readonly block: number;
  readonly joint: number;
  readonly jointDark: number;
  readonly corner: number;
  readonly cornerDark: number;
  readonly nose: number;
  readonly noseLight: number;
  readonly doorHalf: number;
  readonly doorHigh: number;
  readonly doorSoft: number;
  readonly doorLight: number;
  readonly doorDim: number;
  readonly doorRise: number;
  readonly mist: number;
  readonly mistFrom: number;
  readonly mistScale: number;
  readonly mistSpeed: number;
  readonly most: number;
  readonly least: number;
}

export const PLACE_WELL: WellTuning = {
  stone: 0.42,
  steps: 7,
  drop: 0.27,
  far: 40,
  sky: 0.3,
  skyFade: 1.1,
  skyWall: 0.55,
  lampRise: 0.7,
  lampPast: 0.15,
  lampFall: 0.16,
  lampGain: 1.5,
  lampWrap: 0.3,
  lampPale: 0.5,
  grain: 5.5,
  grainLeast: 0.45,
  course: 0.27,
  block: 0.52,
  joint: 0.018,
  jointDark: 0.55,
  corner: 0.11,
  cornerDark: 0.6,
  nose: 0.035,
  noseLight: 0.7,
  doorHalf: 0.6,
  doorHigh: 1.3,
  doorSoft: 0.035,
  doorLight: 0.8,
  doorDim: 0.18,
  doorRise: 1.4,
  mist: 0.55,
  mistFrom: 0.3,
  mistScale: 1.9,
  mistSpeed: 0.16,
  most: 1.6,
  least: 0.0001,
};

export const WELL_VERTEX: string = [
  'uniform vec3 uLow;',
  'uniform vec3 uSpan;',
  'varying vec3 vShaft;',
  'varying vec3 vRay;',
  'varying vec3 vSpan;',
  'void main() {',
  '  float unit = length( modelMatrix[ 0 ].xyz );',
  '  vec4 world = modelMatrix * vec4( position, 1.0 );',
  '  vec3 away = world.xyz - cameraPosition;',
  '  vSpan = uSpan * unit;',
  '  vShaft = ( position - uLow ) * unit;',
  '  vShaft.z = vSpan.z - vShaft.z;',
  '  vRay = vec3( dot( away, modelMatrix[ 0 ].xyz ), dot( away, modelMatrix[ 1 ].xyz ), - dot( away, modelMatrix[ 2 ].xyz ) );',
  '  gl_Position = projectionMatrix * viewMatrix * world;',
  '}',
].join('\n');

export function wellFragment(noise: readonly string[]): string {
  return [
    'uniform float uTime;',
    'uniform float uStrength;',
    'uniform float uFlow;',
    'uniform vec3 uEdge;',
    'uniform vec3 uCore;',
    'uniform vec3 uStone;',
    'varying vec3 vShaft;',
    'varying vec3 vRay;',
    'varying vec3 vSpan;',
    ...noise,
    `float apart( float value ) { return abs( value ) < ${glsl(PLACE_WELL.least)} ? ${glsl(PLACE_WELL.least)} : value; }`,
    'float seam( float at, float size ) { float cell = fract( at / size ) * size; return min( cell, size - cell ); }',
    'void main() {',
    '  vec3 from = vShaft;',
    '  vec3 ray = normalize( vRay );',
    '  vec3 slope = vec3( apart( ray.x ), min( ray.y, -0.05 ), apart( ray.z ) );',
    `  float run = vSpan.z / ${glsl(PLACE_WELL.steps)};`,
    `  float bottom = ${glsl(PLACE_WELL.steps * PLACE_WELL.drop)};`,
    '  float sideAt = max( ( ( slope.x > 0.0 ? vSpan.x : 0.0 ) - from.x ) / slope.x, 0.0 );',
    '  float endAt = max( ( ( slope.z > 0.0 ? vSpan.z : 0.0 ) - from.z ) / slope.z, 0.0 );',
    '  float best = min( sideAt, endAt );',
    '  vec3 face = sideAt < endAt ? vec3( - sign( slope.x ), 0.0, 0.0 ) : vec3( 0.0, 0.0, - sign( slope.z ) );',
    '  float corner = 1.0;',
    '  float nose = 0.0;',
    `  for ( int index = 0; index < ${String(PLACE_WELL.steps)}; index ++ ) {`,
    '    float near = float( index ) * run;',
    `    float level = - float( index + 1 ) * ${glsl(PLACE_WELL.drop)};`,
    '    float treadAt = ( level - from.y ) / slope.y;',
    '    float along = from.z + slope.z * treadAt - near;',
    '    if ( treadAt > 0.0 && treadAt < best && along >= 0.0 && along <= run ) {',
    '      best = treadAt;',
    '      face = vec3( 0.0, 1.0, 0.0 );',
    `      corner = smoothstep( 0.0, ${glsl(PLACE_WELL.corner)}, along );`,
    `      nose = smoothstep( run - ${glsl(PLACE_WELL.nose)}, run, along );`,
    '    }',
    '    float riserAt = ( near + run - from.z ) / slope.z;',
    '    float high = from.y + slope.y * riserAt;',
    `    if ( slope.z < 0.0 && riserAt > 0.0 && riserAt < best && high <= level && high >= level - ${glsl(PLACE_WELL.drop)} ) {`,
    '      best = riserAt;',
    '      face = vec3( 0.0, 0.0, 1.0 );',
    `      corner = smoothstep( level - ${glsl(PLACE_WELL.drop)}, level - ${glsl(PLACE_WELL.drop - PLACE_WELL.corner)}, high );`,
    `      nose = smoothstep( level - ${glsl(PLACE_WELL.nose)}, level, high );`,
    '    }',
    '  }',
    '  vec3 at = from + slope * best;',
    '  float depth = max( - at.y, 0.0 );',
    '  vec2 skin = abs( face.x ) > 0.5 ? at.zy : ( abs( face.y ) > 0.5 ? at.xz : at.xy );',
    `  float grain = mix( ${glsl(PLACE_WELL.grainLeast)}, 1.0, fbm( skin * ${glsl(PLACE_WELL.grain)} + face.xz * 3.7 ) );`,
    `  float row = floor( skin.y / ${glsl(PLACE_WELL.course)} );`,
    `  float joint = min( seam( skin.y, ${glsl(PLACE_WELL.course)} ), seam( skin.x + mod( row, 2.0 ) * ${glsl(PLACE_WELL.block / 2)}, ${glsl(PLACE_WELL.block)} ) );`,
    `  float mortar = face.y > 0.5 ? 1.0 : mix( ${glsl(PLACE_WELL.jointDark)}, 1.0, smoothstep( 0.0, ${glsl(PLACE_WELL.joint)}, joint ) );`,
    `  float shade = grain * mortar * mix( ${glsl(PLACE_WELL.cornerDark)}, 1.0, corner ) * ( 1.0 + nose * ${glsl(PLACE_WELL.noseLight)} );`,
    `  float sky = ${glsl(PLACE_WELL.sky)} * exp( - depth * ${glsl(PLACE_WELL.skyFade)} ) * mix( ${glsl(PLACE_WELL.skyWall)}, 1.0, face.y );`,
    `  vec3 toLamp = vec3( vSpan.x * 0.5, ${glsl(PLACE_WELL.lampRise)} - bottom, vSpan.z + ${glsl(PLACE_WELL.lampPast)} ) - at;`,
    '  float reach = dot( toLamp, toLamp );',
    `  float facing = mix( max( dot( face, toLamp / sqrt( reach + ${glsl(PLACE_WELL.least)} ) ), 0.0 ), 1.0, ${glsl(PLACE_WELL.lampWrap)} );`,
    `  float lamp = ${glsl(PLACE_WELL.lampGain)} * facing / ( 1.0 + reach * ${glsl(PLACE_WELL.lampFall)} * reach );`,
    `  float strength = clamp( uStrength, 0.0, ${glsl(PLACE_WELL.most)} );`,
    `  vec3 colour = uStone * shade * ( vec3( sky ) + mix( uEdge, uCore, clamp( lamp, 0.0, 1.0 ) * ${glsl(PLACE_WELL.lampPale)} ) * lamp * strength );`,
    '  float sideways = at.x - vSpan.x * 0.5;',
    '  float upward = bottom - depth;',
    `  float arch = length( vec2( sideways, max( upward - ${glsl(PLACE_WELL.doorHigh - PLACE_WELL.doorHalf)}, 0.0 ) ) ) - ${glsl(PLACE_WELL.doorHalf)};`,
    `  float door = face.z < - 0.5 ? 1.0 - smoothstep( - ${glsl(PLACE_WELL.doorSoft)}, ${glsl(PLACE_WELL.doorSoft)}, arch ) : 0.0;`,
    `  float smoke = fbm( vec2( sideways * ${glsl(PLACE_WELL.mistScale)}, upward * ${glsl(PLACE_WELL.mistScale)} + uTime * ${glsl(PLACE_WELL.mistSpeed)} * uFlow ) );`,
    `  float beyond = mix( ${glsl(PLACE_WELL.doorDim)}, 1.0, exp( - max( upward, 0.0 ) * ${glsl(PLACE_WELL.doorRise)} ) ) * ( 0.4 + smoke );`,
    `  colour = mix( colour, mix( uEdge, uCore, clamp( beyond, 0.0, 1.0 ) ) * beyond * ${glsl(PLACE_WELL.doorLight)} * strength, door );`,
    `  float drift = fbm( at.xz * ${glsl(PLACE_WELL.mistScale)} + vec2( 0.0, uTime * ${glsl(PLACE_WELL.mistSpeed)} * uFlow ) );`,
    `  float mist = smoothstep( ${glsl(PLACE_WELL.mistFrom)}, 1.0, depth / bottom ) * drift * drift * ${glsl(PLACE_WELL.mist)};`,
    '  colour += mix( uEdge, uCore, drift ) * mist * strength;',
    '  gl_FragColor = vec4( colour, 1.0 );',
    '}',
  ].join('\n');
}
