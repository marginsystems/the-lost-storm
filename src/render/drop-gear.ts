import { heroRig } from '../../sim/hero.ts';
import { baseOf } from '../../sim/items.ts';
import type { Content, ItemBaseDef } from '../../sim/content/types.ts';
import { drawnPiece, wearKey, type CharacterNeeds, type FramedPiece } from '../../sim/wear.ts';
import type { GroundItem, World, WorldEvent } from '../../sim/world/types.ts';
import type { Timers } from '../backend/backend.ts';
import type { LoadGear } from './find-gear.ts';
import { retryDelay } from './keep-loading.ts';

export interface DropGear {
  readonly load: LoadGear;
  readonly warn: (message: string) => void;
  readonly timers: Timers;
  readonly shared: () => readonly GroundItem[];
}

export function groundNeeds(content: Content, hero: string | null, lying: readonly GroundItem[]): CharacterNeeds {
  const rig: string = heroRig(content, hero);
  const wearables: Set<string> = new Set<string>();
  const attachments: Set<string> = new Set<string>();
  for (const ground of lying) {
    const base: ItemBaseDef | null = ground.content.kind === 'item' ? baseOf(content, ground.content.item) : null;
    if (base === null) continue;
    if (base.ground.model === 'held' && base.visual !== null) attachments.add(base.visual);
    const drawn: FramedPiece | null = base.ground.model === 'worn' ? drawnPiece(content, base, rig) : null;
    if (drawn !== null) wearables.add(wearKey(drawn.frame, drawn.piece));
  }
  return { rigs: new Set<string>(), wearables, attachments };
}

function droppedIn(events: readonly WorldEvent[]): GroundItem[] {
  return events.flatMap((event: WorldEvent): GroundItem[] => (event.type === 'drop' ? [event.ground] : []));
}

export function dropGearListener(world: World, { load, warn, timers, shared }: DropGear): (events: readonly WorldEvent[]) => void {
  const asked: Set<string> = new Set<string>();
  let known: readonly GroundItem[] = [];
  let failures: number = 0;
  const unasked = (keys: ReadonlySet<string>): Set<string> => new Set<string>([...keys].filter((key: string): boolean => !asked.has(key)));
  const fetch = async (needs: CharacterNeeds, keys: readonly string[]): Promise<void> => {
    try {
      await load(needs);
      failures = 0;
    } catch (error: unknown) {
      for (const key of keys) asked.delete(key);
      failures += 1;
      warn(`Loading the gear that dropped failed: ${String(error)}`);
      timers.after(retryDelay(failures), (): void => ask([...world.ground, ...shared()]));
    }
  };
  const ask = (lying: readonly GroundItem[]): void => {
    const all: CharacterNeeds = groundNeeds(world.content, world.player.hero, lying);
    const needs: CharacterNeeds = { rigs: all.rigs, wearables: unasked(all.wearables), attachments: unasked(all.attachments) };
    const keys: readonly string[] = [...needs.wearables, ...needs.attachments];
    if (keys.length === 0) return;
    for (const key of keys) asked.add(key);
    void fetch(needs, keys);
  };
  ask(world.ground);
  return (events: readonly WorldEvent[]): void => {
    const dropped: readonly GroundItem[] = events.some((event: WorldEvent): boolean => event.type === 'zone_changed') ? world.ground : droppedIn(events);
    if (dropped.length > 0) ask(dropped);
    const others: readonly GroundItem[] = shared();
    if (others === known) return;
    known = others;
    if (others.length > 0) ask(others);
  };
}
