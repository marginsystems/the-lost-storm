import type { ColorRepresentation, PointLight, Scene } from 'three';
import { Color, Group, Vector3 } from 'three';
import { returnLightSlots, showLightSlots, takeLightSlots, withLightSlots, zoneLamps } from './zone-light-slots.ts';

export const MIST_LAMPS = {
  handSeconds: 0.5,
} as const;

export interface LampGlow {
  readonly color: Color;
  readonly at: Vector3;
  readonly distance: number;
  readonly decay: number;
  intensity: number;
}

export interface MistLamps {
  readonly group: Group;
  readonly show: (lamps: number) => void;
  readonly withLamps: <T>(lamps: number, work: () => T) => T;
  readonly update: (waking: readonly LampGlow[], walking: readonly LampGlow[], dt: number) => void;
  readonly dispose: () => void;
}

export function lampGlow(color: ColorRepresentation, distance: number, decay: number): LampGlow {
  return { color: new Color(color), at: new Vector3(), distance, decay, intensity: 0 };
}

function isDark(glow: LampGlow): boolean {
  return glow.intensity <= 0;
}

function burn(light: PointLight, glow: LampGlow | undefined, share: number): void {
  if (glow === undefined) {
    light.intensity = 0;
    return;
  }
  light.color.copy(glow.color);
  light.position.copy(glow.at);
  light.distance = glow.distance;
  light.decay = glow.decay;
  light.intensity = glow.intensity * share;
}

export function createMistLamps(scene: Scene): MistLamps {
  const group: Group = new Group();
  const slots: PointLight[] = takeLightSlots(scene, group, zoneLamps());
  let handed: number = 1;
  return {
    group,
    show: (lamps: number): void => {
      showLightSlots(slots, lamps);
    },
    withLamps: <T>(lamps: number, work: () => T): T => withLightSlots(slots, lamps, work),
    update: (waking: readonly LampGlow[], walking: readonly LampGlow[], dt: number): void => {
      const up: boolean = waking.every(isDark);
      handed = up ? Math.min(1, handed + dt / MIST_LAMPS.handSeconds) : 0;
      const shown: readonly LampGlow[] = up ? walking : waking;
      slots.forEach((light: PointLight, index: number): void => burn(light, shown[index], up ? handed : 1));
    },
    dispose: (): void => {
      returnLightSlots(scene, slots);
      group.removeFromParent();
    },
  };
}
