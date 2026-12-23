import type { BufferGeometry } from 'three';
import { Float32BufferAttribute, Vector3 } from 'three';
import { glsl } from './glsl.ts';

interface CarvingTuning {
  readonly key: string;
  readonly weld: number;
  readonly turn: number;
  readonly boxFaces: number;
  readonly lip: number;
  readonly lipLight: number;
  readonly plainLight: number;
  readonly square: number;
  readonly emblem: number;
  readonly emblemLong: number;
  readonly emblemWide: number;
  readonly letter: number;
  readonly letterFill: number;
  readonly letterTall: number;
  readonly studSize: number;
  readonly stroke: number;
  readonly soft: number;
  readonly strokeLight: number;
  readonly haloLight: number;
  readonly halo: number;
  readonly edge: number;
  readonly wearScale: number;
  readonly wearLeast: number;
  readonly cut: number;
}

export const PLACE_CARVING: CarvingTuning = {
  key: 'carved',
  weld: 1000,
  turn: 10,
  boxFaces: 6,
  lip: 0.018,
  lipLight: 0.12,
  plainLight: 0.7,
  square: 1.6,
  emblem: 0.085,
  emblemLong: 0.68,
  emblemWide: 0.6,
  letter: 0.115,
  letterFill: 0.34,
  letterTall: 0.58,
  studSize: 0.32,
  stroke: 0.011,
  soft: 0.006,
  strokeLight: 1.5,
  haloLight: 0.3,
  halo: 0.03,
  edge: 0.014,
  wearScale: 17,
  wearLeast: 0.4,
  cut: 0.5,
};

interface CarvedFace {
  readonly corners: number[];
  readonly normal: Vector3;
}

function rootOf(parents: number[], at: number): number {
  let root: number = at;
  for (let up: number | undefined = parents[root]; up !== undefined && up !== root; up = parents[root]) root = up;
  parents[at] = root;
  return root;
}

function rounded(point: Vector3, scale: number): string {
  return `${Math.round(point.x * scale)},${Math.round(point.y * scale)},${Math.round(point.z * scale)}`;
}

function longAxis(points: readonly Vector3[], normal: Vector3): Vector3 {
  const best: Vector3 = new Vector3();
  let area: number = 0;
  for (let first: number = 0; first + 2 < points.length; first += 3) {
    const edges: Vector3[] = [0, 1, 2].map((side: number): Vector3 => {
      const from: Vector3 = points[first + side] ?? best;
      const to: Vector3 = points[first + ((side + 1) % 3)] ?? best;
      return new Vector3().subVectors(to, from);
    }).toSorted((a: Vector3, b: Vector3): number => b.lengthSq() - a.lengthSq());
    const [longest, leg] = edges;
    if (longest === undefined || leg === undefined) continue;
    const size: number = new Vector3().crossVectors(longest, leg).length();
    if (size <= area) continue;
    area = size;
    best.copy(leg);
  }
  return best.projectOnPlane(normal).normalize();
}

function facesOf(position: { readonly count: number }, points: readonly Vector3[], normals: readonly Vector3[], order: readonly number[]): Map<number, CarvedFace[]> {
  const parents: number[] = Array.from({ length: position.count }, (_: unknown, at: number): number => at);
  const join = (a: number, b: number): void => {
    parents[rootOf(parents, a)] = rootOf(parents, b);
  };
  const welded: Map<string, number> = new Map<string, number>();
  points.forEach((point: Vector3, at: number): void => {
    const key: string = rounded(point, PLACE_CARVING.weld);
    const twin: number | undefined = welded.get(key);
    if (twin === undefined) welded.set(key, at);
    else join(at, twin);
  });
  order.forEach((at: number, place: number): void => {
    const first: number | undefined = order[place - (place % 3)];
    if (first !== undefined) join(at, first);
  });
  const pieces: Map<number, Map<string, CarvedFace>> = new Map<number, Map<string, CarvedFace>>();
  for (const at of order) {
    const root: number = rootOf(parents, at);
    const normal: Vector3 | undefined = normals[at];
    if (normal === undefined) continue;
    const faces: Map<string, CarvedFace> = pieces.get(root) ?? new Map<string, CarvedFace>();
    pieces.set(root, faces);
    const key: string = rounded(normal, PLACE_CARVING.turn);
    const face: CarvedFace = faces.get(key) ?? { corners: [], normal };
    faces.set(key, face);
    face.corners.push(at);
  }
  return new Map<number, CarvedFace[]>([...pieces].map(([root, faces]: [number, Map<string, CarvedFace>]): [number, CarvedFace[]] => [root, [...faces.values()]]));
}

