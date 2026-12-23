import type { ItemBaseDef } from '../../sim/content/types.ts';
import type { CharacterNeeds } from '../../sim/wear.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import { zoneFinds } from './loot-view.ts';

export type LoadGear = (needs: CharacterNeeds) => Promise<void>;

export function findNeeds(world: World): CharacterNeeds {
  const held: string[] = zoneFinds(world).flatMap((base: ItemBaseDef): string[] => (base.ground.model === 'held' && base.visual !== null ? [base.visual] : []));
  return { rigs: new Set<string>(), wearables: new Set<string>(), attachments: new Set<string>(held) };
}

export function findGearListener(world: World, load: LoadGear, warn: (message: string) => void): (events: readonly WorldEvent[]) => void {
  const ask = (): void => {
    const needs: CharacterNeeds = findNeeds(world);
    if (needs.attachments.size === 0) return;
    void load(needs).catch((error: unknown): void => {
      warn(`Loading the gear lying ahead failed: ${String(error)}`);
    });
  };
  ask();
  return (events: readonly WorldEvent[]): void => {
    if (events.some((event: WorldEvent): boolean => event.type === 'zone_changed' || event.type === 'character_changed')) ask();
  };
}
