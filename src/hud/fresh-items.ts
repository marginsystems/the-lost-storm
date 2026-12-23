import type { ItemInstance, PlayerState } from '../../sim/world/types.ts';

export interface FreshItems {
  has(uid: number): boolean;
  see(uid: number): void;
  settle(): void;
}

type Carried = Pick<PlayerState, 'inventory' | 'equipped'>;

function uids(player: Carried): readonly number[] {
  return [...player.inventory, ...Object.values(player.equipped)].flatMap((item: ItemInstance | null): number[] => (item === null ? [] : [item.uid]));
}

export function createFreshItems(player: () => Carried): FreshItems {
  let seen: Set<number> = new Set<number>(uids(player()));
  return {
    has: (uid: number): boolean => !seen.has(uid),
    see(uid: number): void {
      seen.add(uid);
    },
    settle(): void {
      seen = new Set<number>(uids(player()));
    },
  };
}
