import type { Material } from 'three';
import { glsl } from './glsl.ts';
import type { ShaderSource } from './prop-surface.ts';
import { LIFT_SAMPLER } from './terrain-lift.ts';

export const LOOSE_BED = {
  materials: ['patch', 'moss'],
  height: 0.04,
  thinFrom: 0.1,
  thinTo: 0.66,
  ragged: 0.95,
  broadScale: 1.7,
  fineScale: 6.1,
  fineShare: 0.38,
  rim: 0.3,
  cover: 0.94,
  thinShade: 0.6,
  darkest: 0.7,
  lightest: 1.12,
  slopeReach: 0.5,
  dropFrom: 0.35,
  dropTo: 0.9,
  offset: -2,
} as const;

const VERTEX_HEAD: string = [...LIFT_SAMPLER, 'varying float vBedSpread;', 'mat4 bedPlace() {', '#ifdef USE_INSTANCING', '  return modelMatrix * instanceMatrix;', '#else', '  return modelMatrix;', '#endif', '}'].join('\n');

const VERTEX_NORMAL: string = [
  '#include <beginnormal_vertex>',
  'mat4 bedWorld = bedPlace();',
  'float bedSize = max( length( bedWorld[ 1 ].xyz ), 1e-4 );',
  'if ( uLiftOn > 0.5 ) {',
  '  vec2 bedOver = ( bedWorld * vec4( position, 1.0 ) ).xz;',
  `  float bedStep = ${glsl(LOOSE_BED.slopeReach)};`,
  '  vec2 bedTilt = vec2( liftOf( bedOver + vec2( bedStep, 0.0 ) ) - liftOf( bedOver - vec2( bedStep, 0.0 ) ), liftOf( bedOver + vec2( 0.0, bedStep ) ) - liftOf( bedOver - vec2( 0.0, bedStep ) ) ) / ( 2.0 * bedStep );',
  '  objectNormal = normalize( objectNormal + transpose( mat3( bedWorld ) ) * vec3( - bedTilt.x, 0.0, - bedTilt.y ) / bedSize );',
  '}',
].join('\n');

const VERTEX_PLACE: string = [
  '#include <begin_vertex>',
  `vBedSpread = clamp( position.y / ${glsl(LOOSE_BED.height)}, 0.0, 1.0 );`,
  'if ( uLiftOn > 0.5 ) {',
  '  float bedDrop = liftOf( ( bedWorld * vec4( transformed, 1.0 ) ).xz ) - liftOf( bedWorld[ 3 ].xz );',
  '  transformed.y += bedDrop / bedSize;',
  `  vBedSpread *= 1.0 - smoothstep( ${glsl(LOOSE_BED.dropFrom)}, ${glsl(LOOSE_BED.dropTo)}, abs( bedDrop ) );`,
  '}',
].join('\n');

const FRAGMENT_COVER: string = [
  `float bedGrain = mix( propNoise( vPropWorld.xz * ${glsl(LOOSE_BED.broadScale)} ), propNoise( vPropWorld.xz * ${glsl(LOOSE_BED.fineScale)} ), ${glsl(LOOSE_BED.fineShare)} );`,
  'float bedSpread = sqrt( max( vBedSpread, 0.0 ) );',
  `float bedCover = smoothstep( ${glsl(LOOSE_BED.thinFrom)}, ${glsl(LOOSE_BED.thinTo)}, bedSpread + ( bedGrain - 0.5 ) * ${glsl(LOOSE_BED.ragged)} ) * smoothstep( 0.0, ${glsl(LOOSE_BED.rim)}, bedSpread );`,
  `propContact = mix( ${glsl(LOOSE_BED.thinShade)}, 1.0, bedCover ) * mix( ${glsl(LOOSE_BED.darkest)}, ${glsl(LOOSE_BED.lightest)}, bedGrain );`,
  `diffuseColor.a *= bedCover * ${glsl(LOOSE_BED.cover)};`,
].join('\n');

const CONTACT_LINE: RegExp = /float propContact = [^\n]*;/;

const BED_MATERIALS: ReadonlySet<string> = new Set<string>(LOOSE_BED.materials);

export function isLooseBed(material: Material): boolean {
  return BED_MATERIALS.has(material.name);
}

export function patchLooseBed(shader: ShaderSource): void {
  shader.vertexShader = shader.vertexShader.replace('void main() {', `${VERTEX_HEAD}\nvoid main() {`).replace('#include <beginnormal_vertex>', VERTEX_NORMAL).replace('#include <begin_vertex>', VERTEX_PLACE);
  shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying float vBedSpread;\nvoid main() {').replace(CONTACT_LINE, (line: string): string => `${line}\n${FRAGMENT_COVER}`);
}

export function layLooseBed<T extends Material>(material: T): T {
  material.transparent = true;
  material.depthWrite = false;
  material.polygonOffset = true;
  material.polygonOffsetFactor = LOOSE_BED.offset;
  material.polygonOffsetUnits = LOOSE_BED.offset;
  return material;
}
