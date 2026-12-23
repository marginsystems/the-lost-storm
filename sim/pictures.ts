import { companyOutfit } from './company-kit.ts';
import type { Content, ItemBaseDef, ItemSlot } from './content/types.ts';
import { ITEM_SLOTS } from './content/types.ts';
import { baseOf } from './items.ts';
import type { FramedPiece } from './wear.ts';
import { ownPiece, wearKey } from './wear.ts';
import { goodItem } from './world/trade.ts';
import type { ItemInstance, PlayerState } from './world/types.ts';

export type PictureSource =
  | { readonly kind: 'held'; readonly attachment: string }
  | { readonly kind: 'worn'; readonly piece: string; readonly frame?: string }
  | { readonly kind: 'book'; readonly base: string }
  | { readonly kind: 'keepsake'; readonly model: string }
  | { readonly kind: 'none' };

export interface Picture {
  readonly key: string;
  readonly source: PictureSource;
}

export const PICTURE_BATCH: number = 6;

export function pictureSource(base: ItemBaseDef, own: FramedPiece | null = null): PictureSource {
  if (base.visual !== null) return { kind: 'held', attachment: base.visual };
  if (own !== null) return { kind: 'worn', piece: own.piece, frame: own.frame };
  const piece: string | undefined = base.wear[0];
  if (piece !== undefined) return { kind: 'worn', piece };
  if (base.book !== null) return { kind: 'book', base: base.id };
  if (base.keepsake !== null) return { kind: 'keepsake', model: base.keepsake };
  return { kind: 'none' };
}

export function pictureKey(source: PictureSource): string | null {
  let key: string | null = null;
  switch (source.kind) {
    case 'held':
      key = source.attachment;
      break;
    case 'worn':
      key = `worn:${source.frame === undefined ? source.piece : wearKey(source.frame, source.piece)}`;
      break;
    case 'book':
      key = `book:${source.base}`;
      break;
    case 'keepsake':
      key = `keepsake:${source.model}`;
      break;
    case 'none':
      break;
  }
  return key;
}

export function hasPicture(base: ItemBaseDef | null): boolean {
  return base !== null && pictureSource(base).kind !== 'none';
}

export function pictureOfBase(base: ItemBaseDef, own: FramedPiece | null = null): Picture | null {
  const source: PictureSource = pictureSource(base, own);
  const key: string | null = pictureKey(source);
  return key === null ? null : { key, source };
}

function pictureFor(content: Content, base: ItemBaseDef, rig: string | null): Picture | null {
  return pictureOfBase(base, rig === null ? null : ownPiece(content, base, rig));
}

export function pictureOf(content: Content, item: ItemInstance, rig: string | null = null): Picture | null {
  const base: ItemBaseDef | null = baseOf(content, item);
  return base === null ? null : pictureFor(content, base, rig);
}

export function dropPictures(content: Content, rig: string | null = null): Picture[] {
  const found: Map<string, Picture> = new Map<string, Picture>();
  for (const base of content.itemBases.values()) {
    const picture: Picture | null = base.dropWeight > 0 ? pictureFor(content, base, rig) : null;
    if (picture !== null) found.set(picture.key, picture);
  }
  return [...found.values()];
}

export function picturesOf(content: Content, items: readonly (ItemInstance | null)[], rig: string | null = null): Picture[] {
  const seen: Set<string> = new Set<string>();
  const found: Picture[] = [];
  for (const item of items) {
    if (item === null) continue;
    const picture: Picture | null = pictureOf(content, item, rig);
    if (picture === null || seen.has(picture.key)) continue;
    seen.add(picture.key);
    found.push(picture);
  }
  return found;
}

export function carriedPictures(content: Content, player: Pick<PlayerState, 'inventory' | 'equipped'> & Partial<Pick<PlayerState, 'company'>>, rig: string | null = null): Picture[] {
  const worn: (ItemInstance | null)[] = ITEM_SLOTS.map((slot: ItemSlot): ItemInstance | null => player.equipped[slot]);
  for (const member of player.company ?? []) worn.push(...Object.values(companyOutfit(member)), member.gear.charm);
  return picturesOf(content, [...worn, ...player.inventory], rig);
}

export function goodsPictures(content: Content, rig: string | null = null): Picture[] {
  return picturesOf(content, content.trade.goods.map((_good: unknown, index: number): ItemInstance | null => goodItem(content, index)), rig);
}

export function nextBatch<T>(waiting: readonly T[], limit: number = PICTURE_BATCH): { readonly now: T[]; readonly later: T[] } {
  return { now: waiting.slice(0, limit), later: waiting.slice(limit) };
}
