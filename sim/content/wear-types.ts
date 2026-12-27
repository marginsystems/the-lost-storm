export const ITEM_SLOTS = ['weapon', 'head', 'chest', 'hands', 'legs', 'feet', 'charm'] as const;

export type ItemSlot = (typeof ITEM_SLOTS)[number];

export const WEAR_REGIONS = ['hair', 'beard', 'head', 'neck', 'shoulders', 'chest', 'arms', 'hands', 'legs', 'stockings', 'feet'] as const;

export type WearRegion = (typeof WEAR_REGIONS)[number];

export interface WearMark {
  readonly u: number;
  readonly v: number;
  readonly halfWidth: number;
  readonly halfHeight: number;
}

export interface WearAccent {
  readonly material: string;
  readonly color: string;
  readonly strength: number;
  readonly mark: WearMark | null;
}

export interface WearOverlay {
  readonly frame: string;
  readonly model: string;
  readonly pieces: readonly string[];
  readonly replaces: readonly string[];
  readonly dyes?: Readonly<Record<string, string>>;
}

export interface WearableDef {
  readonly id: string;
  readonly model: string;
  readonly pieces: readonly string[];
  readonly overlay?: WearOverlay;
  readonly region: WearRegion;
  readonly covers: readonly WearRegion[];
  readonly skirtCut?: 'mini' | 'uniform';
  readonly showsFringe?: boolean;
  readonly frames?: readonly string[];
  readonly fit: string | null;
  readonly fits: Readonly<Record<string, string>>;
  readonly surfaces: Readonly<Record<string, string>>;
  readonly tint: string;
  readonly hides: readonly string[];
  readonly pieceTints?: Readonly<Record<string, string>>;
  readonly pieceTintsByFrame?: ReadonlyMap<string, Readonly<Record<string, string>>>;
  readonly wakeLamps: number;
  readonly iconWith: readonly string[];
  readonly accent?: WearAccent;
}
