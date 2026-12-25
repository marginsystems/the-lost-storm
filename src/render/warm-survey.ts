import type { Camera, Object3D, Scene } from 'three';
import { BufferGeometry, Light, Line, Material, Mesh, Points, Sprite, Texture } from 'three';
import type { FramePacer } from './paced-work.ts';
import { PACED_WORK } from './paced-work.ts';

export interface WarmSurvey {
  readonly textures: readonly Texture[];
  readonly drawables: readonly Object3D[];
  readonly lights: readonly Light[];
}

function isMaterial(value: unknown): value is Material {
  return value instanceof Material;
}

function isTexture(value: unknown): value is Texture {
  return value instanceof Texture;
}

export function materialsOf(object: Object3D): readonly Material[] {
  if (!(object instanceof Mesh || object instanceof Points || object instanceof Line || object instanceof Sprite)) return [];
  const held: unknown = object.material;
  const list: readonly unknown[] = Array.isArray(held) ? held : [held];
  return list.filter(isMaterial);
}

export function geometryOf(object: Object3D): BufferGeometry | null {
  if (!(object instanceof Mesh || object instanceof Points || object instanceof Line || object instanceof Sprite)) return null;
  const geometry: unknown = object.geometry;
  return geometry instanceof BufferGeometry ? geometry : null;
}

function texturesIn(value: unknown, into: Set<Texture>): void {
  if (isTexture(value)) {
    into.add(value);
    return;
  }
  if (value === null || typeof value !== 'object') return;
  const held: unknown = Reflect.get(value, 'value');
  if (isTexture(held)) into.add(held);
}

function materialTextures(material: Material, into: Set<Texture>): void {
  for (const value of Object.values(material)) texturesIn(value, into);
  const uniforms: unknown = Reflect.get(material, 'uniforms');
  if (uniforms !== null && typeof uniforms === 'object') for (const uniform of Object.values(uniforms)) texturesIn(uniform, into);
}

export function hasImage(texture: Texture): boolean {
  if (texture.isRenderTargetTexture) return false;
  const image: unknown = texture.image;
  return image !== null && image !== undefined;
}

export function texturesOf(root: Object3D): Texture[] {
  const textures: Set<Texture> = new Set<Texture>();
  root.traverseVisible((object: Object3D): void => {
    for (const material of materialsOf(object)) materialTextures(material, textures);
  });
  return [...textures].filter(hasImage);
}

export function surveyOf(drawables: readonly Object3D[]): WarmSurvey {
  const textures: Set<Texture> = new Set<Texture>();
  for (const material of new Set<Material>(drawables.flatMap(materialsOf))) materialTextures(material, textures);
  return { textures: [...textures].filter(hasImage), drawables, lights: [] };
}

interface Walked {
  readonly object: Object3D;
  readonly shown: boolean;
  readonly lit: boolean;
}

export async function survey(scene: Scene, standIns: readonly Object3D[], camera: Camera, pacer: FramePacer, budgetMs: number = PACED_WORK.frameBudgetMs): Promise<WarmSurvey> {
  const textures: Set<Texture> = new Set<Texture>();
  const read: Set<Material> = new Set<Material>();
  const drawables: Object3D[] = [];
  const lights: Light[] = [];
  const loose: Walked[] = standIns.filter((standIn: Object3D): boolean => standIn.parent === null).map((standIn: Object3D): Walked => ({ object: standIn, shown: true, lit: false }));
  const pending: Walked[] = [...loose.toReversed(), { object: scene, shown: true, lit: true }];
  const visit = ({ object, shown: above, lit }: Walked): void => {
    const shown: boolean = above && object.visible;
    for (let index: number = object.children.length - 1; index >= 0; index -= 1) {
      const child: Object3D | undefined = object.children[index];
      if (child !== undefined) pending.push({ object: child, shown, lit });
    }
    if (object instanceof Light) {
      if (lit && shown) lights.push(object);
      return;
    }
    const materials: readonly Material[] = materialsOf(object);
    if (materials.length === 0 || !object.layers.test(camera.layers)) return;
    drawables.push(object);
    for (const material of materials) {
      if (read.has(material)) continue;
      read.add(material);
      materialTextures(material, textures);
    }
  };
  const walk = async (): Promise<void> => {
    const started: number = pacer.now();
    for (let next: Walked | undefined = pending.pop(); next !== undefined; next = pending.pop()) {
      visit(next);
      if (pacer.now() - started >= budgetMs) break;
    }
    if (pending.length === 0) return;
    await pacer.next();
    await walk();
  };
  await walk();
  return { textures: [...textures].filter(hasImage), drawables, lights };
}
