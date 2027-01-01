import type { WebGLProgramParametersWithUniforms } from 'three';
import { ShaderChunk } from 'three';
import { DIRECT_CALL } from '../three-kit/dark-lights.ts';
import { FAR_LIGHT } from './far-light.ts';
import { filledShader } from './glsl.ts';
import { SHORE_MIRROR } from './shore-mirror.ts';
import { shoreSeaParts } from './shore-sea-shader.ts';
import type { ShoreSeaParts } from './shore-sea-shader.ts';

export const SHORE_GROUND_LOOK = {
  noise: { wide: 0.027, mid: 0.107, fine: 0.39, midShift: 0.37, fineShift: 0.61, turnCos: 0.829, turnSin: 0.559 },
  over: { soft: 0.1, spread: 1.44, height: 0.62, seen: 0.215 },
  read: { stretch: 0.6, least: 1e-10 },
  relief: { wide: 0.3, mid: 0.16 },
  sand: { dark: 0.85, light: 1.55, normal: 0.9, ripples: 5.6, rippleWarp: 7, rippleDepth: 0.3, rippleFrom: 9, rippleTo: 26, rough: 0.8 },
  pebbles: { wrackAt: 7.5, wrackWide: 2.2, wrackSway: 9, drifts: 0.6, driftSoft: 0.14, beside: 0.62, besideWide: 1.5, turnCos: 0.921, turnSin: 0.389, normal: 1, rough: 0.7, dark: 0.5, light: 1.1, offRoad: 0.85, heapFrom: 0.05, heapTo: 0.3, heapLow: 0.28, heapHigh: 0.56, heaped: 0.92 },
  shelf: { from: 0.55, to: 0.68, inland: 0.17, inlandFrom: 6, inlandTo: 34, turn: -0.488, normal: 1.05, rough: 0.78, dark: 1, light: 2.1, ragged: 0.24, slopeFrom: 0.985, slopeTo: 0.93 },
  slab: { scale: 0.36, warp: 0.42, loose: 0.95, turn: 0.8, seam: 0.045, closed: 0.12, openFrom: 0.38, openTo: 0.62, dark: 0.62, bevel: 0.45, bevelWide: 0.16, tilt: 0.36, low: 0.78, high: 1.24, apart: 9.7, sunk: 0.22 },
  road: { ragged: 1, grain: 0.7, soft: 0.45, broken: 0.6, brokenFrom: 0.26, brokenTo: 0.46, normal: 1, rough: 0.76, dark: 1.05, light: 1.7, raised: 0.1 },
  moss: { from: 0.56, to: 0.78, amount: 0.62 },
  pool: { from: 0.68, stone: 0.1, edge: 0.1, grain: 3.5, damp: 0.16, soaked: 0.55, dampDark: 0.72, shallow: 0.7, dark: 0.34, depth: 0.26, rim: 0.07, rimDark: 0.7, sandy: 0.6, glossFrom: 0.6, rough: 0.11, flat: 0.96, ring: 0.3, ringWide: 0.26, ringBand: 0.07, ringTight: 78, ringCell: 1.25, ringRate: 0.9 },
  shore: { damp: 0.5, dampFrom: 2, dampTo: 13, gloss: 0.66, glint: 0.6, calm: 6.5, lampGlint: 0.13 },
  sky: { height: 14, choppy: 0.4, scale: 0.03, drift: 0.012, floor: 0.27, power: 3, gain: 1.15, from: 0.3, to: 0.78, still: 0.3 },
  still: { scale: 5.2, share: 0.62, low: 0.12, from: 0.36, to: 0.72, shallow: 0.3, film: 0.05, filmFull: 0.3, level: 0.93, soft: 1.5 },
  mirror: { tallest: SHORE_MIRROR.tallest, first: 1.5, soft: 0.8, blur: 0.28, from: 0.1, to: 0.62, most: 0.94, steep: 0.34, least: 0.04, open: 0.55 },
  shade: { phoneSoft: 1.2, cast: 0.86, soften: 9, softest: 2.6, touch: 0.72, touchWide: 3.4, touchNear: 1.4, touchLit: 0.6, sky: 0.28, glow: 0.7 },
  cloud: { scale: 0.0165, drift: 0.0105, low: 0.62, high: 1.22, from: 0.3, to: 0.7 },
  clear: { wide: 5.2, lift: 0.5 },
} as const;

