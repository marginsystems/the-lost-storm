import type { Material, Object3D } from 'three';
import { MeshLambertMaterial, MeshPhongMaterial, MeshStandardMaterial, MeshToonMaterial, ShadowMaterial } from 'three';
import { isMesh } from './rest-looks.ts';

function lit(material: Material): boolean {
  return (
    material instanceof MeshStandardMaterial ||
    material instanceof MeshLambertMaterial ||
    material instanceof MeshPhongMaterial ||
    material instanceof MeshToonMaterial ||
    material instanceof ShadowMaterial ||
    Reflect.get(material, 'lights') === true
  );
}

export function unlitOf(materials: readonly Material[]): readonly Material[] {
  return materials.filter((material: Material): boolean => !lit(material));
}

export function allLit(object: Object3D): boolean {
  if (!isMesh(object)) return false;
  const held: Material | Material[] = object.material;
  return (Array.isArray(held) ? held : [held]).every(lit);
}
