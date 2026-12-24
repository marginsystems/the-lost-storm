import type { Group, Scene } from 'three';
import { PointLight } from 'three';
import { renderBudget } from '../mobile/quality.ts';

export const ZONE_LAMPS = {
  most: 6,
} as const;

const idleByScene: WeakMap<Scene, PointLight[]> = new WeakMap<Scene, PointLight[]>();

export function takeLightSlots(scene: Scene, group: Group, count: number, decay: number = 2): PointLight[] {
  const idle: PointLight[] | undefined = idleByScene.get(scene);
  return Array.from({ length: count }, (): PointLight => {
    const light: PointLight = idle?.pop() ?? new PointLight();
    light.visible = true;
    light.position.set(0, 0, 0);
    light.color.setHex(0xffffff);
    light.intensity = 0;
    light.distance = 1;
    light.decay = decay;
    group.add(light);
    return light;
  });
}

export function returnLightSlots(scene: Scene, slots: PointLight[]): void {
  const idle: PointLight[] = idleByScene.get(scene) ?? [];
  for (const light of slots.splice(0)) {
    light.removeFromParent();
    idle.push(light);
  }
  idleByScene.set(scene, idle);
}

export function zoneLamps(wanted: number = ZONE_LAMPS.most): number {
  return Math.min(ZONE_LAMPS.most, renderBudget().zoneLights, Math.max(0, wanted));
}

export function withLightSlots<T>(slots: readonly PointLight[], wanted: number, work: () => T): T {
  const before: readonly boolean[] = slots.map((light: PointLight): boolean => light.visible);
  showLightSlots(slots, wanted);
  try {
    return work();
  } finally {
    slots.forEach((light: PointLight, index: number): void => {
      light.visible = before[index] === true;
    });
  }
}

export function showLightSlots(slots: readonly PointLight[], wanted: number): number {
  const shown: number = Math.min(slots.length, Math.max(0, wanted));
  slots.forEach((light: PointLight, index: number): void => {
    light.visible = index < shown;
  });
  return shown;
}
