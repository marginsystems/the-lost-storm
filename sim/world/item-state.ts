import type { ItemSlot } from '../content/types.ts';
import type { Vec2 } from '../math.ts';

export interface RolledAffix {
  readonly slotVersion?: 1;
  readonly affix: string;
  readonly value: number;
}

export interface ItemInstance {
  readonly uid: number;
  readonly base: string;
  readonly rarity: string;
  readonly level: number;
  readonly affixes: readonly RolledAffix[];
  readonly ledger: string | null;
  readonly pendingTicket?: number;
  readonly count?: number;
  readonly unidentified?: true;
}

export type Equipment = Record<ItemSlot, ItemInstance | null>;

export interface GoldDrop {
  readonly kind: 'gold';
  readonly amount: number;
}

export interface ItemDrop {
  readonly kind: 'item';
  readonly item: ItemInstance;
}

export interface GroundItem {
  readonly id: number;
  pos: Vec2;
  from: Vec2;
  content: GoldDrop | ItemDrop;
  readonly find: string | null;
  owner?: number;
  age: number;
  discarded?: boolean;
  kept: boolean;
}
