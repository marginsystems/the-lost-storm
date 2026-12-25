import { ITEM_SLOTS, type ItemSlot } from '../../sim/content/wear-types.ts';
import { isUnidentified } from '../../sim/identify.ts';
import { slotOf } from '../../sim/items.ts';
import type { Equipment, World } from '../../sim/world/types.ts';
import type { Timers } from '../backend/backend.ts';
import type { AheadPace } from './shaders-ahead.ts';

export const GEAR_AHEAD = { retryMs: 2000, retries: 5 } as const;

export interface GearAheadDeps {
  readonly wanted: () => readonly Equipment[];
  readonly place: () => string;
  readonly fit: (equipped: Equipment, pace: AheadPace) => Promise<boolean>;
  readonly pace: () => AheadPace;
  readonly timers: Timers;
  readonly warn: (message: string) => void;
}

export interface GearAhead {
  follow(): void;
}

function basesOf(equipped: Equipment): string {
  return ITEM_SLOTS.map((slot: ItemSlot): string => equipped[slot]?.base ?? '').join('|');
}

export function bagFittings({ content, player }: Pick<World, 'content' | 'player'>): Equipment[] {
  const fittings: Map<string, Equipment> = new Map<string, Equipment>();
  const worn: string = basesOf(player.equipped);
  for (const item of player.inventory) {
    const slot: ItemSlot | null = item === null || isUnidentified(item) ? null : slotOf(content, item);
    if (slot === null) continue;
    const fitting: Equipment = { ...player.equipped, [slot]: item };
    const bases: string = basesOf(fitting);
    if (bases !== worn) fittings.set(bases, fitting);
  }
  return [...fittings.values()];
}

interface Work {
  running: boolean;
  asked: boolean;
  retries: number;
  settled: string | null;
  forget: (() => void) | null;
}

export function createGearAhead(deps: GearAheadDeps): GearAhead {
  const work: Work = { running: false, asked: false, retries: 0, settled: null, forget: null };
  const sought = (): string => [deps.place(), ...deps.wanted().map(basesOf)].join(' ');
  const failed = (error: unknown): boolean => {
    deps.warn(`Preparing the gear in the bag failed: ${String(error)}`);
    return false;
  };
  const fitRest = async (tried: Set<string>): Promise<boolean> => {
    const pace: AheadPace = deps.pace();
    await pace.build.next();
    const next: Equipment | undefined = deps.wanted().find((equipped: Equipment): boolean => !tried.has(basesOf(equipped)));
    if (next === undefined) return true;
    tried.add(basesOf(next));
    const fitted: boolean = await deps.fit(next, pace).catch(failed);
    const rest: boolean = await fitRest(tried);
    return fitted && rest;
  };
  const askedAgain = (): boolean => work.asked;
  const run = async (): Promise<void> => {
    work.running = true;
    work.asked = false;
    const complete: boolean = await fitRest(new Set<string>()).catch(failed);
    work.running = false;
    if (askedAgain()) {
      await run();
      return;
    }
    if (complete) {
      work.settled = sought();
      return;
    }
    if (work.retries >= GEAR_AHEAD.retries) return;
    work.retries += 1;
    work.forget = deps.timers.after(GEAR_AHEAD.retryMs, (): void => void run());
  };
  return {
    follow(): void {
      if (!work.running && work.settled === sought()) return;
      work.retries = 0;
      work.asked = true;
      work.forget?.();
      work.forget = null;
      if (!work.running) void run();
    },
  };
}
