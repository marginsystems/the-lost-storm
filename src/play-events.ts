import { companyOnBar } from './render/company-bodies.ts';
import { companyNeeds } from './render/company-wear.ts';
import type { CharacterNeeds } from '../sim/wear.ts';
import type { GroundItem, World, WorldEvent } from '../sim/world/types.ts';
import { createBrowserTimers } from './browser-timers.ts';
import { createDropCues, type DropCues } from './drop-cues.ts';
import { dropGearListener } from './render/drop-gear.ts';
import { findGearListener, type LoadGear } from './render/find-gear.ts';
import type { Moment, MomentWeight } from './render/time-moment.ts';
import { momentScale, NO_MOMENT, startMoment } from './render/time-moment.ts';
import { changesSave, urgentEvents } from './save-events.ts';

export type { MomentWeight };

export interface PlayEventsDeps {
  readonly listeners: readonly ((events: readonly WorldEvent[]) => void)[];
  readonly play: (event: WorldEvent) => void;
  readonly unseen: (ground: GroundItem) => boolean;
  readonly lying: () => readonly GroundItem[];
  readonly hud: (events: readonly WorldEvent[]) => void;
  readonly takeMoment: () => MomentWeight | null;
  readonly changed: () => void;
  readonly hurry: () => void;
  readonly wantCarried: () => void;
  readonly rewear: () => void;
  readonly seconds: () => number;
}

export interface PlayEvents {
  readonly present: (events: readonly WorldEvent[]) => void;
  readonly presentScene: (events: readonly WorldEvent[]) => void;
  readonly scale: (seconds: number) => number;
  readonly clearMoment: () => void;
}

export function createPlayEvents(deps: PlayEventsDeps): PlayEvents {
  let moment: Moment = NO_MOMENT;
  const cues: DropCues = createDropCues(deps.unseen, deps.lying);
  const presentScene = (events: readonly WorldEvent[]): void => {
    for (const listen of deps.listeners) listen(events);
    for (const event of cues.heard(events)) deps.play(event);
    const weight: MomentWeight | null = deps.takeMoment();
    if (weight !== null) moment = startMoment(moment, deps.seconds(), weight);
    if (changesSave(events)) {
      deps.changed();
      deps.wantCarried();
    }
    if (events.some((event: WorldEvent): boolean => event.type === 'character_changed')) deps.rewear();
    if (urgentEvents(events)) deps.hurry();
  };
  return {
    presentScene,
    present(events: readonly WorldEvent[]): void {
      presentScene(events);
      deps.hud(events);
    },
    scale: (seconds: number): number => momentScale(moment, seconds),
    clearMoment(): void {
      moment = NO_MOMENT;
      cues.clear();
    },
  };
}

export function companyWearListener(world: World, load: (needs: CharacterNeeds) => Promise<void>, warn: (message: string) => void): (events: readonly WorldEvent[]) => void {
  return (events: readonly WorldEvent[]): void => {
    if (!events.some((event: WorldEvent): boolean => event.type === 'minion_rise' || event.type === 'character_changed' || event.type === 'zone_changed')) return;
    const needs: CharacterNeeds = companyNeeds(world, companyOnBar(world));
    if (needs.rigs.size > 0) void load(needs).catch((error: unknown): void => {
      warn(`Loading Echo gear failed: ${String(error)}`);
    });
  };
}

export function gearListener(world: World, load: LoadGear, loadPaced: LoadGear, warn: (message: string) => void, shared: () => readonly GroundItem[]): (events: readonly WorldEvent[]) => void {
  const company: (events: readonly WorldEvent[]) => void = companyWearListener(world, load, warn);
  const finds: (events: readonly WorldEvent[]) => void = findGearListener(world, load, warn);
  const drops: (events: readonly WorldEvent[]) => void = dropGearListener(world, { load: loadPaced, warn, timers: createBrowserTimers(), shared });
  return (events: readonly WorldEvent[]): void => {
    company(events);
    finds(events);
    drops(events);
  };
}
