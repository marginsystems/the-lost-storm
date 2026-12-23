import { filledShader } from './glsl.ts';

export const SHORE_SEA_LOOK = {
  line: { at: -0.6, sway: 5.2, ragged: 1.5, lag: 0.55 },
  swash: { rate: 0.105, low: -2.4, high: 2.7, second: 0.72, upTo: 0.3, downFrom: 0.36, wet: 0.1, reach: 3.6, reachSoft: 2.2 },
  foam: { fray: 0.22, edge: 0.62, thin: 0.05, lace: 0.42, laceScale: 0.23, fineScale: 0.71, fade: 5.2, white: 0.62 },
  swell: { length: 0.92, rate: 0.62, warp: 5.2, second: 1.71, secondRate: 0.94, depthFrom: 0.8, depthTo: 7, lean: 0.3, sharp: 3, chop: 0.34, chopDrift: 0.045 },
  crest: { laceFrom: 0.5, laceTo: 0.84, from: 0.72, to: 0.98, near: 2.4, far: 13, glow: 0.55 },
  water: { film: 0.6, shallow: 0.35, deepFrom: 0.5, deepTo: 6.5, rough: 0.3 },
  rain: { cell: 1.25, ring: 0.24 },
  mist: { from: -26, to: -13 },
} as const;

const HEAD: string = `
uniform vec3 uSeaDeep;
uniform vec3 uSeaCrest;
uniform vec3 uSeaFoam;
float seaRun( float age ) {
  return smoothstep( 0.0, $swash.upTo$, age ) * ( 1.0 - smoothstep( $swash.downFrom$, 1.0, age ) );
}
float seaVein( float n ) { return 1.0 - abs( n * 2.0 - 1.0 ); }
`;

const SURFACE: string = `
float seaAt = inland - $line.at$ - ( wide.r - 0.5 ) * $line.sway$ - ( mid.g - 0.5 ) * $line.ragged$;
float seaTurn = uShoreTime * $swash.rate$ + wide.g * $line.lag$;
float seaAge = fract( seaTurn );
float seaFront = mix( $swash.low$, $swash.high$, seaRun( seaAge ) );
float seaNext = fract( seaTurn + 0.5 );
seaFront = max( seaFront, mix( $swash.low$, $swash.high$ * $swash.second$, seaRun( seaNext ) ) );
float seaFilm = seaFront - seaAt + ( fine.g - 0.5 ) * 0.5;
float sea = smoothstep( 0.0, $swash.wet$, seaFilm );
float seaOut = max( 0.0, - seaAt );
vec2 seaFlow = vec2( uShoreTime * 0.021, - uShoreTime * $swell.chopDrift$ );
vec4 chopA = vec4( 0.5 );
vec4 chopB = vec4( 0.5 );
if ( seaFilm > - 1.0 ) {
  chopA = textureLod( uShoreNoise, shoreTurned * $foam.laceScale$ + seaFlow, 0.0 );
  chopB = textureLod( uShoreNoise, shoreAt * $foam.fineScale$ - seaFlow.yx * 1.7, 0.0 );
}
float seaTold = smoothstep( $swell.depthFrom$, $swell.depthTo$, seaOut );
float seaPhase = inland * $swell.length$ - uShoreTime * $swell.rate$ + ( wide.r + mid.r * 0.35 ) * $swell.warp$;
float seaPhaseB = ( inland * 0.94 + shoreAt.x * 0.34 ) * $swell.length$ * $swell.second$ - uShoreTime * $swell.secondRate$ + wide.g * $swell.warp$;
float seaWave = pow( 0.5 + 0.5 * sin( seaPhase ), $swell.sharp$ );
float seaWaveB = pow( 0.5 + 0.5 * sin( seaPhaseB ), $swell.sharp$ );
vec2 seaLean = vec2( 0.0, cos( seaPhase ) * ( 0.35 + seaWave ) ) * $swell.lean$ * seaTold + vec2( 0.34, 0.94 ) * cos( seaPhaseB ) * ( 0.35 + seaWaveB ) * $swell.lean$ * 0.5 * seaTold;
seaLean += ( ( chopA.ba + chopB.ba ) - 1.0 ) * $swell.chop$ * ( 0.4 + 0.6 * seaTold );
#ifdef SHORE_FINE
if ( sea > 0.5 ) seaLean += ( shoreRing( shoreAt * $rain.cell$, uShoreTime * 0.9 ) + shoreRing( shoreTurned * $rain.cell$ * 1.31, uShoreTime * 1.02 + 0.4 ) ) * $rain.ring$;
#endif
float seaVeins = seaVein( chopA.r + ( chopB.r - 0.5 ) * $foam.fray$ );
float seaEdge = smoothstep( 0.0, $foam.thin$, seaFilm ) * ( 1.0 - smoothstep( $foam.thin$, $foam.edge$, seaFilm + ( chopB.g - 0.5 ) * 0.5 ) );
float seaLace = smoothstep( 1.0 - $foam.lace$ * 0.5, 1.0, seaVeins ) * ( 1.0 - smoothstep( 0.6, $foam.fade$, seaFilm ) ) * ( 1.0 - 0.6 * seaAge );
float seaBreak = smoothstep( $crest.from$, $crest.to$, max( seaWave, seaWaveB * 0.9 ) * ( 0.8 + chopA.g * 0.35 ) ) * smoothstep( $crest.near$ - 1.6, $crest.near$, seaOut ) * ( 1.0 - smoothstep( $crest.near$ + 2.0, $crest.far$, seaOut ) );
float seaFoam = clamp( max( max( seaEdge, seaLace ), seaBreak * smoothstep( $crest.laceFrom$, $crest.laceTo$, seaVeins * ( 0.7 + 0.6 * chopB.g ) ) ), 0.0, 1.0 ) * sea;
float seaDepth = smoothstep( $water.deepFrom$, $water.deepTo$, seaOut );
vec3 seaBody = mix( ground * mix( $water.film$, $water.shallow$, smoothstep( 0.0, 2.5, seaFilm ) ), uSeaDeep, seaDepth );
seaBody += uSeaCrest * max( seaWave, seaWaveB * 0.7 ) * seaTold * $crest.glow$;
ground = mix( ground, seaBody, sea );
ground = mix( ground, uSeaFoam, seaFoam * $foam.white$ );
float seaWet = ( 1.0 - smoothstep( $swash.reach$ - $swash.reachSoft$, $swash.reach$, seaAt ) );
groundRough = mix( groundRough, groundRough * 0.55, seaWet );
groundRough = mix( mix( groundRough, $water.rough$, sea ), 0.85, seaFoam );
lean = mix( lean * ( 1.0 - 0.45 * seaWet ), seaLean, sea );
pool = max( pool * ( 1.0 - sea ), sea * ( 1.0 - seaFoam ) );
damp = max( damp, seaWet * 0.9 );
float seaMist = smoothstep( $mist.from$, $mist.to$, inland + ( wide.g - 0.5 ) * 5.0 );
`;

export interface ShoreSeaParts {
  readonly head: string;
  readonly surface: string;
}

export function shoreSeaParts(): ShoreSeaParts {
  return { head: filledShader(HEAD, SHORE_SEA_LOOK), surface: filledShader(SURFACE, SHORE_SEA_LOOK) };
}
