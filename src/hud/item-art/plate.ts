import type { RarityDef } from '../../../sim/content/types.ts';
import { BACKDROP, COVER, halo, plateSvg, spark } from '../skill-art/kit.ts';
import type { Palette } from '../skill-art/kit.ts';
import { artSource, bakePicture, cssImage } from '../tree-art/bake.ts';
import { mixHex, TINT_MIX } from '../tree-art/palette.ts';

export const PLATE = {
  deep: 0.9,
  core: 0.72,
  light: 0.6,
  haloRadius: 17,
  haloOpacity: 0.2,
  floorOpacity: 0.42,
  maxMotes: 6,
} as const;

export interface PlateImages {
  readonly backdrop: string;
  readonly cover: string;
}

const MOTES: readonly (readonly [number, number, number])[] = [
  [9, 12, 0.9],
  [55, 15, 0.7],
  [52, 50, 0.8],
  [11, 47, 0.7],
  [32, 6, 0.6],
  [58, 33, 0.6],
];

export interface PlateTarget {
  readonly style: Pick<CSSStyleDeclaration, 'getPropertyValue' | 'setProperty'>;
}

export type PlateBake = (source: string) => Promise<string | null>;

export interface Plates {
  images(rarity: RarityDef): PlateImages;
  set(target: PlateTarget, rarity: RarityDef): void;
  warm(rarities: readonly RarityDef[]): Promise<void>;
}

interface Plate {
  readonly painted: PlateImages;
  readonly waiting: Set<PlateTarget>;
  baked: PlateImages | null;
  settled: boolean;
  baking: Promise<void> | null;
}

export function platePalette(tint: string): Palette {
  return {
    deep: mixHex(tint, TINT_MIX.night, PLATE.deep),
    core: mixHex(tint, TINT_MIX.night, PLATE.core),
    hot: mixHex(tint, tint, 0),
    light: mixHex(tint, TINT_MIX.white, PLATE.light),
  };
}

export function moteCount(rarity: RarityDef): number {
  return Math.max(0, Math.min(PLATE.maxMotes, rarity.affixMax));
}

export function backdropSvg(rarity: RarityDef): string {
  const palette: Palette = platePalette(rarity.color);
  const motes: string = MOTES.slice(0, moteCount(rarity)).map(([x, y, r]: readonly [number, number, number]): string => spark(x, y, r, palette.light)).join('');
  const floor: string = `<ellipse cx="32" cy="53" rx="19" ry="4.2" fill="#000" opacity="${PLATE.floorOpacity}" filter="url(#bloom)"/>`;
  return plateSvg(palette, `${BACKDROP}${halo(32, 33, PLATE.haloRadius, palette.hot, PLATE.haloOpacity)}${floor}${motes}`);
}

export function coverSvg(rarity: RarityDef): string {
  return plateSvg(platePalette(rarity.color), COVER);
}

function asUrl(svg: string): string {
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

function lay(target: PlateTarget, images: PlateImages): void {
  target.style.setProperty('--plate', images.backdrop);
  target.style.setProperty('--plate-cover', images.cover);
}

async function bakeImage(css: string, bake: PlateBake): Promise<string | null> {
  const source: string | null = artSource(css);
  const url: string | null = source === null ? null : await bake(source);
  return url === null ? null : cssImage(url);
}

async function bakePlate(plate: Plate, bake: PlateBake): Promise<void> {
  const backdrop: string | null = await bakeImage(plate.painted.backdrop, bake);
  const cover: string | null = backdrop === null ? null : await bakeImage(plate.painted.cover, bake);
  if (backdrop !== null && cover !== null) {
    plate.baked = { backdrop, cover };
    for (const target of plate.waiting) {
      if (target.style.getPropertyValue('--plate') === plate.painted.backdrop) lay(target, plate.baked);
    }
  }
  plate.settled = true;
  plate.waiting.clear();
}

export function createPlates(bake: PlateBake): Plates {
  const plates: Map<string, Plate> = new Map<string, Plate>();
  let last: Promise<void> = Promise.resolve();
  const plateOf = (rarity: RarityDef): Plate => {
    const key: string = `${rarity.color}|${moteCount(rarity)}`;
    const known: Plate | undefined = plates.get(key);
    if (known !== undefined) return known;
    const made: Plate = { painted: { backdrop: asUrl(backdropSvg(rarity)), cover: asUrl(coverSvg(rarity)) }, waiting: new Set<PlateTarget>(), baked: null, settled: false, baking: null };
    plates.set(key, made);
    return made;
  };
  const baking = (plate: Plate): Promise<void> => {
    if (plate.baking === null) {
      last = last.then((): Promise<void> => bakePlate(plate, bake));
      plate.baking = last;
    }
    return plate.baking;
  };
  return {
    images(rarity: RarityDef): PlateImages {
      const plate: Plate = plateOf(rarity);
      return plate.baked ?? plate.painted;
    },
    set(target: PlateTarget, rarity: RarityDef): void {
      const plate: Plate = plateOf(rarity);
      target.style.setProperty('--rarity', rarity.color);
      lay(target, plate.baked ?? plate.painted);
      if (plate.settled) return;
      plate.waiting.add(target);
      void baking(plate);
    },
    warm: (rarities: readonly RarityDef[]): Promise<void> => Promise.all(rarities.map((rarity: RarityDef): Promise<void> => baking(plateOf(rarity)))).then((): void => undefined),
  };
}

const PLATES: Plates = createPlates(bakePicture);

export function plateImages(rarity: RarityDef): PlateImages {
  return PLATES.images(rarity);
}

export function setPlate(target: PlateTarget, rarity: RarityDef): void {
  PLATES.set(target, rarity);
}

export function warmPlates(rarities: readonly RarityDef[]): Promise<void> {
  return PLATES.warm(rarities);
}
