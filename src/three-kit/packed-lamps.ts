import type { Color, IUniform, Material, PointLight, Vector3, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';
import { ShaderChunk } from 'three';
import { isBright, LIT_LAMPS } from './lit-lamps-first.ts';

const LISTED: string = 'uniform PointLight pointLights[ NUM_POINT_LIGHTS ];';
const DEFINE: string = 'PACKED_LAMPS';
const ROWS: string = 'lampRows';

export const PACKED_LAMPS = {
  define: DEFINE,
  rows: ROWS,
  most: 64,
  end: -1,
  marked: 'lampAt.w < 0.0',
  listed: LISTED,
  declared: `${LISTED}\n\t#ifdef ${DEFINE}\n\tuniform vec4 ${ROWS}[ 2 * NUM_POINT_LIGHTS ];\n\t#endif`,
  read: `#ifdef ${DEFINE}
		vec4 lampGlow = ${ROWS}[ 2 * i ];
		vec4 lampAt = ${ROWS}[ 2 * i + 1 ];
		if ( lampGlow.w < 0.0 ) break;
		pointLight.position = lampAt.xyz;
		pointLight.color = lampGlow.rgb;
		pointLight.distance = abs( lampAt.w );
		pointLight.decay = lampGlow.w;
		#else
		${LIT_LAMPS.stop}
		#endif`,
} as const;

interface SentLamp {
  readonly position: Vector3;
  readonly color: Color;
  readonly distance: number;
  readonly decay: number;
}

export interface LampRows extends IUniform<Float32Array> {
  readonly needsUpdate: boolean;
}

export interface LampShader {
  fragmentShader: string;
  readonly uniforms: Record<string, IUniform>;
}

const ROW: number = 4;
const LAMP: number = 2 * ROW;
const rows: Float32Array = new Float32Array((2 * PACKED_LAMPS.most + 1) * ROW);
const views: Float32Array[] = Array.from({ length: 2 * PACKED_LAMPS.most + 2 }, (_: unknown, count: number): Float32Array => rows.subarray(0, count * ROW));

function carries(lamp: object, name: string, flag: string): boolean {
  const part: unknown = Reflect.get(lamp, name);
  return typeof part === 'object' && part !== null && Reflect.get(part, flag) === true;
}

function isSentLamp(lamp: unknown): lamp is SentLamp {
  if (typeof lamp !== 'object' || lamp === null) return false;
  return carries(lamp, 'position', 'isVector3') && carries(lamp, 'color', 'isColor') && typeof Reflect.get(lamp, 'distance') === 'number' && typeof Reflect.get(lamp, 'decay') === 'number';
}

export type MarkedLamp = Pick<PointLight, 'color' | 'intensity' | 'distance' | 'decay'>;

let marked: MarkedLamp | null = null;

export function markLamp(lamp: MarkedLamp | null): void {
  marked = lamp;
}

function isMarked({ color, distance, decay }: SentLamp): boolean {
  if (marked === null || distance !== marked.distance || decay !== marked.decay) return false;
  const { color: own, intensity }: MarkedLamp = marked;
  return color.r === own.r * intensity && color.g === own.g * intensity && color.b === own.b * intensity;
}

export function packedRows(lamps: unknown): Float32Array {
  const all: readonly unknown[] = Array.isArray(lamps) ? lamps : [];
  let lit: number = 0;
  for (const lamp of all) {
    if (lit === PACKED_LAMPS.most || !isSentLamp(lamp) || !isBright(lamp.color)) break;
    const { position, color, distance, decay }: SentLamp = lamp;
    const at: number = lit * LAMP;
    rows[at] = color.r;
    rows[at + 1] = color.g;
    rows[at + 2] = color.b;
    rows[at + 3] = decay;
    rows[at + 4] = position.x;
    rows[at + 5] = position.y;
    rows[at + 6] = position.z;
    rows[at + 7] = isMarked(lamp) ? -distance : distance;
    lit += 1;
  }
  if (lit === all.length && lit > 0) return views[2 * lit] ?? rows;
  const end: number = lit * LAMP;
  rows.fill(0, end, end + ROW - 1);
  rows[end + ROW - 1] = PACKED_LAMPS.end;
  return views[2 * lit + 1] ?? rows;
}

function rowsOf(lamps: IUniform<unknown>): LampRows {
  return {
    get value(): Float32Array {
      return packedRows(lamps.value);
    },
    get needsUpdate(): boolean {
      return Reflect.get(lamps, 'needsUpdate') !== false;
    },
  };
}

export function packLamps(shader: LampShader): void {
  const lamps: IUniform<unknown> | undefined = shader.uniforms['pointLights'];
  if (lamps === undefined || shader.uniforms[ROWS] !== undefined) return;
  shader.uniforms[ROWS] = rowsOf(lamps);
  shader.fragmentShader = `#define ${DEFINE}\n${shader.fragmentShader}`;
}

const packed: WeakSet<Material> = new WeakSet<Material>();

export function withPackedLamps<M extends Material>(material: M): M {
  if (packed.has(material)) return material;
  packed.add(material);
  const previous: Material['onBeforeCompile'] = material.onBeforeCompile.bind(material);
  const key: string = material.customProgramCacheKey();
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer): void => {
    previous(shader, renderer);
    packLamps(shader);
  };
  material.customProgramCacheKey = (): string => key;
  return material;
}

export function declareRows(chunk: string): string {
  if (chunk.includes(PACKED_LAMPS.declared)) return chunk;
  if (!chunk.includes(LISTED)) throw new Error('The lights chunk declares no list of lamps to pack');
  return chunk.replace(LISTED, PACKED_LAMPS.declared);
}

export function readRows(chunk: string): string {
  if (chunk.includes(PACKED_LAMPS.read)) return chunk;
  if (!chunk.includes(LIT_LAMPS.stop)) throw new Error('Stop the lamp loop at the first dark lamp before it reads packed ones');
  return chunk.replace(LIT_LAMPS.stop, PACKED_LAMPS.read);
}

export function installPackedLamps(): void {
  ShaderChunk.lights_pars_begin = declareRows(ShaderChunk.lights_pars_begin);
  ShaderChunk.lights_fragment_begin = readRows(ShaderChunk.lights_fragment_begin);
}