export function layCarving(geometry: BufferGeometry, scale: number): void {
  if (geometry.hasAttribute('carving') || !geometry.hasAttribute('position') || !geometry.hasAttribute('normal')) return;
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const points: Vector3[] = Array.from({ length: position.count }, (_: unknown, at: number): Vector3 => new Vector3().fromBufferAttribute(position, at).multiplyScalar(scale));
  const normals: Vector3[] = Array.from({ length: normal.count }, (_: unknown, at: number): Vector3 => new Vector3().fromBufferAttribute(normal, at).normalize());
  const index = geometry.index;
  const order: number[] = index === null ? points.map((_: Vector3, at: number): number => at) : Array.from({ length: index.count }, (_: unknown, at: number): number => index.getX(at));
  const carving: Float32Array = new Float32Array(position.count * 4);
  const seeds: Float32Array = new Float32Array(position.count);
  let piece: number = 0;
  for (const faces of facesOf(position, points, normals, order).values()) {
    piece += 1;
    for (const face of faces) {
      const held: Vector3[] = face.corners.map((at: number): Vector3 => points[at] ?? new Vector3());
      const along: Vector3 = longAxis(held, face.normal);
      const across: Vector3 = new Vector3().crossVectors(face.normal, along);
      const us: number[] = held.map((point: Vector3): number => point.dot(along));
      const vs: number[] = held.map((point: Vector3): number => point.dot(across));
      const halfU: number = (Math.max(...us) - Math.min(...us)) / 2;
      const halfV: number = (Math.max(...vs) - Math.min(...vs)) / 2;
      const midU: number = Math.min(...us) + halfU;
      const midV: number = Math.min(...vs) + halfV;
      const plain: boolean = faces.length > PLACE_CARVING.boxFaces;
      const tall: boolean = halfV > halfU;
      face.corners.forEach((at: number, corner: number): void => {
        const u: number = (us[corner] ?? midU) - midU;
        const v: number = (vs[corner] ?? midV) - midV;
        carving.set(plain ? [0, 0, 0, 0] : tall ? [v, u, halfV, halfU] : [u, v, halfU, halfV], at * 4);
        seeds[at] = piece;
      });
    }
  }
  geometry.setAttribute('carving', new Float32BufferAttribute(carving, 4));
  geometry.setAttribute('carvingSeed', new Float32BufferAttribute(seeds, 1));
}