export interface ShoreGroundParts {
  readonly vertexHead: string;
  readonly vertexBody: string;
  readonly head: string;
  readonly surface: string;
  readonly rough: string;
  readonly normal: string;
  readonly glow: string;
  readonly lights: string;
  readonly ambient: string;
}

const VERTEX_HEAD: string = `
varying vec2 vShoreAt;
varying vec3 vShoreUp;
varying vec2 vShoreWorld;
`;

const VERTEX_BODY: string = `
vShoreAt = position.xz;
vShoreUp = normal;
vShoreWorld = ( modelMatrix * vec4( position, 1.0 ) ).xz;
`;

const HEAD: string = `
uniform sampler2D uShoreNoise;
uniform sampler2D uSandColor;
uniform sampler2D uSandNormal;
uniform sampler2D uPebbleColor;
uniform sampler2D uPebbleNormal;
uniform sampler2D uShelfColor;
uniform sampler2D uShelfNormal;
uniform sampler2D uRoadColor;
uniform sampler2D uRoadNormal;
uniform vec4 uShoreTile;
uniform vec4 uColourLevel;
uniform vec4 uBumpLevel;
uniform vec3 uShoreFind;
uniform sampler2D uMirror;
uniform vec2 uMirrorLean;
uniform vec2 uMirrorFace;
uniform vec3 uMirrorLow;
uniform vec3 uMirrorHigh;
uniform vec3 uSandTint;
uniform vec3 uPebbleTint;
uniform vec3 uShelfTint;
uniform vec3 uRoadTint;
uniform vec3 uMossTint;
uniform vec3 uSkyLow;
uniform vec3 uSkyHigh;
uniform vec4 uRoad;
uniform vec4 uRoadEnds;
uniform float uShoreTime;
uniform sampler2D uShade;
uniform vec4 uShadeArea;
uniform float uShadeShown;
uniform mat3 normalMatrix;
varying vec2 vShoreAt;
varying vec3 vShoreUp;
varying vec2 vShoreWorld;
float shoreOver( float share, float height ) {
  return smoothstep( 0.5 - $over.soft$, 0.5 + $over.soft$, share * $over.spread$ - ( $over.spread$ - 1.0 ) * 0.5 + ( height - 0.5 ) * $over.height$ );
}
#ifdef SHORE_FINE
#define SHORE_READ( map, at, across, down, level ) textureGrad( map, at, across, down )
#else
#define SHORE_READ( map, at, across, down, level ) textureLod( map, at, level )
#endif
float shoreLuma( vec3 c ) { return dot( c, vec3( 0.3, 0.59, 0.11 ) ); }
vec2 shoreLean( vec3 texel, float amount ) { vec2 n = texel.xy * 2.0 - 1.0; return vec2( n.x, - n.y ) * amount; }
vec2 shoreDice( vec2 cell ) { return fract( sin( vec2( dot( cell, vec2( 127.1, 311.7 ) ), dot( cell, vec2( 269.5, 183.3 ) ) ) ) * 43758.5453 ); }
vec2 shoreRing( vec2 p, float turn ) {
  vec2 cell = floor( p );
  vec2 dice = shoreDice( cell );
  float age = fract( turn + dice.x );
  vec2 away = fract( p ) - 0.34 - dice * 0.32;
  float reach = length( away );
  float wave = sin( ( reach - age * $pool.ringWide$ ) * $pool.ringTight$ ) * ( 1.0 - smoothstep( 0.0, $pool.ringBand$, abs( reach - age * $pool.ringWide$ ) ) ) * ( 1.0 - age ) * ( 1.0 - age );
  return away / max( reach, 0.01 ) * wave;
}
`;

