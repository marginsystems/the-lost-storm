import type { ItemInstance, PlayerState } from '../../sim/world/types.ts';
import { isUnidentified } from '../../sim/identify.ts';
import type { VerdictKind } from '../../sim/item-verdict.ts';
import type { HudApi } from './hud-api.ts';
import { focusOf } from './gear-focus.ts';
import { wearVerdict } from './item-tooltip.ts';

export interface BetterMarks {
  ask(items: readonly (ItemInstance | null)[]): void;
  has(uid: number): boolean;
  knows(uid: number): boolean;
  stop(): void;
}

export interface FrameClock {
  next(task: () => void): number;
  cancel(id: number): void;
}

export function wornKey(api: HudApi): string {
  const player: PlayerState = api.world.player;
  const worn: string = Object.values(player.equipped).map((item: ItemInstance | null): string => String(item?.uid ?? 0)).join(',');
  const { priority, attack } = focusOf(api);
  return [worn, player.level, player.allocated.length, player.bar.join(','), priority, attack ?? '', api.world.zone.id].join('|');
}

export function createBetterMarks(clock: FrameClock, state: () => string, better: (item: ItemInstance) => boolean, found: () => void): BetterMarks {
  const known: Map<number, boolean> = new Map<number, boolean>();
  let waiting: ItemInstance[] = [];
  let measured: string = '';
  let frame: number | null = null;
  const step = (): void => {
    frame = null;
    const item: ItemInstance | undefined = waiting.shift();
    if (item === undefined) return;
    const good: boolean = better(item);
    known.set(item.uid, good);
    if (good) found();
    if (waiting.length > 0) frame = clock.next(step);
  };
  return {
    ask(items: readonly (ItemInstance | null)[]): void {
      const now: string = state();
      if (now !== measured) known.clear();
      measured = now;
      waiting = items.filter((item: ItemInstance | null): item is ItemInstance => item !== null && !isUnidentified(item) && !known.has(item.uid));
      if (waiting.length > 0) frame ??= clock.next(step);
    },
    has: (uid: number): boolean => known.get(uid) === true,
    knows: (uid: number): boolean => known.has(uid),
    stop(): void {
      waiting = [];
      if (frame !== null) clock.cancel(frame);
      frame = null;
    },
  };
}

export function betterThanWorn(api: HudApi, item: ItemInstance): boolean {
  return wearVerdict(api, item) === 'better';
}

export function noBetterThanWorn(api: HudApi, item: ItemInstance): boolean {
  const kind: VerdictKind | null = wearVerdict(api, item);
  return kind === 'worse' || kind === 'same';
}
