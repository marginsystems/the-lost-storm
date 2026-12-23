import { liftHere } from './terrain-lift.ts';
import type { Color, Object3D } from 'three';
import { PointLight } from 'three';
import { flashLevel, KIT } from './effect-kit.ts';

export const FLASH_LIGHTS = {
  range: 16,
  falloff: 1.6,
  decay: 9,
  takeShare: 0.25,
} as const;

export interface FlashLights {
  flash(x: number, y: number, z: number, color: Color, intensity: number, rise: number, decay?: number): void;
  update(dt: number): void;
  clear(): void;
  readonly lights: readonly PointLight[];
}

interface Flash {
  readonly light: PointLight;
  peak: number;
  age: number;
  rise: number;
  decay: number;
}

function flashShown(entry: Flash): number {
  return entry.age < entry.rise ? Math.max(entry.light.intensity, entry.peak) : entry.light.intensity;
}

function quietest(flashes: readonly Flash[]): Flash | undefined {
  let found: Flash | undefined;
  for (const entry of flashes) if (found === undefined || flashShown(entry) < flashShown(found)) found = entry;
  return found;
}

export function createFlashLights(parent: Object3D, count: number): FlashLights {
  const flashes: Flash[] = [];
  for (let index: number = 0; index < Math.max(1, Math.floor(count)); index += 1) {
    const light: PointLight = new PointLight(0xffffff, 0, FLASH_LIGHTS.range, FLASH_LIGHTS.falloff);
    parent.add(light);
    flashes.push({ light, peak: 0, age: 0, rise: KIT.flashRise, decay: FLASH_LIGHTS.decay });
  }
  return {
    lights: flashes.map((entry: Flash): PointLight => entry.light),
    flash(x: number, y: number, z: number, color: Color, intensity: number, rise: number, decay: number = FLASH_LIGHTS.decay): void {
      const entry: Flash | undefined = quietest(flashes);
      if (entry === undefined || flashShown(entry) > intensity * FLASH_LIGHTS.takeShare) return;
      entry.light.color.copy(color);
      entry.light.position.set(x, y + liftHere(x, z), z);
      entry.peak = intensity;
      entry.age = 0;
      entry.rise = Math.max(KIT.flashRise, rise);
      entry.decay = decay;
    },
    update(dt: number): void {
      for (const entry of flashes) {
        entry.age += dt;
        entry.light.intensity = entry.peak * flashLevel(entry.age, entry.rise, entry.decay);
      }
    },
    clear(): void {
      for (const entry of flashes) {
        entry.peak = 0;
        entry.light.intensity = 0;
      }
    },
  };
}