const OPENING: string = `
vec2 shoreAt = vShoreAt;
vec2 shadeAt = ( shoreAt - uShadeArea.xy ) * uShadeArea.zw;
#ifdef SHORE_FINE
float shadeSoft = min( $shade.softest$, textureLod( uShade, shadeAt, 3.0 ).b * $shade.soften$ );
float shoreCast = 1.0 - textureLod( uShade, shadeAt, shadeSoft ).r * $shade.cast$ * uShadeShown;
float shoreTouch = 1.0 - ( textureLod( uShade, shadeAt, $shade.touchWide$ ).g * 0.6 + textureLod( uShade, shadeAt, $shade.touchNear$ ).g * 0.4 ) * $shade.touch$ * uShadeShown;
#else
vec4 shadeNear = textureLod( uShade, shadeAt, $shade.phoneSoft$ );
float shoreCast = 1.0 - shadeNear.r * $shade.cast$ * uShadeShown;
float shoreTouch = 1.0 - shadeNear.g * $shade.touch$ * uShadeShown;
#endif
vec2 shoreTurned = vec2( shoreAt.x * $noise.turnCos$ - shoreAt.y * $noise.turnSin$, shoreAt.x * $noise.turnSin$ + shoreAt.y * $noise.turnCos$ );
vec4 wide = texture2D( uShoreNoise, shoreAt * $noise.wide$ );
vec4 mid = texture2D( uShoreNoise, shoreTurned * $noise.mid$ + $noise.midShift$ );
vec4 fine = texture2D( uShoreNoise, shoreAt.yx * $noise.fine$ + $noise.fineShift$ );
float inland = shoreAt.y;
`;

