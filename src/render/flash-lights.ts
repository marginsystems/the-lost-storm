import { liftHere } from './terrain-lift.ts';
import type { Color, Object3D } from 'three';
import type { SkillBounceLight } from './skill-lights.ts';
import { PointLight } from 'three';
import { flashLevel, KIT } from './effect-kit.ts';

export const FLASH_LIGHTS = {
  range: 16,
  falloff: 1.6,
  decay: 9,
  takeShare: 0.25,
} as const;

export interface FlashBounce {
  readonly color: string;
  readonly radius: number;
  readonly gain: number;
}

export interface FlashLights {
  withBounce(lights: readonly SkillBounceLight[]): readonly SkillBounceLight[];
  flash(x: number, y: number, z: number, color: Color, intensity: number, rise: number, decay?: number, bounce?: FlashBounce): void;
  update(dt: number): void;
  clear(): void;
  readonly lights: readonly PointLight[];
}

interface Flash {
  readonly light: PointLight;
  bounce: FlashBounce | undefined;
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
  const pool: SkillBounceLight[] = [];
  for (let index: number = 0; index < Math.max(1, Math.floor(count)); index += 1) {
    const light: PointLight = new PointLight(0xffffff, 0, FLASH_LIGHTS.range, FLASH_LIGHTS.falloff);
    parent.add(light);
    flashes.push({ light, bounce: undefined, peak: 0, age: 0, rise: KIT.flashRise, decay: FLASH_LIGHTS.decay });
  }
  return {
    lights: flashes.map((entry: Flash): PointLight => entry.light),
    withBounce(lights: readonly SkillBounceLight[]): readonly SkillBounceLight[] {
      pool.length = 0;
      for (const { light, bounce } of flashes) {
        if (bounce === undefined || light.intensity <= 0.01) continue;
        if (pool.length === 0) pool.push(...lights);
        const { x, y, z } = light.position;
        pool.push({ x, y, z, radius: bounce.radius, color: bounce.color, strength: bounce.gain * light.intensity });
      }
      return pool.length > 0 ? pool : lights;
    },
    flash(x: number, y: number, z: number, color: Color, intensity: number, rise: number, decay: number = FLASH_LIGHTS.decay, bounce?: FlashBounce): void {
      const entry: Flash | undefined = quietest(flashes);
      if (entry === undefined || flashShown(entry) > intensity * FLASH_LIGHTS.takeShare) return;
      entry.light.color.copy(color);
      entry.light.position.set(x, y + liftHere(x, z), z);
      entry.bounce = bounce;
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
        entry.bounce = undefined;
        entry.peak = 0;
        entry.light.intensity = 0;
      }
    },
  };
}
