import { heroRig } from '../../sim/hero.ts';
import { baseOf } from '../../sim/items.ts';
import type { Content, ItemBaseDef } from '../../sim/content/types.ts';
import { gearFrame, wearKey, type CharacterNeeds } from '../../sim/wear.ts';
import type { GroundItem, World, WorldEvent } from '../../sim/world/types.ts';

export type LoadGear = (needs: CharacterNeeds) => Promise<void>;

export function groundNeeds(content: Content, hero: string | null, lying: readonly GroundItem[]): CharacterNeeds {
  const frame: string = gearFrame(content, heroRig(content, hero));
  const wearables: Set<string> = new Set<string>();
  const attachments: Set<string> = new Set<string>();
  for (const ground of lying) {
    const base: ItemBaseDef | null = ground.content.kind === 'item' ? baseOf(content, ground.content.item) : null;
    if (base === null) continue;
    if (base.ground.model === 'held' && base.visual !== null) attachments.add(base.visual);
    if (base.ground.model === 'worn') for (const id of base.wear) wearables.add(wearKey(frame, id));
  }
  return { rigs: new Set<string>(), wearables, attachments };
}

function droppedIn(events: readonly WorldEvent[]): GroundItem[] {
  return events.flatMap((event: WorldEvent): GroundItem[] => (event.type === 'drop' ? [event.ground] : []));
}

export function dropGearListener(world: World, load: LoadGear, warn: (message: string) => void): (events: readonly WorldEvent[]) => void {
  const asked: Set<string> = new Set<string>();
  const unasked = (keys: ReadonlySet<string>): Set<string> => new Set<string>([...keys].filter((key: string): boolean => !asked.has(key)));
  const ask = (lying: readonly GroundItem[]): void => {
    const all: CharacterNeeds = groundNeeds(world.content, world.player.hero, lying);
    const needs: CharacterNeeds = { rigs: all.rigs, wearables: unasked(all.wearables), attachments: unasked(all.attachments) };
    const keys: readonly string[] = [...needs.wearables, ...needs.attachments];
    if (keys.length === 0) return;
    for (const key of keys) asked.add(key);
    void load(needs).catch((error: unknown): void => {
      for (const key of keys) asked.delete(key);
      warn(`Loading the gear that dropped failed: ${String(error)}`);
    });
  };
  ask(world.ground);
  return (events: readonly WorldEvent[]): void => {
    const dropped: readonly GroundItem[] = events.some((event: WorldEvent): boolean => event.type === 'zone_changed') ? world.ground : droppedIn(events);
    if (dropped.length > 0) ask(dropped);
  };
}