const SURFACE: string = `
float steep = 1.0 - smoothstep( $shelf.slopeTo$, $shelf.slopeFrom$, normalize( vShoreUp ).y );
float centre = uRoad.x * sin( ( inland - uRoad.w ) * uRoad.y );
float aside = abs( shoreAt.x - centre ) + ( mid.g - 0.5 ) * $road.ragged$ + ( fine.r - 0.5 ) * $road.grain$;
vec2 sandUv = vec2( shoreAt.x, - shoreAt.y ) * uShoreTile.x;
vec2 pebbleAt = vec2( shoreAt.x * $pebbles.turnCos$ - shoreAt.y * $pebbles.turnSin$, shoreAt.x * $pebbles.turnSin$ + shoreAt.y * $pebbles.turnCos$ );
vec2 pebbleUv = vec2( pebbleAt.x, - pebbleAt.y ) * uShoreTile.y;
vec2 roadUv = vec2( shoreAt.x - centre, - shoreAt.y ) * uShoreTile.w;
#ifdef SHORE_FINE
vec2 sandAcross = dFdx( sandUv );
vec2 sandDown = dFdy( sandUv );
vec2 pebbleAcross = dFdx( pebbleUv );
vec2 pebbleDown = dFdy( pebbleUv );
vec2 roadAcross = dFdx( roadUv );
vec2 roadDown = dFdy( roadUv );
#endif
vec2 shoreAcross = dFdx( shoreAt );
vec2 shoreDown = dFdy( shoreAt );
#ifndef SHORE_FINE
float shoreSpan = 0.5 * log2( max( max( abs( shoreAcross.x * shoreDown.y - shoreAcross.y * shoreDown.x ), max( dot( shoreAcross, shoreAcross ), dot( shoreDown, shoreDown ) ) * $read.stretch$ ), $read.least$ ) );
vec4 colourLevel = uColourLevel + shoreSpan;
vec4 bumpLevel = uBumpLevel + shoreSpan;
#endif
vec3 sand = vec3( 0.0 );
vec3 ground = vec3( 0.0 );
vec2 lean = vec2( 0.0 );
float groundRough = $sand.rough$;
float height = 0.0;

if ( seaBed ) {
  sand = SHORE_READ( uSandColor, sandUv, sandAcross, sandDown, colourLevel.x ).rgb * uSandTint * mix( $sand.dark$, $sand.light$, mid.g * 0.6 + wide.r * 0.4 );
  lean = shoreLean( SHORE_READ( uSandNormal, sandUv, sandAcross, sandDown, bumpLevel.x ).xyz, $sand.normal$ );
  float crest = shoreAt.y * $sand.ripples$ + ( mid.r - 0.5 ) * $sand.rippleWarp$ + ( wide.g - 0.5 ) * $sand.rippleWarp$ * 1.7;
  float rippled = ( 1.0 - smoothstep( $sand.rippleFrom$, $sand.rippleTo$, inland + ( wide.r - 0.5 ) * 12.0 ) ) * smoothstep( 0.32, 0.6, mid.g );
  float ripple = sin( crest );
  lean.y += cos( crest ) * $sand.rippleDepth$ * rippled;
  sand *= 1.0 + ripple * 0.16 * rippled;
  height = 0.34 + ripple * 0.1 * rippled;
  ground = sand;

  float gap = 1.0 - $road.broken$ * ( 1.0 - smoothstep( $road.brokenFrom$, $road.brokenTo$, mid.r * 0.55 + wide.g * 0.45 ) );
  float ends = smoothstep( uRoadEnds.x, uRoadEnds.y, inland ) * ( 1.0 - smoothstep( uRoadEnds.z, uRoadEnds.w, inland ) );
  float road = ( 1.0 - smoothstep( uRoad.z - $road.soft$, uRoad.z + $road.soft$, aside ) ) * ends * gap;

  float shelfShare = smoothstep( $shelf.from$, $shelf.to$, wide.g * 0.7 + mid.g * 0.3 + ( fine.g - 0.5 ) * $shelf.ragged$ + $shelf.inland$ * ( smoothstep( $shelf.inlandFrom$, $shelf.inlandTo$, inland ) - 0.5 ) );
  shelfShare = max( shelfShare, steep );
  float shelf = 0.0;
  if ( shelfShare > $over.seen$ ) {
    vec2 slabAt = shoreTurned * $slab.scale$ + ( mid.rg - 0.5 ) * $slab.warp$;
    vec2 slabCell = floor( slabAt );
    vec2 slabNear = vec2( 9.0 );
    vec2 slabMiddle = vec2( 0.0 );
    vec2 slabBeside = vec2( 0.0 );
    vec2 slabDice = vec2( 0.0 );
    for ( int row = - 1; row <= 1; row ++ ) {
      for ( int column = - 1; column <= 1; column ++ ) {
        vec2 aim = vec2( float( column ), float( row ) );
        vec2 dice = shoreDice( slabCell + aim );
        vec2 away = aim + 0.5 + ( dice - 0.5 ) * $slab.loose$ - ( slabAt - slabCell );
        float reach = dot( away, away );
        if ( reach < slabNear.x ) {
          slabNear = vec2( reach, slabNear.x );
          slabBeside = slabMiddle;
          slabMiddle = away;
          slabDice = dice;
        } else if ( reach < slabNear.y ) {
          slabNear.y = reach;
          slabBeside = away;
        }
      }
    }
    vec2 slabOut = normalize( slabBeside - slabMiddle + vec2( 0.00001, 0.0 ) );
    float slabEdge = dot( 0.5 * ( slabMiddle + slabBeside ), slabOut );
    float slabOpen = smoothstep( $slab.openFrom$, $slab.openTo$, fine.r * 0.6 + mid.g * 0.4 );
    float slabSeam = ( 1.0 - smoothstep( 0.0, $slab.seam$ * ( 0.35 + slabOpen ), slabEdge ) ) * mix( $slab.closed$, 1.0, slabOpen );
    float slabBevel = ( 1.0 - smoothstep( 0.0, $slab.bevelWide$, slabEdge ) ) * mix( 0.4, 1.0, slabOpen ) * $slab.bevel$;
    float slabTurn = $shelf.turn$ + ( fract( slabDice.x * 7.31 ) * 2.0 - 1.0 ) * $slab.turn$;
    mat2 slabFrame = mat2( cos( slabTurn ), - sin( slabTurn ), sin( slabTurn ), cos( slabTurn ) );
    vec2 slabUv = ( shoreAt * slabFrame + slabDice * $slab.apart$ ) * vec2( 1.0, - 1.0 ) * uShoreTile.z;
#ifdef SHORE_FINE
    vec2 slabAcross = ( shoreAcross * slabFrame ) * vec2( 1.0, - 1.0 ) * uShoreTile.z;
    vec2 slabDown = ( shoreDown * slabFrame ) * vec2( 1.0, - 1.0 ) * uShoreTile.z;
#endif
    vec3 shelfTexel = SHORE_READ( uShelfColor, slabUv, slabAcross, slabDown, colourLevel.z ).rgb;
    vec3 shelfBump = SHORE_READ( uShelfNormal, slabUv, slabAcross, slabDown, bumpLevel.z ).xyz;
    float shelfHigh = clamp( 0.5 + ( shoreLuma( shelfTexel ) - 0.03 ) * 7.0 + ( fine.g - 0.5 ) * 0.5, 0.0, 1.0 );
    shelf = shoreOver( shelfShare, shelfHigh );
    vec2 slabEdgeLean = vec2( slabOut.x * $noise.turnCos$ + slabOut.y * $noise.turnSin$, - slabOut.x * $noise.turnSin$ + slabOut.y * $noise.turnCos$ ) * slabBevel;
    vec2 shelfLean = slabFrame * shoreLean( shelfBump, $shelf.normal$ ) + slabEdgeLean + ( slabDice - 0.5 ) * $slab.tilt$;
    vec3 stone = shelfTexel * uShelfTint * mix( $shelf.dark$, $shelf.light$, mid.r ) * mix( $slab.low$, $slab.high$, slabDice.y ) * ( 1.0 - $slab.dark$ * slabSeam );
    ground = mix( ground, stone, shelf );
    lean = mix( lean, shelfLean, shelf );
    groundRough = mix( groundRough, $shelf.rough$, shelf );
    height = mix( height, 0.42 + shelfHigh * 0.2 - slabSeam * $slab.sunk$, shelf );
  }

  float wrackAway = ( inland - $pebbles.wrackAt$ - ( wide.r - 0.5 ) * $pebbles.wrackSway$ ) / $pebbles.wrackWide$;
  float wrack = exp( - wrackAway * wrackAway ) * smoothstep( 0.2, 0.5, mid.g );
  float drifts = smoothstep( $pebbles.drifts$ - $pebbles.driftSoft$, $pebbles.drifts$ + $pebbles.driftSoft$, mid.r * 0.62 + wide.r * 0.38 );
  float verge = ends * $pebbles.beside$ * ( 1.0 - smoothstep( 0.0, $pebbles.besideWide$, abs( aside - uRoad.z ) ) );
  float pebbleShare = clamp( max( max( wrack, drifts * ( 1.0 - steep ) ), verge * smoothstep( 0.3, 0.62, fine.g ) ), 0.0, 1.0 );
  pebbleShare = max( pebbleShare, smoothstep( $pebbles.heapFrom$, $pebbles.heapTo$, 1.0 - shoreTouch ) * smoothstep( $pebbles.heapLow$, $pebbles.heapHigh$, mid.g ) * $pebbles.heaped$ );
  pebbleShare *= 1.0 - $pebbles.offRoad$ * road;
  float pebbles = 0.0;
  if ( pebbleShare > $over.seen$ ) {
    vec3 pebbleTexel = SHORE_READ( uPebbleColor, pebbleUv, pebbleAcross, pebbleDown, colourLevel.y ).rgb;
    float pebbleHigh = clamp( shoreLuma( pebbleTexel ) * 2.4 + 0.1, 0.0, 1.0 );
    pebbles = shoreOver( pebbleShare, pebbleHigh );
    vec2 pebbleTilt = shoreLean( SHORE_READ( uPebbleNormal, pebbleUv, pebbleAcross, pebbleDown, bumpLevel.y ).xyz, $pebbles.normal$ );
    vec2 pebbleLean = vec2( pebbleTilt.x * $pebbles.turnCos$ + pebbleTilt.y * $pebbles.turnSin$, - pebbleTilt.x * $pebbles.turnSin$ + pebbleTilt.y * $pebbles.turnCos$ );
    vec3 shingle = mix( vec3( shoreLuma( pebbleTexel ) ), pebbleTexel, 0.45 ) * uPebbleTint * mix( $pebbles.dark$, $pebbles.light$, fine.r * 0.5 + wide.g * 0.5 );
    ground = mix( ground * ( 1.0 - 0.45 * pebbleShare * ( 1.0 - pebbles ) ), shingle, pebbles );
    lean = mix( lean, pebbleLean, pebbles );
    groundRough = mix( groundRough, $pebbles.rough$, pebbles );
    height = mix( height, 0.42 + pebbleHigh * 0.4, pebbles );
  } else {
    ground *= 1.0 - 0.45 * pebbleShare;
  }

  float paved = 0.0;
  if ( road > $over.seen$ ) {
    vec3 roadTexel = SHORE_READ( uRoadColor, roadUv, roadAcross, roadDown, colourLevel.w ).rgb;
    vec3 roadBump = SHORE_READ( uRoadNormal, roadUv, roadAcross, roadDown, bumpLevel.w ).xyz;
    float roadHigh = clamp( ( roadBump.z - 0.82 ) * 5.0, 0.0, 1.0 ) * 0.6 + clamp( shoreLuma( roadTexel ) * 4.0, 0.0, 1.0 ) * 0.4;
    paved = shoreOver( road, roadHigh );
    ground = mix( ground * ( 1.0 - 0.35 * road * ( 1.0 - paved ) ), mix( vec3( shoreLuma( roadTexel ) ), roadTexel, 0.4 ) * uRoadTint * mix( $road.dark$, $road.light$, fine.g ), paved );
    lean = mix( lean, shoreLean( roadBump, $road.normal$ ), paved );
    groundRough = mix( groundRough, $road.rough$, paved );
    height = mix( height, 0.5 + roadHigh * 0.24, paved );
  } else {
    ground *= 1.0 - 0.35 * road;
  }

  float moss = smoothstep( $moss.from$, $moss.to$, fine.r * 0.4 + mid.g * 0.35 + ( 1.0 - wide.r ) * 0.25 ) * $moss.amount$ * max( shelf, paved * 0.7 ) * ( 1.0 - pebbles );
  ground = mix( ground, uMossTint * ( 0.5 + shoreLuma( ground ) * 6.0 ), moss );
  groundRough = mix( groundRough, 0.95, moss );
}

vec2 swell = ( wide.ba * 2.0 - 1.0 ) * $relief.wide$ + vec2( mid.b * 2.0 - 1.0, mid.a * 2.0 - 1.0 ) * $relief.mid$;
float hollow = wide.r * 0.55 + mid.r * 0.45;
float level = ( 1.0 - hollow ) - $pool.from$ - height * $pool.stone$ - ( 1.0 - smoothstep( uRoad.z - $road.soft$, uRoad.z + $road.soft$, aside ) ) * $road.raised$ + 0.08;
level -= steep;
float poolSoft = max( $pool.edge$, fwidth( level ) * $pool.grain$ );
float pool = 0.0;
float poolDeep = 0.0;
float damp = 0.0;
if ( seaBed ) {
  pool = smoothstep( 0.0, poolSoft, level );
  poolDeep = smoothstep( 0.0, $pool.depth$, level );
  damp = max( max( smoothstep( - $pool.damp$, 0.0, level ), $pool.soaked$ * ( 1.0 - steep ) ), $shore.damp$ * ( 1.0 - smoothstep( $shore.dampFrom$, $shore.dampTo$, inland ) ) );
  float poolRim = smoothstep( - $pool.rim$, 0.0, level ) * ( 1.0 - steep );
  ground = mix( ground, sand, pool * $pool.sandy$ );
  ground *= mix( 1.0, $pool.dampDark$, damp ) * mix( 1.0, $pool.rimDark$, poolRim * ( 1.0 - pool ) ) * mix( 1.0, mix( $pool.shallow$, $pool.dark$, poolDeep ), pool );
  groundRough = mix( mix( groundRough, groundRough * $shore.gloss$, damp ), $pool.rough$, smoothstep( $pool.glossFrom$, 1.0, pool ) );
  lean = mix( lean, vec2( 0.0 ), smoothstep( 0.0, $pool.glossFrom$, pool ) * $pool.flat$ );
#ifdef SHORE_FINE
  if ( pool > 0.01 ) lean += ( shoreRing( shoreAt * $pool.ringCell$, uShoreTime * $pool.ringRate$ ) + shoreRing( shoreTurned * $pool.ringCell$ * 1.31, uShoreTime * $pool.ringRate$ * 1.13 + 0.4 ) ) * $pool.ring$ * pool;
#endif
  lean -= swell * ( 1.0 - pool );
}
`;

