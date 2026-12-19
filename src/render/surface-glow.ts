import type { IUniform, MeshStandardMaterial, WebGLProgramParametersWithUniforms } from 'three';
import { Color } from 'three';
import type { SurfaceGlow } from '../../sim/content/types.ts';
import { patchGroundShader, wetGroundKey } from './wet-ground.ts';
import { glsl } from './glsl.ts';

export const SURFACE_GLOW = {
  crustDarken: 0.45,
  pulseDepth: 0.3,
  driftX: 0.6,
  driftZ: 0.8,
  warpScale: 0.45,
  warpReach: 0.95,
  warpShift: 5.3,
  gapWidth: 0.55,
  gapSoft: 0.6,
  rimReach: 0.35,
  rimShare: 0.45,
  riverScale: 0.32,
  riverSoft: 0.08,
  riverDrift: 0.5,
  crackBlur: 2,
  crackFrom: 0.55,
  crackTo: 0.9,
  wobble: 0.12,
  plateJitter: 0.38,
  leastGap: 0.01,
  widthScale: 0.35,
  widthShift: 13.7,
  widthLeast: 0.35,
  widthMost: 2.4,
  coreLeast: 0.2,
  riverLeast: 0.4,
  openFrom: 0.38,
  openTo: 0.62,
  plateCarry: 0.55,
  shimmerScale: 2.7,
  shimmerSpeed: 2.2,
  shimmerLeast: 0.55,
  coreReach: 1.1,
  riverCore: 0.3,
  shoreReach: 0.25,
  shoreKeep: 0.3,
  warmTo: 0.55,
  hotFrom: 0.6,
  deep: [0.55, 0.16, 0.08],
  hot: [1.0, 0.64, 0.26],
  hotLift: 1.05,
  poolFrom: 0.3,
} as const;

const MAPPED_LAVA = {
  warp: 0.16,
  advect: 0.42,
  foldScale: 0.77,
  foldDrift: 0.28,
  foldShift: 0.21,
  foldShare: 0.26,
  plateScale: 1.25,
  plateWarp: 1.15,
  plateDrift: 0.45,
  detailScale: 2.35,
  detailDrift: 0.18,
  seamFrom: 0.68,
  seamTo: 0.94,
  fineFrom: 0.74,
  fineTo: 0.96,
  fineShare: 0.56,
  openFrom: 0.66,
  openTo: 0.9,
  meltFrom: 0.28,
  meltTo: 0.68,
  hotFrom: 0.66,
  hotTo: 0.95,
  mapTintShare: 0.06,
  fineGlowShare: 0.04,
  peakLight: 0.3,
  crustShade: 0.14,
  liquidShade: 0.04,
  collarDarken: 0.42,
  shoreFrom: 0.03,
  shoreTo: 0.46,
  leastCover: 0.65,
  pulseDepth: 0.12,
  deepRgb: [0.68, 0.055, 0.008] as readonly [number, number, number],
  midRgb: [1.92, 0.36, 0.018] as readonly [number, number, number],
  hotRgb: [2.95, 1.62, 0.26] as readonly [number, number, number],
} as const;

export const GLOW_CLOCK: IUniform<number> = { value: 0 };

export function tickGlow(time: number): void {
  GLOW_CLOCK.value = time;
}

function glslColour(hex: string, strength: number, shift: readonly [number, number, number] = [1, 1, 1]): string {
  const colour: Color = new Color(hex);
  return `vec3( ${glsl(colour.r * strength * shift[0])}, ${glsl(colour.g * strength * shift[1])}, ${glsl(colour.b * strength * shift[2])} )`;
}

function glslHot(hex: string, strength: number): string {
  const colour: Color = new Color(hex);
  const [r, g, b] = SURFACE_GLOW.hot;
  const lift: number = strength * SURFACE_GLOW.hotLift;
  return `vec3( ${glsl(Math.max(colour.r, r) * lift)}, ${glsl(Math.max(colour.g, g) * lift)}, ${glsl(Math.max(colour.b, b) * lift)} )`;
}

export function glowKey(glow: SurfaceGlow | null): string {
  return glow === null ? '' : `:glow-${glow.lit}-${glow.color}-${glow.strength}-${glow.cover}-${glow.cracks}-${glow.scale}-${glow.flow}-${glow.pulse}`;
}

