import type { Material, Object3D } from 'three';
import { Mesh, MeshStandardMaterial } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Content, PropDef, ZoneDef, ZoneProp } from '../../sim/content/types.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import type { World } from '../../sim/world/types.ts';
import { loadModel } from './character-loader.ts';
import type { LoadedModel } from './loaded-model.ts';
import { isTall, withCutaway } from './prop-cutaway.ts';
import { tintProp } from './prop-tint.ts';
import type { PropDressing } from './surfaces.ts';
import { carryLook, dressedProp, dressingFor } from './surfaces.ts';
import { liftAt } from './terrain-lift.ts';
import { patchZoneBounceMaterial } from './zone-bounce.ts';

export interface Conditional {
  readonly placed: ZoneProp;
  readonly wanted: (world: World) => boolean;
  readonly def: PropDef;
  readonly materials: MeshStandardMaterial[];
  object: Object3D | null;
  shown: number;
  on: boolean | null;
}

export interface ConditionalPlace {
  readonly loader: GLTFLoader;
  readonly content: Content;
  readonly zone: ZoneDef;
  readonly dressing: PropDressing;
  readonly occluders: Object3D[];
  readonly hold: (object: Object3D) => void;
}

const DEGREES: number = Math.PI / 180;

export function standardMaterials(value: unknown): MeshStandardMaterial[] {
  if (value instanceof MeshStandardMaterial) return [value];
  if (!Array.isArray(value)) return [];
  return value.filter((entry: unknown): entry is MeshStandardMaterial => entry instanceof MeshStandardMaterial);
}

export function propWidth(def: PropDef): number {
  const points: readonly ReadonlyVec2[] = def.footprints.flat();
  if (points.length === 0) return Infinity;
  const xs: number[] = points.map((point: ReadonlyVec2): number => point.x);
  const zs: number[] = points.map((point: ReadonlyVec2): number => point.z);
  return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
}

export function fadeable<T extends Material>(material: T): T {
  material.transparent = true;
  material.forceSinglePass = true;
  return material;
}

export async function raiseConditional(conditional: Conditional, { loader, content, zone, dressing, occluders, hold }: ConditionalPlace): Promise<void> {
  const { def, placed } = conditional;
  const gltf: LoadedModel = await loadModel(loader, def.model);
  const object: Object3D = gltf.scene.clone(true);
  object.position.set(placed.x, placed.y + liftAt(zone, placed.x, placed.z), placed.z);
  object.rotation.y = placed.rotationDegrees * DEGREES;
  object.scale.setScalar(def.scale);
  object.traverse((child: Object3D): void => {
    if (!(child instanceof Mesh)) return;
    child.castShadow = true;
    child.receiveShadow = true;
    const shared: unknown = child.material;
    const own: MeshStandardMaterial[] = standardMaterials(shared).map((material: MeshStandardMaterial): MeshStandardMaterial => standardMaterials(dressedProp(content, def.surfaces, material, dressingFor(dressing, def))).map((worn: MeshStandardMaterial): MeshStandardMaterial => tintProp(carryLook(worn, worn.clone()), def.tint))[0] ?? patchZoneBounceMaterial(tintProp(material.clone(), def.tint)));
    const first: MeshStandardMaterial | undefined = own[0];
    if (Array.isArray(shared)) {
      if (own.length !== shared.length) return;
      child.material = own;
    } else if (first !== undefined) {
      child.material = first;
    } else {
      return;
    }
    for (const material of own) fadeable(material);
    if (isTall(def.height)) {
      for (const material of own) withCutaway(material, propWidth(def));
      occluders.push(child);
    }
    conditional.materials.push(...own);
  });
  object.visible = false;
  hold(object);
  conditional.object = object;
}
