import type { Camera, IUniform, Texture, WebGLRenderer } from 'three';
import { Color, CustomBlending, DoubleSide, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, MaxEquation, OneFactor, OrthographicCamera, Scene, ShaderMaterial, Vector2, Vector4, WebGLRenderTarget } from 'three';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import { isDryRun } from '../three-kit/dry-draw.ts';
import { STAGE } from './stage.ts';

export const SHORE_SHADE = {
  half: 42,
  from: -16,
  to: 78,
  size: 1024,
  phoneSize: 512,
  tallest: 12,
  contact: 1.1,
  turned: 0.002,
} as const;

export type ShadeRenderer = Pick<WebGLRenderer, 'autoClear' | 'getClearAlpha' | 'getClearColor' | 'getRenderTarget' | 'render' | 'setClearColor' | 'setRenderTarget'> & { readonly domElement?: EventTarget };

export interface ShoreBake {
  readonly bake: (renderer: ShadeRenderer) => boolean;
  invalidate(): void;
  dispose(): void;
}

export interface ShoreShade {
  readonly uniforms: { readonly uShade: IUniform<Texture>; readonly uShadeArea: IUniform<Vector4> };
  cast(meshes: readonly InstancedMesh[]): void;
  face(facing: ReadonlyVec2): void;
  bake(renderer: ShadeRenderer): boolean;
  dispose(): void;
}

export function shadeSlant(facing: ReadonlyVec2): Vector2 {
  const { stormOffsetX: x, stormOffsetY: up, stormOffsetZ: z } = STAGE;
  return new Vector2(-(x * facing.z - z * facing.x) / up, -(x * facing.x + z * facing.z) / up);
}

const VERTEX: string = `
uniform vec2 uSlant;
uniform vec4 uArea;
varying float vHeight;
void main() {
  vec4 at = instanceMatrix * vec4( position, 1.0 );
  vHeight = max( at.y, 0.0 );
  vec2 ground = at.xz + uSlant * vHeight;
  gl_Position = vec4( ( ground - uArea.xy ) * uArea.zw * 2.0 - 1.0, 0.0, 1.0 );
}
`;

const CAST: string = `
uniform float uTallest;
varying float vHeight;
void main() { gl_FragColor = vec4( 1.0, 0.0, clamp( vHeight / uTallest, 0.0, 1.0 ), 1.0 ); }
`;

const TOUCH: string = `
uniform float uContact;
varying float vHeight;
void main() { gl_FragColor = vec4( 0.0, 1.0 - smoothstep( 0.0, uContact, vHeight ), 0.0, 1.0 ); }
`;

function flattened(fragmentShader: string, uniforms: Record<string, IUniform>): ShaderMaterial {
  return new ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader, side: DoubleSide, depthTest: false, depthWrite: false, transparent: true, blending: CustomBlending, blendEquation: MaxEquation, blendSrc: OneFactor, blendDst: OneFactor });
}

export function shadeArea(): Vector4 {
  return new Vector4(-SHORE_SHADE.half, SHORE_SHADE.from, 1 / (SHORE_SHADE.half * 2), 1 / (SHORE_SHADE.to - SHORE_SHADE.from));
}

function drawInto(renderer: ShadeRenderer, target: WebGLRenderTarget, scene: Scene, camera: Camera): void {
  const outer: WebGLRenderTarget | null = renderer.getRenderTarget();
  const autoClear: boolean = renderer.autoClear;
  const alpha: number = renderer.getClearAlpha();
  const cleared: Color = renderer.getClearColor(new Color()).clone();
  try {
    renderer.autoClear = true;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
  } finally {
    renderer.setRenderTarget(outer);
    renderer.setClearColor(cleared, alpha);
    renderer.autoClear = autoClear;
  }
}

export function createShoreBake(target: WebGLRenderTarget, scene: Scene, camera: Camera): ShoreBake {
  let canvas: EventTarget | undefined;
  let stale: boolean = true;
  const invalidate = (): void => { stale = true; };
  return {
    invalidate,
    bake(renderer: ShadeRenderer): boolean {
      if (scene.children.length === 0) return false;
      if (canvas !== renderer.domElement) {
        canvas?.removeEventListener('webglcontextrestored', invalidate);
        canvas = renderer.domElement;
        canvas?.addEventListener('webglcontextrestored', invalidate);
        invalidate();
      }
      if (!stale) return false;
      drawInto(renderer, target, scene, camera);
      stale = isDryRun(renderer);
      return !stale;
    },
    dispose(): void {
      canvas?.removeEventListener('webglcontextrestored', invalidate);
      canvas = undefined;
      target.dispose();
    },
  };
}

export function createShoreShade(phone: boolean): ShoreShade {
  const size: number = phone ? SHORE_SHADE.phoneSize : SHORE_SHADE.size;
  const target: WebGLRenderTarget = new WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  const area: Vector4 = shadeArea();
  const slant: IUniform<Vector2> = { value: new Vector2() };
  const casts: ShaderMaterial = flattened(CAST, { uSlant: slant, uArea: { value: area }, uTallest: { value: SHORE_SHADE.tallest } });
  const touches: ShaderMaterial = flattened(TOUCH, { uSlant: { value: new Vector2() }, uArea: { value: area }, uContact: { value: SHORE_SHADE.contact } });
  const scene: Scene = new Scene();
  const camera: Camera = new OrthographicCamera();
  const made: InstancedMesh[] = [];
  const cache: ShoreBake = createShoreBake(target, scene, camera);
  const add = (from: InstancedMesh, material: ShaderMaterial): void => {
    const flat: InstancedMesh = new InstancedMesh(from.geometry, material, from.count);
    flat.instanceMatrix = from.instanceMatrix;
    flat.frustumCulled = false;
    made.push(flat);
    scene.add(flat);
  };
  return {
    uniforms: { uShade: { value: target.texture }, uShadeArea: { value: area } },
    cast(meshes: readonly InstancedMesh[]): void {
      for (const mesh of meshes) {
        add(mesh, casts);
        add(mesh, touches);
      }
      cache.invalidate();
    },
    face(facing: ReadonlyVec2): void {
      const wanted: Vector2 = shadeSlant(facing);
      if (wanted.distanceTo(slant.value) <= SHORE_SHADE.turned) return;
      slant.value.copy(wanted);
      cache.invalidate();
    },
    bake: cache.bake,
    dispose(): void {
      for (const mesh of made) mesh.dispose();
      scene.clear();
      casts.dispose();
      touches.dispose();
      cache.dispose();
    },
  };
}
