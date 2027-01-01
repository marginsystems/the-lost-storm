import type { Material, Object3D, Scene } from 'three';
import { GROUND_DECAL, shownIn } from './ground-decal.ts';
import { allLit } from './lit-materials.ts';
import { materialsOf } from './warm-survey.ts';

export function hiddenDecals(scene: Scene): readonly Object3D[] {
  const found: Object3D[] = [];
  scene.traverse((object: Object3D): void => {
    if (object.layers.isEnabled(GROUND_DECAL.layer) && materialsOf(object).length > 0 && !shownIn(object, scene)) found.push(object);
  });
  return found;
}

function standsIn(scene: Scene, object: Object3D): boolean {
  let top: Object3D = object;
  while (top.parent !== null) top = top.parent;
  return top === scene;
}

export function safeToRebuild(scene: Scene, drawables: readonly Object3D[], shownOnly: boolean): readonly Object3D[] {
  const onScreen: Set<Material> = new Set<Material>();
  scene.traverseVisible((object: Object3D): void => {
    if (!allLit(object)) for (const material of materialsOf(object)) onScreen.add(material);
  });
  return drawables.filter((object: Object3D): boolean => {
    const shown: boolean = shownIn(object, scene);
    if (allLit(object)) return shown || !shownOnly || !standsIn(scene, object);
    return !shown && !materialsOf(object).some((material: Material): boolean => onScreen.has(material));
  });
}
