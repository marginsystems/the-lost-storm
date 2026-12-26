import type { BufferGeometry, IUniform, MeshStandardMaterial, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';
import { Float32BufferAttribute } from 'three';
import type { SurfaceDef } from '../../sim/content/types.ts';
import { glsl } from './glsl.ts';
import { FILM_EDGE, FILM_HEAD, FILM_PLACE, FILM_SHINE, FILM_TILT, FILM_UNIFORMS, FILM_VERTEX, GROUND_FILM, liesAsFilm } from './ground-film.ts';
import { patchZoneLightMaterial } from './zone-light-bake.ts';
import { patchRainShader } from './rain-coat.ts';
import { GLOW_CLOCK } from './surface-glow.ts';

export const GROUND_PATCH = {
  attribute: 'patchShare',
  rays: 48,
  programKey: 'ground-patch',
  colourAnchor: '#include <color_fragment>',
  lightAnchor: '#include <lights_physical_fragment>',
  reflectAnchor: '#include <lights_fragment_end>',
  centre: 1e-4,
  parallel: 1e-9,
  touch: 1e-6,
  coarseScale: 2.7,
  coarseShift: 3.7,
  coarseShare: 0.6,
  fineScale: 11,
  wetCoarseShare: 0.85,
  grain: 0.25,
  grainGain: 1.2,
  grainMiddle: 0.5,
  noiseFrom: 0.2,
  noiseTo: 0.8,
  cutLow: 0.02,
  cutHigh: 0.62,
  wetCutHigh: 0.5,
  fadeIn: 0.09,
  fadeOut: 0.14,
  unseen: 0.02,
  sharpCut: 0.5,
  wetCover: 0.74,
  wetFlatten: 0.9,
  sky: 0.085,
  skyLeast: 0.3,
  skyScale: 0.9,
  skyFrom: 0.3,
  skyTo: 0.7,
  skyRim: 0.2,
  skyRimFrom: 0.5,
  skySharp: 0.5,
} as const;

export interface PatchUniforms {
  readonly uPatchCoverage: IUniform<number>;
}

export const PATCH_UNIFORMS: PatchUniforms = { uPatchCoverage: { value: 1 } };

export function setPatchSamples(samples: number): void {
  PATCH_UNIFORMS.uPatchCoverage.value = samples > 0 ? 1 : 0;
}

export interface FlatPoint {
  readonly x: number;
  readonly z: number;
}

type Edge = readonly [FlatPoint, FlatPoint];

interface Spread {
  readonly x: number;
  readonly z: number;
}

function reachAlong(edges: readonly Edge[], dirX: number, dirZ: number, least: number): number {
  let reach: number = least;
  for (const [a, b] of edges) {
    const dx: number = b.x - a.x;
    const dz: number = b.z - a.z;
    const across: number = dirX * dz - dirZ * dx;
    if (Math.abs(across) < GROUND_PATCH.parallel) continue;
    const along: number = (a.x * dirZ - a.z * dirX) / across;
    if (along < -GROUND_PATCH.touch || along > 1 + GROUND_PATCH.touch) continue;
    reach = Math.max(reach, (a.x * dz - a.z * dx) / across);
  }
  return reach;
}

function spreadOf(edges: readonly Edge[]): Spread {
  const sum: { x: number; z: number; acrossX: number; acrossZ: number } = { x: 0, z: 0, acrossX: 0, acrossZ: 0 };
  for (let step: number = 0; step < GROUND_PATCH.rays; step += 1) {
    const angle: number = step / GROUND_PATCH.rays * Math.PI * 2;
    const dirX: number = Math.cos(angle);
    const dirZ: number = Math.sin(angle);
    const reach: number = reachAlong(edges, dirX, dirZ, 0);
    sum.x += reach * dirX * dirX;
    sum.z += reach * dirZ * dirZ;
    sum.acrossX += dirX * dirX;
    sum.acrossZ += dirZ * dirZ;
  }
  return { x: Math.max(GROUND_PATCH.centre, sum.x / sum.acrossX), z: Math.max(GROUND_PATCH.centre, sum.z / sum.acrossZ) };
}

export interface PatchForm {
  readonly shares: readonly number[];
  readonly places: readonly number[];
}

export function patchForm(points: readonly FlatPoint[], corners: readonly number[]): PatchForm {
  const xs: readonly number[] = points.map((point: FlatPoint): number => point.x);
  const zs: readonly number[] = points.map((point: FlatPoint): number => point.z);
  const midX: number = (Math.min(...xs) + Math.max(...xs)) / 2;
  const midZ: number = (Math.min(...zs) + Math.max(...zs)) / 2;
  const centred: readonly FlatPoint[] = points.map((point: FlatPoint): FlatPoint => ({ x: point.x - midX, z: point.z - midZ }));
  const edges: Edge[] = [];
  for (let start: number = 0; start + 2 < corners.length; start += 3) {
    const triangle: readonly FlatPoint[] = corners.slice(start, start + 3).flatMap((corner: number): FlatPoint[] => centred.slice(corner, corner + 1));
    triangle.forEach((from: FlatPoint, index: number): void => {
      const to: FlatPoint | undefined = triangle[(index + 1) % triangle.length];
      if (to !== undefined) edges.push([from, to]);
    });
  }
  const shares: readonly number[] = centred.map((point: FlatPoint): number => {
    const length: number = Math.hypot(point.x, point.z);
    if (length < GROUND_PATCH.centre) return 1;
    return 1 - length / reachAlong(edges, point.x / length, point.z / length, length);
  });
  const spread: Spread = spreadOf(edges);
  return { shares, places: centred.flatMap((point: FlatPoint): number[] => [point.x / spread.x, point.z / spread.z]) };
}

export function withPatchShares(geometry: BufferGeometry): void {
  if (geometry.hasAttribute(GROUND_PATCH.attribute)) return;
  const position = geometry.getAttribute('position');
  const points: FlatPoint[] = Array.from({ length: position.count }, (_: unknown, index: number): FlatPoint => ({ x: position.getX(index), z: position.getZ(index) }));
  const index = geometry.getIndex();
  const corners: number[] = Array.from({ length: index?.count ?? position.count }, (_: unknown, at: number): number => index?.getX(at) ?? at);
  const form: PatchForm = patchForm(points, corners);
  geometry.setAttribute(GROUND_PATCH.attribute, new Float32BufferAttribute([...form.shares], 1));
  geometry.setAttribute(GROUND_FILM.place, new Float32BufferAttribute([...form.places], 2));
}

export function patchGloss(def: Pick<SurfaceDef, 'roughness'>): number {
  return Math.min(1, Math.max(0, 1 - def.roughness));
}

const FRAGMENT_HEAD: string = [
  'varying float vPatchShare;',
  'uniform float uPatchCoverage;',
  'uniform float uPatchGloss;',
  'float patchNoise( vec2 p ) { return propNoise( p ) * 0.62 + propNoise( p * 2.13 + 17.1 ) * 0.38; }',
].join('\n');

const EDGE: string = [
  `float patchBreak = mix( patchNoise( vPropWorld.xz * ${glsl(GROUND_PATCH.fineScale)} ), patchNoise( vPropWorld.xz * ${glsl(GROUND_PATCH.coarseScale)} + ${glsl(GROUND_PATCH.coarseShift)} ), mix( ${glsl(GROUND_PATCH.coarseShare)}, ${glsl(GROUND_PATCH.wetCoarseShare)}, uPatchGloss ) );`,
  '#ifdef USE_MAP',
  `patchBreak -= clamp( dot( propTexel.rgb, vec3( ${glsl(GROUND_PATCH.grainGain)} ) ) - ${glsl(GROUND_PATCH.grainMiddle)}, -${glsl(GROUND_PATCH.grainMiddle)}, ${glsl(GROUND_PATCH.grainMiddle)} ) * ${glsl(GROUND_PATCH.grain)} * ( 1.0 - uPatchGloss );`,
  '#endif',
  `float patchCut = mix( ${glsl(GROUND_PATCH.cutLow)}, mix( ${glsl(GROUND_PATCH.cutHigh)}, ${glsl(GROUND_PATCH.wetCutHigh)}, uPatchGloss ), smoothstep( ${glsl(GROUND_PATCH.noiseFrom)}, ${glsl(GROUND_PATCH.noiseTo)}, patchBreak ) );`,
  `float patchCover = smoothstep( patchCut - ${glsl(GROUND_PATCH.fadeIn)}, patchCut + ${glsl(GROUND_PATCH.fadeOut)}, vPatchShare );`,
  `if ( patchCover <= mix( ${glsl(GROUND_PATCH.sharpCut)}, ${glsl(GROUND_PATCH.unseen)}, uPatchCoverage ) ) discard;`,
  `diffuseColor.a = mix( 1.0, patchCover * mix( 1.0, ${glsl(GROUND_PATCH.wetCover)}, uPatchGloss ), uPatchCoverage );`,
].join('\n');

const FINISH: string = [
  'roughnessFactor = mix( roughnessFactor, 1.0 - uPatchGloss, uPatchGloss );',
  `normal = normalize( mix( normal, ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz, uPatchGloss * ${glsl(GROUND_PATCH.wetFlatten)} ) );`,
].join('\n');

const REFLECT: string = [
  '#if NUM_HEMI_LIGHTS > 0',
  `float patchSky = mix( ${glsl(GROUND_PATCH.skyLeast)}, 1.0, smoothstep( ${glsl(GROUND_PATCH.skyFrom)}, ${glsl(GROUND_PATCH.skyTo)}, patchNoise( vPropWorld.xz * ${glsl(GROUND_PATCH.skyScale)} ) ) );`,
  `patchSky *= mix( ${glsl(GROUND_PATCH.skyRim)}, 1.0, smoothstep( ${glsl(GROUND_PATCH.skyRimFrom)}, 1.0, patchCover ) ) * mix( ${glsl(GROUND_PATCH.skySharp)}, 1.0, uPatchCoverage );`,
  `reflectedLight.indirectSpecular += hemisphereLights[ 0 ].skyColor * uPatchGloss * uPatchGloss * ${glsl(GROUND_PATCH.sky)} * patchSky;`,
  '#endif',
].join('\n');

export interface PatchShader {
  vertexShader: string;
  fragmentShader: string;
  readonly uniforms: Record<string, IUniform>;
}

export function patchGroundPatchShader(shader: PatchShader, gloss: number): void {
  const film: boolean = liesAsFilm(gloss);
  Object.assign(shader.uniforms, PATCH_UNIFORMS, { uPatchGloss: { value: gloss } }, film ? FILM_UNIFORMS : {});
  shader.vertexShader = shader.vertexShader.replace('void main() {', `attribute float ${GROUND_PATCH.attribute};\nvarying float vPatchShare;\n${film ? `${FILM_VERTEX}\n` : ''}void main() {\n  vPatchShare = ${GROUND_PATCH.attribute};${film ? `\n  ${FILM_PLACE}` : ''}`);
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', `${FRAGMENT_HEAD}\n${film ? `${FILM_HEAD}\n` : ''}void main() {`)
    .replace(GROUND_PATCH.colourAnchor, `${GROUND_PATCH.colourAnchor}\n${film ? FILM_EDGE : EDGE}`)
    .replace(GROUND_PATCH.lightAnchor, `${FINISH}\n${film ? `${FILM_TILT}\n` : ''}${GROUND_PATCH.lightAnchor}`);
  shader.fragmentShader = film
    ? shader.fragmentShader.replace(GROUND_FILM.shineAnchor, `${FILM_SHINE}\n${GROUND_FILM.shineAnchor}`)
    : shader.fragmentShader.replace(GROUND_PATCH.reflectAnchor, `${GROUND_PATCH.reflectAnchor}\n${REFLECT}`);
}

export function groundPatchMaterial(material: MeshStandardMaterial, def: Pick<SurfaceDef, 'roughness'>): MeshStandardMaterial {
  const previous: MeshStandardMaterial['onBeforeCompile'] = material.onBeforeCompile.bind(material);
  const gloss: number = patchGloss(def);
  const film: boolean = liesAsFilm(gloss);
  const key: string = `${material.customProgramCacheKey()}|${GROUND_PATCH.programKey}${film ? `-${GROUND_FILM.key}` : ''}`;
  material.alphaToCoverage = !film;
  material.transparent = film;
  material.depthWrite = !film;
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer): void => {
    previous(shader, renderer);
    patchGroundPatchShader(shader, gloss);
    if (film) patchRainShader(shader, 'film', 1, GLOW_CLOCK);
  };
  material.customProgramCacheKey = (): string => key;
  return patchZoneLightMaterial(material);
}
