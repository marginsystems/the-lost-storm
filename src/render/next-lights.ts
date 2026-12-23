import type { Object3D } from 'three';
import { Light, PointLight } from 'three';

export function shownLights(scene: Object3D, without: Object3D | null = null): Light[] {
  const lights: Light[] = [];
  const pending: Object3D[] = [scene];
  for (let object: Object3D | undefined = pending.pop(); object !== undefined; object = pending.pop()) {
    if (object === without || !object.visible) continue;
    if (object instanceof Light) lights.push(object);
    pending.push(...object.children);
  }
  return lights;
}

export function lightsOfNextArea(scene: Object3D, area: Object3D, lamps: number): Light[] {
  return [...shownLights(scene, area), ...Array.from({ length: lamps }, (): PointLight => new PointLight(0xffffff, 0))];
}
