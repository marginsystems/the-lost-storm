import type { GroundItem, NpcState, World } from '../../sim/world/types.ts';
import type { LabelGlide } from './label-glide.ts';

export interface LootLabel {
  readonly element: HTMLDivElement;
  readonly inner: HTMLSpanElement;
  readonly ground: GroundItem;
  readonly lift: number;
  folded: boolean;
  more: number;
  leaving: number;
  rank: number;
  width: number;
  height: number;
  shown: boolean;
}

export interface ExitLabel {
  readonly element: HTMLDivElement;
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly open: (world: World) => boolean;
  readonly secret: boolean;
  readonly lift: number;
  readonly glide: LabelGlide;
  readonly stack: LabelGlide;
  pinned: boolean;
}

export interface HoveredLabel {
  readonly id: number;
  readonly element: HTMLElement;
}

export interface NpcLabel {
  readonly element: HTMLDivElement;
  readonly npc: NpcState;
  pinned: boolean | null;
  upgrade: boolean | null;
  readonly glide: LabelGlide;
  readonly stack: LabelGlide;
}

export interface PendingTag {
  readonly element: HTMLElement;
  readonly stack: LabelGlide;
  readonly x: number;
  readonly y: number;
  readonly home: number;
  readonly homeX: number;
  readonly width: number;
  readonly height: number;
  readonly reach: number;
  readonly offscreen: boolean;
}

export interface LeavingLabel {
  readonly element: HTMLDivElement;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  left: number;
  readonly glide: LabelGlide;
}