const FINISH: string = `
float cloud = texture2D( uShoreNoise, vShoreWorld * $cloud.scale$ + uShoreTime * vec2( $cloud.drift$, $cloud.drift$ * 0.6 ) ).r;
vec2 clearAt = ( shoreAt - uShoreFind.xy ) / $clear.wide$;
float clearSky = exp( - dot( clearAt, clearAt ) ) * uShoreFind.z;
ground *= mix( $cloud.low$, $cloud.high$, max( smoothstep( $cloud.from$, $cloud.to$, cloud ), clearSky ) ) * ( 1.0 + $clear.lift$ * clearSky );
float shoreGloss = max( pool, damp * 0.35 );
vec3 shoreNormal = normalize( normalize( vShoreUp ) + vec3( lean.x, 0.0, lean.y ) );
diffuseColor.rgb *= ground;
diffuseColor.a *= seaMist;
`;

const GLOW: string = `
vec3 shoreEye = normalize( vViewPosition );
float shoreFilm = smoothstep( $still.film$, $still.filmFull$, pool ) * ( 1.0 - sea );
vec3 shoreLevel = normalize( normalMatrix * vShoreUp );
vec3 shoreBounce = inverseTransformDirection( reflect( - shoreEye, normalize( mix( normal, shoreLevel, shoreFilm * $still.level$ ) ) ), viewMatrix );
vec2 shoreSkyAt = ( vShoreWorld + shoreBounce.xz / max( shoreBounce.y, 0.25 ) * $sky.height$ * mix( 1.0, $sky.choppy$, sea ) ) * $sky.scale$ + uShoreTime * $sky.drift$;
float shoreCloud = texture2D( uShoreNoise, shoreSkyAt ).r;
float shoreFacing = clamp( dot( normalize( mix( normal, shoreLevel, shoreFilm * ( 1.0 - smoothstep( $pool.glossFrom$, 1.0, pool ) ) ) ), shoreEye ), 0.0, 1.0 );
float shoreMirror = $sky.floor$ + ( 1.0 - $sky.floor$ ) * pow( 1.0 - shoreFacing, $sky.power$ );
vec3 shoreSeen = mix( uSkyLow, uSkyHigh, mix( $sky.still$ * ( 1.0 - sea ), 1.0, smoothstep( $sky.from$, $sky.to$, shoreCloud ) ) );
float stillPool = pool * ( 1.0 - sea );
if ( stillPool > $mirror.least$ ) {
  float stillCloud = shoreCloud;
#ifdef SHORE_FINE
  stillCloud = mix( shoreCloud, textureLod( uShoreNoise, shoreSkyAt * $still.scale$, $still.soft$ ).g, $still.share$ );
#endif
  shoreSeen = mix( shoreSeen, mix( uSkyLow, uSkyHigh, mix( $still.low$, 1.0, smoothstep( $still.from$, $still.to$, stillCloud ) ) ), stillPool );
  shoreMirror *= mix( 1.0, mix( $still.shallow$, 1.0, poolDeep ), stillPool );
#ifdef SHORE_FINE
  vec2 mirrorWay = shoreBounce.xz / max( shoreBounce.y, $mirror.steep$ );
  mirrorWay = vec2( mirrorWay.x * uMirrorFace.y - mirrorWay.y * uMirrorFace.x, dot( mirrorWay, uMirrorFace ) ) - uMirrorLean;
  vec4 mirrorFirst = textureLod( uMirror, shadeAt, $mirror.first$ );
  float mirrorHigh = mirrorFirst.b / max( mirrorFirst.a, 0.01 ) * $mirror.tallest$;
  vec4 mirrored = textureLod( uMirror, shadeAt + mirrorWay * mirrorHigh * uShadeArea.zw, $mirror.soft$ + mirrorHigh * $mirror.blur$ );
#else
  vec4 mirrored = textureLod( uMirror, shadeAt, $mirror.soft$ );
#endif
  vec3 mirrorStone = mix( uMirrorLow, uMirrorHigh, clamp( mirrored.r / max( mirrored.a, 0.01 ), 0.0, 1.0 ) );
  shoreSeen = mix( shoreSeen, mirrorStone, smoothstep( $mirror.from$, $mirror.to$, mirrored.a ) * $mirror.most$ * uShadeShown * ( 1.0 - sea ) );
}
totalEmissiveRadiance += shoreSeen * shoreMirror * shoreGloss * $sky.gain$ * mix( 1.0, shoreCast * shoreTouch, $shade.glow$ * mix( 1.0, $mirror.open$, stillPool ) );
`;