function mappedLavaFragment(glow: SurfaceGlow): string {
  const g = MAPPED_LAVA;
  const drift = SURFACE_GLOW;
  const pulse: string = glow.pulse === 0 ? '1.0' : `1.0 - ${glsl(g.pulseDepth)} * ( 0.5 + 0.5 * sin( uGlowTime * ${glsl(glow.pulse * Math.PI * 2)} + glowBend.x * 6.2832 ) )`;
  const coverage: number = g.leastCover + (1 - g.leastCover) * glow.cover;
  const s: number = glow.strength;
  return [
    `vec2 glowDrift = vec2( ${glsl(drift.driftX)}, ${glsl(drift.driftZ)} ) * uGlowTime * ${glsl(glow.flow)};`,
    `vec2 glowAt = vGroundXZ / ${glsl(glow.scale)};`,
    `vec2 glowBend = vec2( groundNoise( glowAt + glowDrift ), groundNoise( glowAt - glowDrift + ${glsl(drift.warpShift)} ) ) - 0.5;`,
    `vec3 glowSample = ${glslColour(glow.color, 1)};`,
    '#ifdef USE_MAP',
    `  vec2 glowFlowUv = vMapUv + glowBend * ${glsl(g.warp)} + glowDrift * ${glsl(g.advect)};`,
    `  vec2 glowFoldUv = vMapUv * ${glsl(g.foldScale)} + glowBend.yx * ${glsl(g.warp)} + glowDrift * ${glsl(g.foldDrift)} + ${glsl(g.foldShift)};`,
    `  glowSample = mix( texture2D( map, glowFlowUv ).rgb, texture2D( map, glowFoldUv ).rgb, ${glsl(g.foldShare)} );`,
    '#endif',
    'float glowLavaHeat = dot( glowSample, vec3( 0.2126, 0.7152, 0.0722 ) );',
    `vec2 glowPlateUv = glowAt * ${glsl(g.plateScale)} + glowBend * ${glsl(g.plateWarp)} - glowDrift * ${glsl(g.plateDrift)};`,
    'float glowCrustA = groundFbm( glowPlateUv );',
    `float glowCrustB = groundFbm( glowPlateUv * ${glsl(g.detailScale)} + vec2( 7.3, -4.1 ) + glowDrift * ${glsl(g.detailDrift)} );`,
    'float glowRidge = 1.0 - abs( glowCrustA * 2.0 - 1.0 );',
    `float glowSeam = smoothstep( ${glsl(g.seamFrom)}, ${glsl(g.seamTo)}, glowRidge );`,
    `float glowFineCrack = smoothstep( ${glsl(g.fineFrom)}, ${glsl(g.fineTo)}, 1.0 - abs( glowCrustB * 2.0 - 1.0 ) );`,
    `float glowOpenMagma = smoothstep( ${glsl(g.openFrom)}, ${glsl(g.openTo)}, glowCrustA * 0.55 + glowLavaHeat * 0.85 );`,
    `float glowMagma = clamp( max( max( glowSeam * 0.96, glowFineCrack * ${glsl(g.fineShare)} ), glowOpenMagma ) * ( 0.45 + 0.85 * smoothstep( 0.08, 0.48, glowLavaHeat ) ), 0.0, 1.0 );`,
    `float glowLiquid = smoothstep( ${glsl(g.meltFrom)}, ${glsl(g.meltTo)}, glowMagma );`,
    `float glowPeak = smoothstep( ${glsl(g.hotFrom)}, ${glsl(g.hotTo)}, glowMagma * ( 0.75 + 0.55 * glowLavaHeat ) );`,
    `float glowShore = smoothstep( ${glsl(g.shoreFrom)}, ${glsl(g.shoreTo)}, groundShare - groundCut );`,
    'float glowCollar = smoothstep( 0.0, 0.42, groundShare - groundCut ) * ( 1.0 - smoothstep( 0.35, 0.82, groundShare - groundCut ) );',
    `vec3 glowDeepCol = vec3( ${glsl(g.deepRgb[0] * s)}, ${glsl(g.deepRgb[1] * s)}, ${glsl(g.deepRgb[2] * s)} );`,
    `vec3 glowMidCol = vec3( ${glsl(g.midRgb[0] * s)}, ${glsl(g.midRgb[1] * s)}, ${glsl(g.midRgb[2] * s)} );`,
    `vec3 glowHotCol = vec3( ${glsl(g.hotRgb[0] * s)}, ${glsl(g.hotRgb[1] * s)}, ${glsl(g.hotRgb[2] * s)} );`,
    'vec3 glowRamp = mix( mix( glowDeepCol, glowMidCol, glowLiquid ), glowHotCol, glowPeak );',
    `vec3 glowColour = glowSample * ${glsl(s)} * ${glsl(g.mapTintShare)} * glowLiquid + glowRamp * ( ${glsl(g.fineGlowShare)} * glowFineCrack + ${glsl(1 - g.fineGlowShare)} * glowLiquid ) + glowHotCol * glowPeak * ${glsl(g.peakLight)};`,
    `diffuseColor.rgb *= mix( ${glsl(g.crustShade)} * mix( 1.0, ${glsl(g.collarDarken)}, glowCollar ), ${glsl(g.liquidShade)}, glowLiquid * glowShore );`,
    `totalEmissiveRadiance += glowColour * glowShore * ${glsl(coverage)} * ( ${pulse} );`,
  ].join('\n');
}

