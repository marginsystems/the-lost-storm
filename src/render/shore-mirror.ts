import type { Camera, IUniform, Texture } from 'three';
import { DoubleSide, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, NoBlending, OrthographicCamera, Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget } from 'three';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import { isDryRun } from '../three-kit/dry-draw.ts';
import { filledShader } from './glsl.ts';
import { CAMERA } from './iso-camera.ts';
import type { ShadeRenderer } from './shore-shade.ts';
import { drawInto, shadeArea } from './shore-shade.ts';
import { STAGE } from './stage.ts';

export const SHORE_MIRROR = {
  size: 1024,
  phoneSize: 512,
  tallest: 14,
  reach: 1.5,
  turned: 0.002,
} as const;

const MIRROR_TONE = {
  tone: { dim: 0.12, key: 0.88 },
} as const;

const RADIANS: number = Math.PI / 180;

export interface ShoreMirrorUniforms {
  readonly uMirror: IUniform<Texture>;
  readonly uMirrorLean: IUniform<Vector2>;
  readonly uMirrorFace: IUniform<Vector2>;
}

export interface ShoreMirror {
  readonly uniforms: ShoreMirrorUniforms;
  cast(meshes: readonly InstancedMesh[]): void;
  face(facing: ReadonlyVec2): void;
  bake(renderer: ShadeRenderer): boolean;
  dispose(): void;
}

function ashore(x: number, z: number, facing: ReadonlyVec2): Vector2 {
  return new Vector2(x * facing.z - z * facing.x, x * facing.x + z * facing.z);
}

export function mirrorLean(facing: ReadonlyVec2): Vector2 {
  const yaw: number = CAMERA.yawDegrees * RADIANS;
  return ashore(-Math.sin(yaw), -Math.cos(yaw), facing).multiplyScalar(SHORE_MIRROR.reach);
}

export function mirrorSun(facing: ReadonlyVec2): Vector3 {
  const flat: Vector2 = ashore(STAGE.stormOffsetX, STAGE.stormOffsetZ, facing);
  return new Vector3(flat.x, STAGE.stormOffsetY, flat.y).normalize();
}

const VERTEX: string = `
uniform vec2 uLean;
uniform vec4 uArea;
uniform float uTallest;
varying float vHeight;
varying vec3 vFacing;
void main() {
  vec4 at = instanceMatrix * vec4( position, 1.0 );
  vHeight = at.y;
  vFacing = mat3( instanceMatrix ) * normal;
  vec2 ground = at.xz - uLean * at.y;
  gl_Position = vec4( ( ground - uArea.xy ) * uArea.zw * 2.0 - 1.0, clamp( at.y / uTallest, -0.9, 0.99 ), 1.0 );
}
`;

const FRAGMENT: string = filledShader(`
uniform vec3 uSun;
uniform float uTallest;
varying float vHeight;
varying vec3 vFacing;
void main() {
  if ( vHeight < 0.0 ) discard;
  float key = max( dot( normalize( vFacing ), uSun ), 0.0 );
  gl_FragColor = vec4( $tone.dim$ + $tone.key$ * key, 0.0, clamp( vHeight / uTallest, 0.0, 1.0 ), 1.0 );
}
`, MIRROR_TONE);

export function createShoreMirror(phone: boolean): ShoreMirror {
  const size: number = phone ? SHORE_MIRROR.phoneSize : SHORE_MIRROR.size;
  const target: WebGLRenderTarget = new WebGLRenderTarget(size, size, { depthBuffer: true, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  const area: Vector4 = shadeArea();
  const lean: IUniform<Vector2> = { value: new Vector2() };
  const face: IUniform<Vector2> = { value: new Vector2(0, 1) };
  const sun: IUniform<Vector3> = { value: new Vector3(0, 1, 0) };
  const material: ShaderMaterial = new ShaderMaterial({ uniforms: { uLean: lean, uArea: { value: area }, uTallest: { value: SHORE_MIRROR.tallest }, uSun: sun }, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: DoubleSide, blending: NoBlending });
  const scene: Scene = new Scene();
  const camera: Camera = new OrthographicCamera();
  const made: InstancedMesh[] = [];
  let stale: boolean = true;
  return {
    uniforms: { uMirror: { value: target.texture }, uMirrorLean: lean, uMirrorFace: face },
    cast(meshes: readonly InstancedMesh[]): void {
      for (const from of meshes) {
        const seen: InstancedMesh = new InstancedMesh(from.geometry, material, from.count);
        seen.instanceMatrix = from.instanceMatrix;
        seen.frustumCulled = false;
        made.push(seen);
        scene.add(seen);
      }
      stale = true;
    },
    face(facing: ReadonlyVec2): void {
      const wanted: Vector2 = mirrorLean(facing);
      if (wanted.distanceTo(lean.value) <= SHORE_MIRROR.turned) return;
      lean.value.copy(wanted);
      face.value.set(facing.x, facing.z);
      sun.value.copy(mirrorSun(facing));
      stale = true;
    },
    bake(renderer: ShadeRenderer): boolean {
      if (!stale || made.length === 0) return false;
      drawInto(renderer, target, scene, camera);
      stale = isDryRun(renderer);
      return !stale;
    },
    dispose(): void {
      for (const mesh of made) mesh.dispose();
      scene.clear();
      material.dispose();
      target.dispose();
    },
  };
}
