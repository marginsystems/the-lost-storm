import type { BufferGeometry, IUniform } from 'three';
import { Box3, Color, DoubleSide, Float32BufferAttribute, Mesh, NormalBlending, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import type { MarkerVeil, VeilFlow } from '../../sim/content/marker-types.ts';
import { PLACE_WELL, WELL_VERTEX, wellFragment } from './place-well.ts';
import { PORTAL_TRACERY } from './portal-tracery.ts';

export const PLACE_VEIL = {
  archSwirl: 1.6,
  archSpeed: 0.32,
  archBody: 0.86,
  archDeep: 0.06,
  archLift: 0.52,
  archRim: 0.42,
  archFloor: 0.34,
  archStreak: 0.44,
  archBase: 0.62,
  archGain: 0.25,
  archCap: 1.4,
  archFeather: 0.08,
  flat: 1e-6,
} as const;

const VERTEX: string = ['varying vec2 vUv;', 'void main() {', '  vUv = uv;', '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);', '}'].join('\n');

const NOISE: readonly string[] = [
  'float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
  'float noise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);',
  '  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }',
  'float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 7.3) * 0.3 + noise(p * 4.3 - 3.1) * 0.15; }',
];

const ARCH_FRAGMENT: string = [
  'uniform float uTime;',
  'uniform float uStrength;',
  'uniform float uFlow;',
  'uniform float uAspect;',
  'uniform vec3 uEdge;',
  'uniform vec3 uCore;',
  'varying vec2 vUv;',
  ...NOISE,
  PORTAL_TRACERY,
  'void main() {',
  '  float x = (vUv.x - 0.5) * 2.0;',
  '  float y = (1.0 - vUv.y) * uAspect * 2.0;',
  '  float spring = uAspect * 2.0 - 1.0;',
  '  float d = y > spring ? length(vec2(x, y - spring)) : abs(x);',
  `  float inside = 1.0 - smoothstep(1.0 - ${PLACE_VEIL.archFeather.toFixed(3)}, 1.0, d);`,
  `  float swirl = fbm(vec2(x * ${PLACE_VEIL.archSwirl.toFixed(3)}, y * 1.1 - uTime * ${PLACE_VEIL.archSpeed.toFixed(3)} * uFlow));`,
  '  float curl = fbm(vec2(x * 3.1 + swirl * 1.7, y * 2.2 - uTime * 0.5 * uFlow));',
  '  float rim = smoothstep(0.55, 0.97, d);',
  '  float floorLight = exp(-y * 1.1);',
  '  float level = clamp(uStrength, 0.0, 2.0);',
  `  vec3 body = mix(uEdge * ${PLACE_VEIL.archDeep.toFixed(3)}, uEdge * ${PLACE_VEIL.archLift.toFixed(3)}, swirl);`,
  `  vec3 colour = body + uCore * (rim * ${PLACE_VEIL.archRim.toFixed(3)} + floorLight * ${PLACE_VEIL.archFloor.toFixed(3)} + curl * curl * curl * ${PLACE_VEIL.archStreak.toFixed(3)});`,
  '  colour = tracery(colour, uCore, vec2(x, y - spring), uTime * uFlow);',
  `  float alpha = inside * clamp(${PLACE_VEIL.archBody.toFixed(3)} + 0.14 * rim, 0.0, 1.0) * clamp(level, 0.0, 1.0);`,
  `  gl_FragColor = vec4(colour * (${PLACE_VEIL.archBase.toFixed(3)} + ${PLACE_VEIL.archGain.toFixed(3)} * min(level, ${PLACE_VEIL.archCap.toFixed(3)})), alpha);`,
  '}',
].join('\n');

export interface VeilUniforms {
  readonly [name: string]: IUniform<Color | Vector3 | number>;
  readonly uTime: IUniform<number>;
  readonly uStrength: IUniform<number>;
  readonly uFlow: IUniform<number>;
  readonly uAspect: IUniform<number>;
  readonly uEdge: IUniform<Color>;
  readonly uCore: IUniform<Color>;
  readonly uStone: IUniform<Color>;
  readonly uLow: IUniform<Vector3>;
  readonly uSpan: IUniform<Vector3>;
}

export interface PlaceVeil {
  readonly material: ShaderMaterial;
  readonly uniforms: VeilUniforms;
}

function shareOf(value: number, least: number, length: number): number {
  return length < PLACE_VEIL.flat ? 0 : Math.min(1, Math.max(0, (value - least) / length));
}

export function veilUv(point: Vector3, box: Box3): readonly [number, number] {
  const size: Vector3 = box.getSize(new Vector3());
  return [shareOf(point.x, box.min.x, size.x), 1 - shareOf(point.y, box.min.y, size.y)];
}

export function fitVeil(geometry: BufferGeometry): void {
  const position = geometry.getAttribute('position');
  const box: Box3 = new Box3();
  const point: Vector3 = new Vector3();
  for (let index: number = 0; index < position.count; index += 1) box.expandByPoint(point.fromBufferAttribute(position, index));
  const uvs: number[] = [];
  for (let index: number = 0; index < position.count; index += 1) uvs.push(...veilUv(point.fromBufferAttribute(position, index), box));
  if (geometry.hasAttribute('uv')) {
    const worn = geometry.getAttribute('uv').array;
    if (worn.length === uvs.length && uvs.every((value: number, at: number): boolean => Math.fround(value) === worn[at])) return;
  }
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
}

export function veilAspect(box: Box3): number {
  const size: Vector3 = box.getSize(new Vector3());
  const across: number = Math.max(size.x, size.z);
  return across <= 0 ? 1 : size.y / across;
}

function flowSign(flow: VeilFlow): number {
  return flow === 'rise' ? 1 : -1;
}

export function createPlaceVeil(veil: MarkerVeil, box: Box3, stone: Color): PlaceVeil {
  const uniforms: VeilUniforms = {
    uTime: { value: 0 },
    uStrength: { value: 0 },
    uFlow: { value: flowSign(veil.flow) },
    uAspect: { value: veilAspect(box) },
    uEdge: { value: new Color(veil.edge) },
    uCore: { value: new Color(veil.core) },
    uStone: { value: stone.clone().multiplyScalar(PLACE_WELL.stone) },
    uLow: { value: box.isEmpty() ? new Vector3() : box.min.clone() },
    uSpan: { value: box.getSize(new Vector3()) },
  };
  const arch: boolean = veil.shape === 'arch';
  const material: ShaderMaterial = new ShaderMaterial({ vertexShader: arch ? VERTEX : WELL_VERTEX, fragmentShader: arch ? ARCH_FRAGMENT : wellFragment(NOISE), uniforms, transparent: arch, depthWrite: !arch, blending: NormalBlending, side: DoubleSide });
  return { material, uniforms };
}

export function archVeilKeeper(color: Color): Mesh<PlaneGeometry, ShaderMaterial> {
  const tint: string = `#${color.getHexString()}`;
  return new Mesh(new PlaneGeometry(1, 1), createPlaceVeil({ node: '', shape: 'arch', flow: 'rise', edge: tint, core: tint }, new Box3(), color).material);
}
