import { filledShader } from './glsl.ts';
import { RUIN_TIDE } from './ruin-tide.ts';

export const SHORE_SEA_LOOK = {
  line: { at: -0.6, sway: 5.2, ragged: 1.5, lag: 0.55 },
  swash: { rate: 0.105, low: -2.4, high: 2.7, second: 0.72, upTo: 0.3, downFrom: 0.36, wet: 0.1, reach: 3.6, reachSoft: 2.2, grain: 0.5, gloss: 0.55, smooth: 0.45, damp: 0.9, dark: 0.6 },
  foam: { fray: 0.22, edge: 0.62, thin: 0.05, lace: 0.17, laceLow: 0.3, laceScale: 0.23, fineScale: 0.71, fadeFrom: 0.6, fade: 5.2, ageing: 0.6, edgeFray: 0.5, drift: 0.021, fineDrift: 1.7, margin: 1, rough: 0.85, white: 0.68, hollow: 0.55 },
  swell: { length: 0.92, rate: 0.62, warp: 5.2, second: 1.71, secondRate: 0.94, depthFrom: 0.8, depthTo: 7, lean: 0.3, sharp: 3, chop: 0.34, chopDrift: 0.045, nearChop: 0.45, chopTo: 2.6, fray: 0.35, slack: 0.35, along: 0.94, across: 0.34, secondLean: 0.5 },
  crest: { coarse: 0.6, fine: 0.4, open: 0.96, openBy: 0.46, solid: 1.06, solidBy: 0.24, from: 0.72, to: 0.98, near: 2.4, nearSoft: 1.6, fadeFrom: 4.4, far: 13, second: 0.9, base: 0.8, fray: 0.35, glow: 0.55, secondGlow: 0.7 },
  rocks: { wide: 3.7, from: 0.08, to: 0.72, uneven: 1, unevenFrom: 0.15, slack: 0.72, open: 1, openBy: 0.66, solid: 1.12, solidBy: 0.42, froth: 0.6, vein: 0.4, shade: 0.45, dark: 0.6 },
  ruins: { from: 0, to: 0.62, most: 0.5, footFrom: -0.1, footTo: 0.7 },
  water: { film: 0.8, shallow: 0.5, shallowTo: 4, clear: 0.42, clearTo: 5, deepFrom: 0.5, deepTo: 6.5, rough: 0.3 },
  rain: { cell: 1.25, ring: 0.24, rate: 0.9, secondCell: 1.31, secondRate: 1.02, secondLag: 0.4 },
  mist: { from: -26, to: -13, sway: 5 },
} as const;

export const SHORE_SOLID_FROM: number = SHORE_SEA_LOOK.mist.to + SHORE_SEA_LOOK.mist.sway / 2;

const HEAD: string = `
uniform vec3 uSeaDeep;
uniform vec3 uSeaCrest;
uniform vec3 uSeaFoam;
uniform vec4 uRuinAt[ ${RUIN_TIDE.most} ];
uniform float uRuinWide[ ${RUIN_TIDE.most} ];
uniform float uRuinShown;
float seaRun( float age ) {
  return smoothstep( 0.0, $swash.upTo$, age ) * ( 1.0 - smoothstep( $swash.downFrom$, 1.0, age ) );
}
float seaVein( float n ) { return 1.0 - abs( n * 2.0 - 1.0 ); }
`;

const LINE: string = `
float seaAt = inland - $line.at$ - ( wide.r - 0.5 ) * $line.sway$ - ( mid.g - 0.5 ) * $line.ragged$;
bool seaBed = seaAt > - $water.deepTo$;
`;