export function shoreGroundParts(): ShoreGroundParts {
  const sea: ShoreSeaParts = shoreSeaParts();
  return {
    vertexHead: VERTEX_HEAD,
    vertexBody: VERTEX_BODY,
    head: `${filledShader(HEAD, SHORE_GROUND_LOOK)}${sea.head}`,
    surface: `${filledShader(OPENING, SHORE_GROUND_LOOK)}${sea.line}${filledShader(SURFACE, SHORE_GROUND_LOOK)}${sea.surface}${filledShader(FINISH, SHORE_GROUND_LOOK)}`,
    rough: 'float roughnessFactor = groundRough;',
    normal: 'normal = normalize( normalMatrix * shoreNormal );',
    glow: filledShader(GLOW, SHORE_GROUND_LOOK),
    lights: filledShader(shadedLights(), SHORE_GROUND_LOOK),
    ambient: filledShader(AMBIENT, SHORE_GROUND_LOOK),
  };
}

export type ShoreGroundShader = Pick<WebGLProgramParametersWithUniforms, 'vertexShader' | 'fragmentShader'>;

const AMBIENT: string = `#include <lights_fragment_end>
reflectedLight.indirectDiffuse *= shoreTouch * mix( 1.0, shoreCast, $shade.sky$ );
reflectedLight.directDiffuse *= mix( 1.0, shoreTouch, $shade.touchLit$ );
float shoreSpark = $shore.glint$ * min( 1.0, $shore.calm$ / max( shoreBlaze, 0.01 ) );
reflectedLight.directSpecular *= shoreSpark / ( shoreSpark + shoreLuma( reflectedLight.directSpecular ) );
`;

