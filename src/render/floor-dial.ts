import looks from '../../data/floor-dials.json' with { type: 'json' };
import type { IUniform, MeshStandardMaterial, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';
import { BufferAttribute, BufferGeometry, Color, Mesh, Vector2, Vector3, Vector4 } from 'three';
import type { FloorDial } from '../../sim/content/floor-dials.ts';
import { readFloorDials } from '../../sim/content/floor-dials.ts';
import type { Content, SurfaceDef, ZoneDef } from '../../sim/content/types.ts';
import type { DialNumeral, DialStroke } from './floor-dial-shader.ts';
import { DIAL, dialBody, dialHead, dialNormal, dialStrokes } from './floor-dial-shader.ts';
import { glsl } from './glsl.ts';
import { skipRainMirror } from './rain-mirror.ts';
import { surfaceMaterial } from './surfaces.ts';
import { wetGround } from './wet-ground.ts';
import { patchZoneBounceMaterial } from './zone-bounce.ts';
import { patchZoneLightMaterial } from './zone-light-bake.ts';

interface FloorDialTuning {
  readonly lift: number;
  readonly order: number;
  readonly key: string;
}

export const FLOOR_DIAL: FloorDialTuning = { lift: 0.018, order: 1.2, key: 'storm-dial' };

const DIALS: ReadonlyMap<string, FloorDial> = readFloorDials(looks);

export interface FloorDialView {
  readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  dispose(): void;
}

export function floorDialOf(zoneId: string): FloorDial | null {
  return DIALS.get(zoneId) ?? null;
}

export function dialUp(turnDegrees: number): Vector2 {
  const turn: number = (turnDegrees * Math.PI) / 180;
  return new Vector2(-Math.sin(turn), -Math.cos(turn));
}

export function dialHands(hour: number, minute: number): Vector4 {
  const short: number = (hour / 12) * Math.PI * 2;
  const long: number = (minute / 60) * Math.PI * 2;
  return new Vector4(Math.sin(short), Math.cos(short), Math.sin(long), Math.cos(long));
}

function dialUniforms(dial: FloorDial): Record<string, IUniform> {
  const { strokes, numerals } = dialStrokes();
  return {
    uDialPlace: { value: new Vector3(dial.x, dial.z, dial.radius) },
    uDialUp: { value: dialUp(dial.turnDegrees) },
    uDialHands: { value: dialHands(dial.hour, dial.minute) },
    uDialMetal: { value: new Color(dial.metal) },
    uDialPatina: { value: new Color(dial.patina) },
    uDialLost: { value: dial.lost },
    uDialStrokes: { value: strokes.map((stroke: DialStroke): Vector4 => new Vector4(stroke.fromX, stroke.fromY, stroke.toX, stroke.toY)) },
    uDialNumerals: { value: numerals.map((numeral: DialNumeral): Vector2 => new Vector2(numeral.start, numeral.count)) },
  };
}

export function patchDialShader(shader: Pick<WebGLProgramParametersWithUniforms, 'fragmentShader'>): void {
  const metal: string = '#include <metalnessmap_fragment>';
  const glow: string = '#include <emissivemap_fragment>';
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', `${dialHead()}\nvoid main() {`)
    .replace(metal, `${dialBody()}\n${metal}\nmetalnessFactor = mix( metalnessFactor, ${glsl(DIAL.metalness)}, dialInlay );`)
    .replace(glow, `${dialNormal()}\n${glow}`);
}

function dialMaterial(def: SurfaceDef, dial: FloorDial, wet: number): MeshStandardMaterial {
  const material: MeshStandardMaterial = surfaceMaterial(def, 'overlay', wet).clone();
  material.name = `dial:${dial.id}`;
  wetGround(material, wet);
  const wetShader: MeshStandardMaterial['onBeforeCompile'] = material.onBeforeCompile.bind(material);
  const key: string = `${material.customProgramCacheKey()}|${FLOOR_DIAL.key}`;
  const uniforms: Record<string, IUniform> = dialUniforms(dial);
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer): void => {
    wetShader(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    patchDialShader(shader);
  };
  material.customProgramCacheKey = (): string => key;
  patchZoneBounceMaterial(material);
  return patchZoneLightMaterial(material);
}

export function dialGeometry(dial: FloorDial, height: number): BufferGeometry {
  const corners: readonly (readonly [number, number])[] = [[-1, -1], [-1, 1], [1, 1], [1, -1]];
  const points: (readonly [number, number])[] = corners.map(([x, z]: readonly [number, number]): readonly [number, number] => [dial.x + x * dial.radius, dial.z + z * dial.radius]);
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points.flatMap(([x, z]: readonly [number, number]): number[] => [x, height, z])), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(points.flatMap((): number[] => [0, 1, 0])), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(points.flat()), 2));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(points.flatMap((): number[] => [1, 1, 1, 1])), 4));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
}

export function createFloorDial(content: Content, zone: ZoneDef): FloorDialView | null {
  const dial: FloorDial | null = floorDialOf(zone.id);
  const def: SurfaceDef | undefined = dial === null ? undefined : content.surfaces.get(dial.surface);
  if (dial === null || def === undefined) return null;
  const mesh: Mesh<BufferGeometry, MeshStandardMaterial> = new Mesh(dialGeometry(dial, zone.floorHeight + FLOOR_DIAL.lift), dialMaterial(def, dial, zone.weather.wet));
  mesh.name = 'floor-dial';
  mesh.receiveShadow = true;
  mesh.renderOrder = FLOOR_DIAL.order;
  skipRainMirror(mesh);
  return {
    mesh,
    dispose(): void {
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
  };
}
