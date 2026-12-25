import type { ItemInstance, PlayerState } from '../../sim/world/types.ts';
import { isUnidentified } from '../../sim/identify.ts';
import type { VerdictKind } from '../../sim/item-verdict.ts';
import type { Weigher } from './gear-focus.ts';
import { focusOf } from './gear-focus.ts';
import { everyVerdict, wearVerdict } from './item-tooltip.ts';

export interface BetterMarks {
  ask(items: readonly (ItemInstance | null)[]): void;
  has(uid: number): boolean;
  knows(uid: number): boolean;
  forget(): void;
  stop(): void;
}

export interface FrameClock {
  next(task: () => void): number;
  cancel(id: number): void;
}

export function wornKey(api: Weigher): string {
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
    forget: (): void => known.clear(),
    stop(): void {
      waiting = [];
      if (frame !== null) clock.cancel(frame);
      frame = null;
    },
  };
}

export function betterThanWorn(api: Weigher, item: ItemInstance): boolean {
  return wearVerdict(api, item) === 'better';
}

export function noBetterThanWorn(api: Weigher, item: ItemInstance): boolean {
  const kinds: readonly VerdictKind[] = everyVerdict(api, item);
  return kinds.length > 0 && kinds.every((kind: VerdictKind): boolean => kind === 'worse' || kind === 'same');
}
