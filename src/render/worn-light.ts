import { Color } from 'three';
import type { Content, ItemSlot } from '../../sim/content/types.ts';
import { ITEM_SLOTS } from '../../sim/content/types.ts';
import { rarityOf } from '../../sim/items.ts';
import type { Equipment, ItemInstance, World } from '../../sim/world/types.ts';
import type { FlashLights } from './flash-lights.ts';
import type { BurstOptions } from './particles.ts';

export const WORN_LIGHT = {
  whiten: 0.35,
  bodyFlash: 0.42,
  front: 0.7,
  intensity: 38,
  weaponIntensity: 11,
  rise: 0.05,
  decay: 3.4,
  motes: 16,
  height: { weapon: 1.05, head: 1.85, chest: 1.35, hands: 1, legs: 0.75, feet: 0.25, charm: 1.45 },
} as const satisfies { readonly height: Readonly<Record<ItemSlot, number>> } & Readonly<Record<string, unknown>>;

export const WORN_MOTES: Partial<BurstOptions> = {
  speed: { min: 0.5, max: 1.9 },
  lift: { min: 0.9, max: 2.8 },
  life: { min: 0.35, max: 0.85 },
  size: { min: 0.08, max: 0.2 },
  gravity: -0.6,
  drag: 3,
  jitter: 0.34,
};

export interface WornPiece {
  readonly slot: ItemSlot;
  readonly item: ItemInstance;
}

export interface WornWatch {
  step(equipped: Equipment, drawn: Equipment, setAside: Equipment | null): readonly WornPiece[];
}

export function createWornWatch(worn: Equipment): WornWatch {
  let outfit: Equipment = worn;
  let aside: Equipment | null = null;
  let known: Equipment = { ...worn };
  return {
    step(equipped: Equipment, drawn: Equipment, setAside: Equipment | null): readonly WornPiece[] {
      if (equipped !== outfit || setAside !== aside) {
        outfit = equipped;
        aside = setAside;
        known = { ...equipped };
        return [];
      }
      const fresh: WornPiece[] = [];
      for (const slot of ITEM_SLOTS) {
        const item: ItemInstance | null = equipped[slot];
        if ((known[slot]?.uid ?? null) === (item?.uid ?? null)) continue;
        if ((drawn[slot]?.base ?? null) !== (item?.base ?? null)) continue;
        known[slot] = item;
        if (item !== null) fresh.push({ slot, item });
      }
      return fresh;
    },
  };
}

export function wornTint(content: Content, item: ItemInstance): Color {
  return new Color(rarityOf(content, item).color).lerp(new Color('#ffffff'), WORN_LIGHT.whiten);
}

export type WornSpray = (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>) => void;

export function lightWorn(lights: Pick<FlashLights, 'flash'>, spray: WornSpray | null, pieces: readonly WornPiece[], world: World): Color | null {
  let tint: Color | null = null;
  const { pos, facing } = world.player;
  const x: number = pos.x + Math.sin(facing) * WORN_LIGHT.front;
  const z: number = pos.z + Math.cos(facing) * WORN_LIGHT.front;
  for (const { slot, item } of pieces) {
    tint = wornTint(world.content, item);
    const height: number = WORN_LIGHT.height[slot];
    lights.flash(x, height, z, tint, slot === 'weapon' ? WORN_LIGHT.weaponIntensity : WORN_LIGHT.intensity, WORN_LIGHT.rise, WORN_LIGHT.decay);
    spray?.(pos.x, height, pos.z, tint, WORN_LIGHT.motes, WORN_MOTES);
  }
  return tint;
}