const SURFACE: string = `
float sea = 0.0;
float seaMist = 1.0;
if ( seaAt < $swash.reach$ ) {
  float seaTurn = uShoreTime * $swash.rate$ + wide.g * $line.lag$;
  float seaAge = fract( seaTurn );
  float seaFront = mix( $swash.low$, $swash.high$, seaRun( seaAge ) );
  float seaNext = fract( seaTurn + 0.5 );
  seaFront = max( seaFront, mix( $swash.low$, $swash.high$ * $swash.second$, seaRun( seaNext ) ) );
  float seaFilm = seaFront - seaAt + ( fine.g - 0.5 ) * $swash.grain$;
  sea = smoothstep( 0.0, $swash.wet$, seaFilm );
  float seaOut = max( 0.0, - seaAt );
  vec2 seaFlow = vec2( uShoreTime * $foam.drift$, - uShoreTime * $swell.chopDrift$ );
  vec4 chopA = vec4( 0.5 );
  vec4 chopB = vec4( 0.5 );
  if ( seaFilm > - $foam.margin$ ) {
    chopA = textureLod( uShoreNoise, shoreTurned * $foam.laceScale$ + seaFlow, 0.0 );
    chopB = textureLod( uShoreNoise, shoreAt * $foam.fineScale$ - seaFlow.yx * $foam.fineDrift$, 0.0 );
  }
  float seaTold = smoothstep( $swell.depthFrom$, $swell.depthTo$, seaOut );
  float seaPhase = inland * $swell.length$ - uShoreTime * $swell.rate$ + ( wide.r + mid.r * $swell.fray$ ) * $swell.warp$;
  float seaPhaseB = ( inland * $swell.along$ + shoreAt.x * $swell.across$ ) * $swell.length$ * $swell.second$ - uShoreTime * $swell.secondRate$ + wide.g * $swell.warp$;
  float seaWave = pow( 0.5 + 0.5 * sin( seaPhase ), $swell.sharp$ );
  float seaWaveB = pow( 0.5 + 0.5 * sin( seaPhaseB ), $swell.sharp$ );
  vec2 seaLean = vec2( 0.0, cos( seaPhase ) * ( $swell.slack$ + seaWave ) ) * $swell.lean$ * seaTold + vec2( $swell.across$, $swell.along$ ) * cos( seaPhaseB ) * ( $swell.slack$ + seaWaveB ) * $swell.lean$ * $swell.secondLean$ * seaTold;
  seaLean += ( ( chopA.ba + chopB.ba ) - 1.0 ) * $swell.chop$ * mix( $swell.nearChop$, 1.0, smoothstep( 0.0, $swell.chopTo$, seaOut ) );
#ifdef SHORE_FINE
  if ( sea > 0.5 ) seaLean += ( shoreRing( shoreAt * $rain.cell$, uShoreTime * $rain.rate$ ) + shoreRing( shoreTurned * $rain.cell$ * $rain.secondCell$, uShoreTime * $rain.secondRate$ + $rain.secondLag$ ) ) * $rain.ring$;
#endif
  float seaVeins = seaVein( chopA.r + ( chopB.r - 0.5 ) * $foam.fray$ );
  float seaEdge = smoothstep( 0.0, $foam.thin$, seaFilm ) * ( 1.0 - smoothstep( $foam.thin$, $foam.edge$, seaFilm + ( chopB.g - 0.5 ) * $foam.edgeFray$ ) );
  float seaFroth = seaVein( chopB.r ) * $crest.coarse$ + seaVein( chopB.g ) * $crest.fine$;
  float seaLace = smoothstep( 1.0 - $foam.lace$, 1.0, seaVeins ) * mix( $foam.laceLow$, 1.0, seaFroth ) * ( 1.0 - smoothstep( $foam.fadeFrom$, $foam.fade$, seaFilm ) ) * ( 1.0 - $foam.ageing$ * seaAge );
  float seaBreak = smoothstep( $crest.from$, $crest.to$, max( seaWave, seaWaveB * $crest.second$ ) * ( $crest.base$ + chopA.g * $crest.fray$ ) ) * smoothstep( $crest.near$ - $crest.nearSoft$, $crest.near$, seaOut ) * ( 1.0 - smoothstep( $crest.fadeFrom$, $crest.far$, seaOut ) );
  float seaTorn = seaBreak * smoothstep( $crest.open$ - $crest.openBy$ * seaBreak, $crest.solid$ - $crest.solidBy$ * seaBreak, seaFroth );
  float seaFoam = clamp( max( max( seaEdge, seaLace ), seaTorn ), 0.0, 1.0 ) * sea;
  float seaFoot = 1.0 - shoreTouch;
  float seaRound = seaFoot;
#ifdef SHORE_FINE
  if ( sea > 0.0 ) seaRound = textureLod( uShade, shadeAt, $rocks.wide$ ).g * uShadeShown;
#endif
  if ( uRuinShown > 0.0 && sea > 0.0 ) {
    float ruinGap = $ruins.to$ + $ruins.footTo$;
    for ( int i = 0; i < ${RUIN_TIDE.most}; i ++ ) {
      vec2 ruinAway = shoreAt - uRuinAt[ i ].xy;
      vec2 ruinHalf = uRuinAt[ i ].zw;
      float ruinAlong = clamp( dot( ruinAway, ruinHalf ) / max( dot( ruinHalf, ruinHalf ), 0.0001 ), -1.0, 1.0 );
      ruinGap = min( ruinGap, length( ruinAway - ruinHalf * ruinAlong ) - uRuinWide[ i ] );
    }
    seaRound = max( seaRound, ( 1.0 - smoothstep( $ruins.from$, $ruins.to$, ruinGap ) ) * $ruins.most$ * uRuinShown );
    seaFoot = max( seaFoot, ( 1.0 - smoothstep( $ruins.footFrom$, $ruins.footTo$, ruinGap ) ) * uRuinShown );
  }
  float seaSpread = smoothstep( $rocks.from$, $rocks.to$, seaRound + ( mid.r - 0.5 ) * $rocks.uneven$ * smoothstep( 0.0, $rocks.unevenFrom$, seaRound ) ) * mix( $rocks.slack$, 1.0, seaWave );
  float seaCollar = seaSpread * smoothstep( $rocks.open$ - $rocks.openBy$ * seaSpread, $rocks.solid$ - $rocks.solidBy$ * seaSpread, seaFroth * $rocks.froth$ + seaVeins * $rocks.vein$ );
  seaFoam = max( seaFoam, seaCollar * sea );
  shoreTouch = mix( shoreTouch, 1.0, sea );
  shoreCast = mix( shoreCast, 1.0, sea * $rocks.shade$ );
  float seaDepth = smoothstep( $water.deepFrom$, $water.deepTo$, seaOut );
  float seaWet = ( 1.0 - smoothstep( $swash.reach$ - $swash.reachSoft$, $swash.reach$, seaAt ) );
  ground *= mix( 1.0, $swash.dark$, seaWet * $swash.damp$ * ( 1.0 - damp ) * ( 1.0 - sea ) );
  vec3 seaBody = mix( ground * mix( $water.film$, $water.shallow$, smoothstep( 0.0, $water.shallowTo$, seaFilm ) ), uSeaDeep, seaDepth );
  seaBody += uSeaCrest * max( seaWave, seaWaveB * $crest.secondGlow$ ) * seaTold * $crest.glow$;
  ground = mix( ground, seaBody * ( 1.0 - $rocks.dark$ * seaFoot ), sea );
  ground = mix( ground, uSeaFoam * mix( $foam.hollow$, 1.0, seaFroth ), seaFoam * $foam.white$ );
  groundRough = mix( groundRough, groundRough * $swash.gloss$, seaWet );
  groundRough = mix( mix( groundRough, $water.rough$, sea ), $foam.rough$, seaFoam );
  lean = mix( lean * ( 1.0 - $swash.smooth$ * seaWet ), seaLean, sea );
  pool = max( pool * ( 1.0 - sea ), sea * ( 1.0 - seaFoam ) * mix( $water.clear$, 1.0, smoothstep( 0.0, $water.clearTo$, seaOut ) ) );
  damp = max( damp, seaWet * $swash.damp$ );
  seaMist = smoothstep( $mist.from$, $mist.to$, inland + ( wide.g - 0.5 ) * $mist.sway$ );
}
`;

export interface ShoreSeaParts {
  readonly head: string;
  readonly line: string;
  readonly surface: string;
}

export function shoreSeaParts(): ShoreSeaParts {
  return { head: filledShader(HEAD, SHORE_SEA_LOOK), line: filledShader(LINE, SHORE_SEA_LOOK), surface: filledShader(SURFACE, SHORE_SEA_LOOK) };
}
