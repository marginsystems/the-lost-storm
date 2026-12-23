import type { TreeNodeStatus } from './tree-status.ts';

export const TREE_PRESS = {
  settleMs: 700,
} as const;

export type NodePress = 'take' | 'read' | 'refuse';

export function nodePress(status: TreeNodeStatus['kind'], touch: boolean): NodePress {
  if (touch || status === 'allocated') return 'read';
  return status === 'available' ? 'take' : 'refuse';
}

export type CardAct = 'take' | 'give_back' | 'none';

export function cardAct(status: TreeNodeStatus['kind'], refundable: boolean, touch: boolean): CardAct {
  if (touch && status === 'available') return 'take';
  return status === 'allocated' && refundable ? 'give_back' : 'none';
}

export interface TakeGuard {
  took(id: string): void;
  settling(id: string): boolean;
}

export function createTakeGuard(clock: () => number): TakeGuard {
  let last: string | null = null;
  let at: number = 0;
  return {
    took(id: string): void {
      last = id;
      at = clock();
    },
    settling: (id: string): boolean => last === id && clock() - at < TREE_PRESS.settleMs,
  };
}
