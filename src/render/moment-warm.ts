import type { Camera, Object3D, Scene, Texture } from 'three';
import { Group, Light, Mesh, MeshStandardMaterial } from 'three';
import type { FramePacer } from './paced-work.ts';
import { compileInTurn, uploadPaced } from './warm-up.ts';
import type { LinkReporter, TextureUploader } from './warm-up.ts';

export interface MomentCompiler extends TextureUploader, LinkReporter {
  compileAsync(target: Object3D, viewer: Camera, lit: Scene): Promise<unknown>;
}

export interface WarmTarget {
  readonly renderer: MomentCompiler;
  readonly camera: Camera;
}

export function figureTextures(roots: readonly Object3D[]): Texture[] {
  const textures: Set<Texture> = new Set<Texture>();
  for (const root of roots) {
    root.traverse((object: Object3D): void => {
      if (!(object instanceof Mesh)) return;
      const materials: readonly unknown[] = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) if (material instanceof MeshStandardMaterial) for (const texture of [material.map, material.normalMap, material.roughnessMap, material.emissiveMap]) if (texture !== null) textures.add(texture);
    });
  }
  return [...textures];
}

function compileAlone(renderer: MomentCompiler, roots: readonly Object3D[], camera: Camera, scene: Scene): Promise<unknown> {
  const holder: Group = new Group();
  holder.children = [...roots];
  try {
    return renderer.compileAsync(holder, camera, scene);
  } finally {
    holder.children = [];
  }
}

export async function warmRoots(renderer: MomentCompiler, roots: readonly Object3D[], camera: Camera, scene: Scene, uploaded: WeakMap<Texture, number>, pacer: FramePacer): Promise<void> {
  await compileAlone(renderer, roots, camera, scene).catch((): undefined => undefined);
  await uploadPaced(renderer, figureTextures(roots), uploaded, pacer);
}

function visibleLights(roots: readonly Object3D[]): Light[] {
  const lights: Light[] = [];
  for (const root of roots) {
    root.traverseVisible((object: Object3D): void => {
      if (object instanceof Light) lights.push(object);
    });
  }
  return lights;
}

function drawablesIn(roots: readonly Object3D[]): Object3D[] {
  const drawables: Object3D[] = [];
  for (const root of roots) {
    root.traverse((object: Object3D): void => {
      if (Reflect.get(object, 'material') !== undefined) drawables.push(object);
    });
  }
  return drawables;
}

export async function warmRootsInTurn(renderer: MomentCompiler, roots: readonly Object3D[], camera: Camera, scene: Scene, uploaded: WeakMap<Texture, number>, pacer: FramePacer): Promise<void> {
  if ((renderer.linking ?? null) === null) return warmRoots(renderer, roots, camera, scene, uploaded, pacer);
  const lights: readonly Light[] = visibleLights(roots);
  const compiling: Promise<unknown>[] = [];
  const start = (object: Object3D): void => {
    const children: Object3D[] = object.children;
    object.children = [];
    try {
      compiling.push(compileAlone(renderer, [...lights, object], camera, scene).catch((): undefined => undefined));
    } finally {
      object.children = children;
    }
  };
  await compileInTurn(renderer, drawablesIn(roots), start, pacer, (): boolean => true);
  await Promise.all(compiling);
  await uploadPaced(renderer, figureTextures(roots), uploaded, pacer);
}
