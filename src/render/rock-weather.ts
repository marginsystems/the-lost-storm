import type { IUniform, MeshStandardMaterial, Texture, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';
import { filledShader } from './glsl.ts';

export const ROCK_WEATHER = {
  tone: { wide: 0.11, mid: 0.45, wideShift: 0.37, midShift: 0.11, dark: 0.75, light: 1.35, wideSlope: 0.7, midSlope: 0.5 },
  layer: { scale: 0.3, along: 0.035, shift: 0.2, tilt: 0.22, bend: 0.5, slope: 0.3, yield: 0.75, dark: 0.72, light: 1.2, seam: 0.035, seamDark: 0.45 },
  crack: { across: 0.22, down: 0.06, bend: 0.1, wide: 0.03, from: 0.35, to: 0.55, dark: 0.6, slope: 0.12, runFrom: 0.48, runTo: 0.66 },
  rain: { from: 0.55, to: 0.75, dark: 0.62, gloss: 0.7, rough: 0.46 },
  foot: { high: 0.25, soft: 0.35, ragged: 0.9, dark: 0.55, whole: 2 },
  moss: { from: 0.66, to: 0.84, ragged: 0.7, amount: 0.72, least: 0.35, gain: 9, rough: 0.95 },
  lichen: { from: 0.72, to: 0.82, wideFrom: 0.45, wideTo: 0.6, amount: 0.35 },
} as const;

export const ROCK_FINE = 'ROCK_FINE';

const ANCHOR: string = '#include <clearcoat_normal_fragment_begin>';

const HEAD: string = `
uniform sampler2D uRockNoise;
uniform float uRockFoot;
vec3 rockSlope( vec4 x, vec4 y, vec4 z, vec3 share ) {
  vec2 acrossX = x.ba * 2.0 - 1.0;
  vec2 acrossY = y.ba * 2.0 - 1.0;
  vec2 acrossZ = z.ba * 2.0 - 1.0;
  return vec3( acrossY.x * share.y + acrossZ.x * share.z, acrossX.y * share.x + acrossZ.y * share.z, acrossX.x * share.x + acrossY.y * share.y );
}
`;

const WEATHER: string = `
vec2 rockShift = vec2( $tone.wideShift$, 0.0 );
vec4 rockWideX = texture2D( uRockNoise, vPropWorld.zy * $tone.wide$ + rockShift );
vec4 rockWideY = texture2D( uRockNoise, vPropWorld.xz * $tone.wide$ + rockShift );
vec4 rockWideZ = texture2D( uRockNoise, vPropWorld.xy * $tone.wide$ + rockShift );
vec2 rockWide = rockWideX.rg * propW.x + rockWideY.rg * propW.y + rockWideZ.rg * propW.z;
vec3 rockLean = rockSlope( rockWideX, rockWideY, rockWideZ, propW ) * $tone.wideSlope$;
#ifdef ROCK_FINE
vec2 rockMidShift = vec2( $tone.midShift$, 0.0 );
vec4 rockMidX = texture2D( uRockNoise, vPropWorld.zy * $tone.mid$ + rockMidShift );
vec4 rockMidY = texture2D( uRockNoise, vPropWorld.xz * $tone.mid$ + rockMidShift );
vec4 rockMidZ = texture2D( uRockNoise, vPropWorld.xy * $tone.mid$ + rockMidShift );
vec2 rockMid = rockMidX.rg * propW.x + rockMidY.rg * propW.y + rockMidZ.rg * propW.z;
rockLean += rockSlope( rockMidX, rockMidY, rockMidZ, propW ) * $tone.midSlope$;
#else
vec2 rockMid = rockWide.yx;
#endif
float rockSide = 1.0 - propTop;
vec4 rockLayer = texture2D( uRockNoise, vec2( ( vPropWorld.x - vPropWorld.z ) * $layer.along$ + $layer.shift$, ( vPropWorld.y + vPropWorld.x * $layer.tilt$ + ( rockWide.y - 0.5 ) * $layer.bend$ ) * $layer.scale$ ) );
vec4 rockRun = texture2D( uRockNoise, vec2( ( vPropWorld.x + vPropWorld.z ) * $crack.across$ + ( rockMid.x - 0.5 ) * $crack.bend$, vPropWorld.y * $crack.down$ ) );
float rockRuns = smoothstep( $crack.runFrom$, $crack.runTo$, rockWide.x );
rockLean += rockSide * ( vec3( 0.0, rockLayer.a * 2.0 - 1.0, 0.0 ) * $layer.slope$ * ( 1.0 - $layer.yield$ * rockRuns ) + vec3( 1.0, 0.0, 1.0 ) * ( rockRun.b * 2.0 - 1.0 ) * $crack.slope$ * rockRuns );
vec3 rockN = inverseTransformDirection( normal, viewMatrix );
rockN = normalize( rockN - ( rockLean - rockN * dot( rockLean, rockN ) ) );
normal = normalize( mix( ( viewMatrix * vec4( rockN, 0.0 ) ).xyz, normal, propPuddle ) );

float rockSeam = ( 1.0 - smoothstep( 0.0, $layer.seam$, abs( rockLayer.g - 0.5 ) ) ) * rockSide;
float rockCrack = ( 1.0 - smoothstep( 0.0, $crack.wide$, abs( rockRun.r - 0.5 ) ) ) * smoothstep( $crack.from$, $crack.to$, rockWide.y ) * rockSide;
float rockRain = smoothstep( $rain.from$, $rain.to$, rockRun.g ) * rockSide;
float rockFoot = 1.0 - smoothstep( $foot.high$, $foot.high$ + $foot.soft$, propAbove / uRockFoot + ( rockWide.x - 0.5 ) * $foot.ragged$ );
float rockMoss = smoothstep( $moss.from$, $moss.to$, rockN.y * 0.55 + rockWide.y * 0.45 + ( rockMid.y - 0.5 ) * $moss.ragged$ ) * ( 1.0 - rockFoot ) * $moss.amount$;
float rockLichen = smoothstep( $lichen.from$, $lichen.to$, rockMid.y ) * smoothstep( $lichen.wideFrom$, $lichen.wideTo$, rockWide.x ) * ( 1.0 - rockMoss ) * ( 1.0 - rockFoot ) * $lichen.amount$;
float rockLuma = dot( diffuseColor.rgb, vec3( 0.3, 0.59, 0.11 ) );
diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.043, 0.053, 0.027 ) * ( $moss.least$ + rockLuma * $moss.gain$ ), rockMoss );
diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.19, 0.2, 0.17 ), rockLichen );
diffuseColor.rgb *= mix( $tone.dark$, $tone.light$, rockMid.x * 0.55 + rockWide.y * 0.45 ) * mix( 1.0, mix( $layer.dark$, $layer.light$, rockLayer.r ), rockSide );
diffuseColor.rgb *= ( 1.0 - $crack.dark$ * rockCrack ) * ( 1.0 - $layer.seamDark$ * rockSeam ) * mix( 1.0, $rain.dark$, rockRain ) * mix( 1.0, $foot.dark$, rockFoot );
roughnessFactor = mix( mix( roughnessFactor, $rain.rough$, max( rockRain * $rain.gloss$, rockFoot ) ), $moss.rough$, rockMoss );
`;

export const ROCK_HEAD: string = filledShader(HEAD, ROCK_WEATHER);
export const ROCK_SURFACE: string = filledShader(WEATHER, ROCK_WEATHER);

export function footShare(height: number): number {
  return Math.min(1, height / ROCK_WEATHER.foot.whole);
}

export function patchRock(shader: Pick<WebGLProgramParametersWithUniforms, 'fragmentShader' | 'uniforms'>, noise: IUniform<Texture>, height: number): void {
  shader.uniforms['uRockNoise'] = noise;
  shader.uniforms['uRockFoot'] = { value: footShare(height) };
  shader.fragmentShader = shader.fragmentShader.replace('void main() {', `${ROCK_HEAD}\nvoid main() {`).replace(ANCHOR, `${ROCK_SURFACE}\n${ANCHOR}`);
}

export function setRockFine(material: MeshStandardMaterial, fine: boolean): void {
  const { [ROCK_FINE]: had, ...rest }: Record<string, unknown> = material.defines ?? {};
  if ((had !== undefined) === fine) return;
  material.defines = fine ? { ...rest, [ROCK_FINE]: '' } : rest;
  material.needsUpdate = true;
}

export function weatheredRock(material: MeshStandardMaterial, noise: Texture, fine: boolean, height: number): MeshStandardMaterial {
  const before: MeshStandardMaterial['onBeforeCompile'] = material.onBeforeCompile.bind(material);
  const key: string = material.customProgramCacheKey();
  const uniform: IUniform<Texture> = { value: noise };
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer): void => {
    before(shader, renderer);
    patchRock(shader, uniform, height);
  };
  material.customProgramCacheKey = (): string => `${key}|rock`;
  setRockFine(material, fine);
  return material;
}
