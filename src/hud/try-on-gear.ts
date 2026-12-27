import type { ItemSlot } from '../../sim/content/types.ts';
import { ITEM_SLOTS } from '../../sim/content/types.ts';
import { heroRig } from '../../sim/hero.ts';
import { isUnidentified } from '../../sim/identify.ts';
import { baseOf } from '../../sim/items.ts';
import { MAGE_RIG } from '../../sim/mage-looks.ts';
import { frameOf, wearsOnFrame } from '../../sim/wear.ts';
import type { Equipment, ItemInstance, World } from '../../sim/world/types.ts';

export interface GearTrial {
  readonly item: ItemInstance;
  readonly slot: ItemSlot;
  readonly wearing: boolean;
  readonly equipped: Equipment;
  readonly alternative: Equipment;
}

export interface GearPose {
  readonly worn: boolean;
  readonly angle: number;
  readonly detail: number;
}

export interface GearView {
  draw(dt: number, target: HTMLCanvasElement, pose: GearPose): boolean;
  dispose(): void;
}

export type GearStudio = (trial: GearTrial, signal: AbortSignal) => Promise<GearView | null>;

export function trySlot(world: World, item: ItemInstance | null): ItemSlot | null {
  if (item === null || isUnidentified(item)) return null;
  const base = baseOf(world.content, item);
  if (base === null || base.slot === null || base.use !== null) return null;
  if (base.slot === 'weapon') return base.visual === null ? null : base.slot;
  const rig: string = heroRig(world.content, world.player.hero);
  const frame: string = frameOf(world.content, rig);
  const wear: readonly string[] = base.wearByRig?.get(rig) ?? (rig === MAGE_RIG ? [] : base.wear);
  return wear.some((id: string): boolean => {
    const def = world.content.wearables.get(id);
    return def !== undefined && wearsOnFrame(def, frame);
  }) ? base.slot : null;
}

export function gearOptions(world: World): GearTrial[] {
  const equipped: Equipment = { ...world.player.equipped };
  const items = [...world.player.inventory, ...ITEM_SLOTS.map((slot: ItemSlot): ItemInstance | null => equipped[slot])];
  return items.flatMap((item: ItemInstance | null): GearTrial[] => {
    const slot = trySlot(world, item);
    if (item === null || slot === null) return [];
    const wearing: boolean = equipped[slot]?.uid === item.uid;
    return [{ slot, item, wearing, equipped, alternative: { ...equipped, [slot]: wearing ? null : item } }];
  });
}

export interface GearSession {
  select(trial: GearTrial): void;
  close(): void;
}

export function gearSession(studio: GearStudio, show: (view: GearView | null) => void, fail: (reason: unknown) => void): GearSession {
  let pending: AbortController | null = null;
  let current: GearView | null = null;
  const close = (): void => {
    pending?.abort();
    pending = null;
    current?.dispose();
    current = null;
  };
  const load = async (trial: GearTrial, signal: AbortSignal): Promise<void> => {
    try {
      const view = await studio(trial, signal);
      if (signal.aborted) {
        view?.dispose();
        return;
      }
      current = view;
      show(view);
    } catch (reason) {
      if (!signal.aborted) fail(reason);
    }
  };
  return {
    select(trial: GearTrial): void {
      close();
      pending = new AbortController();
      void load(trial, pending.signal);
    },
    close,
  };
}