const CARVED: string = [
  'varying vec4 vCarving;',
  'varying float vCarvingSeed;',
  'float carvedChance( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }',
  'float carvedWear( vec2 p ) { vec2 i = floor( p ); vec2 f = fract( p ); vec2 u = f * f * ( 3.0 - 2.0 * f ); return mix( mix( carvedChance( i ), carvedChance( i + vec2( 1.0, 0.0 ) ), u.x ), mix( carvedChance( i + vec2( 0.0, 1.0 ) ), carvedChance( i + vec2( 1.0, 1.0 ) ), u.x ), u.y ); }',
  'float carvedLine( vec2 p, vec2 a, vec2 b ) { vec2 way = b - a; return length( p - a - way * clamp( dot( p - a, way ) / max( dot( way, way ), 0.000001 ), 0.0, 1.0 ) ); }',
  'float carvedEmblem( vec2 p, vec2 size ) {',
  `  vec2 q = abs( p ); vec2 tip = size * vec2( ${glsl(PLACE_CARVING.emblemLong)}, ${glsl(PLACE_CARVING.emblemWide)} );`,
  '  return min( carvedLine( q, vec2( 0.0 ), tip ), carvedLine( q, vec2( tip.x, 0.0 ), tip ) );',
  '}',
  'float carvedLetters( vec2 p, vec2 size, float seed ) {',
  `  float count = max( floor( size.x * 2.0 / ${glsl(PLACE_CARVING.letter)} + 0.5 ), 1.0 );`,
  '  float wide = size.x * 2.0 / count;',
  '  float index = floor( ( p.x + size.x ) / wide );',
  '  vec2 q = vec2( p.x + size.x - ( index + 0.5 ) * wide, p.y );',
  '  float kind = carvedChance( vec2( index * 1.7 + 0.3, seed * 0.37 + 0.11 ) );',
  `  vec2 reach = vec2( wide * ${glsl(PLACE_CARVING.letterFill)}, size.y * ${glsl(PLACE_CARVING.letterTall)} );`,
  '  if ( kind < 0.3 ) return carvedLine( q, vec2( - reach.x, 0.0 ), vec2( reach.x, 0.0 ) );',
  '  if ( kind < 0.55 ) return min( carvedLine( q, - reach, reach ), carvedLine( q, vec2( reach.x, - reach.y ), reach ) );',
  '  if ( kind < 0.8 ) return min( carvedLine( q, vec2( - reach.x, 0.0 ), vec2( reach.x, reach.y ) ), carvedLine( q, vec2( - reach.x, 0.0 ), vec2( reach.x, - reach.y ) ) );',
  '  return min( carvedLine( q, vec2( 0.0, - reach.y ), vec2( 0.0, reach.y ) ), carvedLine( q, vec2( 0.0 ), vec2( reach.x, 0.0 ) ) );',
  '}',
  'vec2 carvedLight( vec4 carving, float seed ) {',
  '  vec2 size = carving.zw;',
  `  if ( size.x <= 0.0 ) return vec2( ${glsl(PLACE_CARVING.plainLight)}, 0.0 );`,
  `  if ( size.y < ${glsl(PLACE_CARVING.lip)} ) return vec2( ${glsl(PLACE_CARVING.lipLight)}, 0.0 );`,
  `  bool even = size.x < size.y * ${glsl(PLACE_CARVING.square)};`,
  '  float away;',
  `  if ( even && size.y > ${glsl(PLACE_CARVING.emblem)} ) away = carvedEmblem( carving.xy, size );`,
  `  else if ( even ) away = max( length( carving.xy ) - size.y * ${glsl(PLACE_CARVING.studSize)}, 0.0 );`,
  '  else away = carvedLetters( carving.xy, size, seed );',
  `  float soft = max( fwidth( away ), ${glsl(PLACE_CARVING.soft)} );`,
  `  float stroke = 1.0 - smoothstep( ${glsl(PLACE_CARVING.stroke)}, ${glsl(PLACE_CARVING.stroke)} + soft, away );`,
  `  float wear = mix( ${glsl(PLACE_CARVING.wearLeast)}, 1.0, smoothstep( 0.25, 0.6, carvedWear( carving.xy * ${glsl(PLACE_CARVING.wearScale)} + seed * 5.3 ) ) );`,
  '  vec2 inset = size - abs( carving.xy );',
  `  float inside = smoothstep( 0.0, ${glsl(PLACE_CARVING.edge)}, min( inset.x, inset.y ) );`,
  `  return vec2( ( stroke * wear * ${glsl(PLACE_CARVING.strokeLight)} + exp( - away / ${glsl(PLACE_CARVING.halo)} ) * ${glsl(PLACE_CARVING.haloLight)} ) * inside, stroke );`,
  '}',
].join('\n');

export interface ShaderText {
  vertexShader: string;
  fragmentShader: string;
}

export interface GlowEdit {
  readonly key: string;
  readonly apply: (shader: ShaderText) => void;
}

export const CARVED_GLOW: GlowEdit = {
  key: PLACE_CARVING.key,
  apply: (shader: ShaderText): void => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 carving;\nattribute float carvingSeed;\nvarying vec4 vCarving;\nvarying float vCarvingSeed;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCarving = carving;\nvCarvingSeed = carvingSeed;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${CARVED}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nvec2 carvedHere = carvedLight( vCarving, vCarvingSeed );\ndiffuseColor.rgb *= 1.0 - carvedHere.y * ${glsl(PLACE_CARVING.cut)};`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= carvedHere.x;');
  },
};