const SUN: string = 'getDirectionalLightInfo( directionalLight, directLight );';

const SUNS: string = '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )';

const LAMPS = { from: '#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )', to: '#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )', read: 'getPointLightInfo( pointLight, geometryPosition, directLight );' } as const;

const SHADED: string = 'shoreBlaze += shoreLuma( directLight.color );\n\t\tdirectLight.color *= shoreCast;';

const APART: string = 'shoreFar += reflectedLight.directSpecular - shoreShine;\n\t\t\treflectedLight.directSpecular = shoreShine;';

function farAsSuns(lamps: string): string {
  return lamps
    .replaceAll(LAMPS.read, `${LAMPS.read}\n\t\tshoreShine = reflectedLight.directSpecular;\n\t\tif ( ${FAR_LIGHT.far} ) {\n\t\t\t${SHADED}\n\t\t}`)
    .replaceAll(DIRECT_CALL, `${DIRECT_CALL}\n\t\tif ( ${FAR_LIGHT.far} ) {\n\t\t\t${APART}\n\t\t}`);
}

export function shadedLights(chunk: string = ShaderChunk.lights_fragment_begin): string {
  const from: number = chunk.indexOf(LAMPS.from);
  const to: number = chunk.indexOf(LAMPS.to, from);
  if (from < 0 || to < 0) throw new Error('The lights chunk has no point lights to tell the far ones from the near ones');
  return `${chunk.slice(0, from)}float shoreBlaze = 0.0;\nvec3 shoreShine = vec3( 0.0 );\nvec3 shoreFar = vec3( 0.0 );\n${farAsSuns(chunk.slice(from, to))}${chunk.slice(to)}`
    .replace(SUN, `${SUN}\n\t\t${SHADED}`)
    .replace(SUNS, `reflectedLight.directSpecular = min( reflectedLight.directSpecular, vec3( $shore.lampGlint$ ) ) + shoreFar;\n${SUNS}`);
}

export function patchShoreGround(shader: ShoreGroundShader, parts: ShoreGroundParts): void {
  shader.vertexShader = shader.vertexShader
    .replace('void main() {', `${parts.vertexHead}\nvoid main() {`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${parts.vertexBody}`);
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', `${parts.head}\nvoid main() {`)
    .replace('#include <map_fragment>', parts.surface)
    .replace('#include <roughnessmap_fragment>', parts.rough)
    .replace('#include <normal_fragment_maps>', parts.normal)
    .replace('#include <emissivemap_fragment>', parts.glow)
    .replace('#include <lights_fragment_begin>', parts.lights)
    .replace('#include <lights_fragment_end>', parts.ambient);
}
