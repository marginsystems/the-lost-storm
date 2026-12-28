import type { Condition, ZoneDef, ZoneExit } from '../sim/content/types.ts';
import { exitAllowed, exitNeeds } from '../sim/world/exits.ts';
import type { World, WorldEvent } from '../sim/world/types.ts';
import { CALM } from './hud/calm.ts';

export interface DrawMoment {
  readonly onTitle: boolean;
  readonly inMist: boolean;
  readonly waking: boolean;
  readonly drawsAheadWalking: boolean;
  readonly stoodStill: (ms: number) => boolean;
}

export function mayDrawAhead({ onTitle, inMist, waking, drawsAheadWalking, stoodStill }: DrawMoment): boolean {
  if (onTitle) return true;
  if (inMist) return drawsAheadWalking ? !waking : stoodStill(0);
  return stoodStill(CALM.stillMs);
}

export const CROSSING = { tries: 5, againMs: 4000, restMs: 150, textureBytesPerFrame: 2 * 1024 * 1024 } as const;

export interface MistCrossingDeps {
  readonly calm: () => Promise<void>;
  readonly ahead: () => ZoneDef | null;
  readonly prepare: (zone: ZoneDef) => Promise<boolean>;
  readonly pause: (ms: number) => Promise<void>;
  readonly warn: (text: string) => void;
}

export type MistCrossing = () => Promise<void>;

export function openMistWay(world: World, changed?: readonly string[]): boolean {
  return world.zone.kind === 'void' && world.zone.exits.some((exit: ZoneExit): boolean => {
    const to: ZoneDef | undefined = world.content.zones.get(exit.to);
    if (to === undefined || to.kind === 'void' || !exitAllowed(world, exit)) return false;
    return changed === undefined || exitNeeds(world.content, exit).some((need: Condition): boolean => need.type === 'flag' && changed.includes(need.flag));
  });
}

export function mistUnlocked(world: World, events: readonly WorldEvent[]): boolean {
  return world.zone.kind === 'void' && events.some((event: WorldEvent): boolean => event.type === 'flags_changed' && openMistWay(world, event.flags));
}

export function createMistCrossing({ calm, ahead, prepare, pause, warn }: MistCrossingDeps): MistCrossing {
  let crossing: Promise<void> | null = null;
  const prepared = async (zone: ZoneDef): Promise<boolean> => {
    try {
      return await prepare(zone);
    } catch (error: unknown) {
      warn(`Preparing ${zone.id} ahead failed: ${String(error)}`);
      return false;
    }
  };
  const attempt = async (triesLeft: number): Promise<void> => {
    await calm();
    const zone: ZoneDef | null = ahead();
    if (zone === null || (await prepared(zone)) || triesLeft <= 1) return;
    await pause(CROSSING.againMs);
    await attempt(triesLeft - 1);
  };
  const cross = async (): Promise<void> => {
    try {
      await attempt(CROSSING.tries);
    } finally {
      crossing = null;
    }
  };
  return (): Promise<void> => {
    crossing ??= cross();
    return crossing;
  };
}