export const GLOW_HELPERS: string = [
  'vec2 glowHash( vec2 p ) { p = vec2( dot( p, vec2( 127.1, 311.7 ) ), dot( p, vec2( 269.5, 183.3 ) ) ); return fract( sin( p ) * 43758.5453 ); }',
  'float glowPlates( vec2 p, float wobble ) {',
  '  vec2 cell = floor( p );',
  '  vec2 inCell = fract( p );',
  '  float nearest = 8.0;',
  '  float second = 8.0;',
  '  for ( int j = -1; j <= 1; j ++ ) {',
  '    for ( int i = -1; i <= 1; i ++ ) {',
  '      vec2 offset = vec2( float( i ), float( j ) );',
  '      vec2 seed = glowHash( cell + offset );',
  `      vec2 point = offset + 0.5 + ${glsl(SURFACE_GLOW.plateJitter)} * sin( wobble + seed * 6.2832 ) - inCell;`,
  '      float gap = dot( point, point );',
  '      second = min( max( gap, nearest ), second );',
  '      nearest = min( gap, nearest );',
  '    }',
  '  }',
  '  return sqrt( second ) - sqrt( nearest );',
  '}',
].join('\n');

export function glowFragment(glow: SurfaceGlow): string {
  if (glow.lit === 'map') return mappedLavaFragment(glow);
  const g = SURFACE_GLOW;
  const width: number = Math.max(glow.cover * g.gapWidth, g.leastGap);
  const riverEdge: number = 1 - glow.cover;
  const least: number = glow.cover >= g.poolFrom ? g.widthLeast : 0;
  const pulse: string = glow.pulse > 0 ? `1.0 - ${glsl(g.pulseDepth)} * 0.5 * ( 1.0 + sin( uGlowTime * ${glsl(glow.pulse * Math.PI * 2)} + glowFirst * 6.2832 ) )` : '1.0';
  return [
    `vec2 glowDrift = vec2( ${glsl(g.driftX)}, ${glsl(g.driftZ)} ) * uGlowTime * ${glsl(glow.flow)};`,
    `vec2 glowAt = vGroundXZ / ${glsl(glow.scale)};`,
    `float glowFirst = groundFbm( glowAt * ${glsl(g.warpScale)} + glowDrift );`,
    `float glowSecond = groundFbm( glowAt * ${glsl(g.warpScale)} - glowDrift + ${glsl(g.warpShift)} );`,
    `vec2 glowWarped = glowAt + ( vec2( glowFirst, glowSecond ) - 0.5 ) * ${glsl(g.warpReach * 2)};`,
    `float glowEdge = glowPlates( glowWarped - glowDrift * ${glsl(g.plateCarry)}, uGlowTime * ${glsl(glow.flow * g.wobble * 10)} );`,
    `float glowOpen = smoothstep( ${glsl(g.openFrom)}, ${glsl(g.openTo)}, groundFbm( glowAt * ${glsl(g.widthScale)} + ${glsl(g.widthShift)} - glowDrift ) );`,
    `float glowWidth = ${glsl(width)} * mix( ${glsl(least)}, ${glsl(g.widthMost)}, glowOpen );`,
    `float glowGap = ( 1.0 - smoothstep( glowWidth * ${glsl(1 - g.gapSoft)}, glowWidth * ${glsl(1 + g.gapSoft)} + ${glsl(g.leastGap)}, glowEdge ) ) * mix( ${glsl(g.coreLeast)}, 1.0, glowOpen );`,
    `float glowRim = exp( - max( glowEdge - glowWidth, 0.0 ) / ${glsl(g.rimReach)} ) * ${glsl(g.rimShare)} * glowOpen;`,
    `float glowRiverField = groundFbm( glowAt * ${glsl(g.riverScale)} + glowDrift * ${glsl(g.riverDrift)} );`,
    `float glowRiver = smoothstep( ${glsl(riverEdge - g.riverSoft)}, ${glsl(riverEdge + g.riverSoft)}, glowRiverField );`,
    'float glowCrack = 1.0;',
    '#ifdef USE_MAP',
    `  glowCrack = 1.0 - smoothstep( ${glsl(g.crackFrom)}, ${glsl(g.crackTo)}, dot( texture2D( map, vMapUv, ${glsl(g.crackBlur)} ).rgb, vec3( 0.333 ) ) / max( dot( texture2D( map, vMapUv, ${glsl(g.crackBlur + 3)} ).rgb, vec3( 0.333 ) ), 0.02 ) );`,
    '#endif',
    `float glowShore = mix( ${glsl(g.shoreKeep)}, 1.0, smoothstep( 0.0, ${glsl(g.shoreReach)}, groundShare - groundCut ) );`,
    `float glowMolten = max( glowGap, glowRiver * mix( ${glsl(g.riverLeast)}, 1.0, glowFirst ) ) * glowShore;`,
    `float glowMask = glowMolten + ( 1.0 - glowMolten ) * glowRim * mix( 1.0, glowCrack, ${glsl(glow.cracks)} );`,
    `float glowShimmer = mix( ${glsl(g.shimmerLeast)}, 1.0, groundNoise( glowAt * ${glsl(g.shimmerScale)} - glowDrift * ${glsl(g.shimmerSpeed)} ) );`,
    `float glowCore = max( ( 1.0 - smoothstep( 0.0, glowWidth * ${glsl(g.coreReach)} + ${glsl(g.leastGap)}, glowEdge ) ) * glowOpen, smoothstep( ${glsl(riverEdge)}, ${glsl(riverEdge + g.riverCore)}, glowRiverField ) ) * glowMolten;`,
    'float glowHeat = clamp( glowMask * glowShimmer, 0.0, 1.0 );',
    `vec3 glowTint = mix( mix( ${glslColour(glow.color, glow.strength, g.deep)}, ${glslColour(glow.color, glow.strength)}, smoothstep( 0.0, ${glsl(g.warmTo)}, glowHeat ) ), ${glslHot(glow.color, glow.strength)}, smoothstep( ${glsl(g.hotFrom)}, 1.0, glowCore * glowShimmer ) );`,
    `diffuseColor.rgb *= mix( 1.0, ${glsl(g.crustDarken)}, glowMolten );`,
    `totalEmissiveRadiance += glowTint * glowMask * ( ${pulse} );`,
  ].join('\n');
}

export function patchGlowShader(shader: Pick<WebGLProgramParametersWithUniforms, 'fragmentShader' | 'uniforms'>, glow: SurfaceGlow): void {
  shader.uniforms['uGlowTime'] = GLOW_CLOCK;
  shader.fragmentShader = shader.fragmentShader.replace('void main() {', `uniform float uGlowTime;\n${GLOW_HELPERS}\nvoid main() {`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${glowFragment(glow)}`);
}

export function glowingGround(material: MeshStandardMaterial, wet: number, glow: SurfaceGlow | null): void {
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms): void => {
    patchGroundShader(shader, wet);
    if (glow !== null) patchGlowShader(shader, glow);
  };
  material.customProgramCacheKey = (): string => `${wetGroundKey(wet)}${glowKey(glow)}`;
}
