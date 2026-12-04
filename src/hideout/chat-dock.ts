import type { NamedRect, PhoneLayout, PhoneScreen, Rect } from '../mobile/phone-layout.ts';
import { layoutRects, overlaps, PHONE } from '../mobile/phone-layout.ts';

export const CHAT_DOCK = {
  className: 'ph-chat-dock',
  tallest: 500,
  chipHeight: 28,
  chipMinWidth: 96,
  chipMaxWidth: 220,
  sheetMaxWidth: 320,
  sheetWidthShare: 0.4,
} as const;

export interface ChatDock {
  readonly chip: Rect;
  readonly sheet: Rect;
}

const bottomOf = (rect: Rect): number => rect.y + rect.h;
const sharesColumns = (rect: Rect, from: number, to: number): boolean => rect.x < to && from < rect.x + rect.w;

export function docksChat(screen: PhoneScreen): boolean {
  return screen.width > screen.height && screen.height <= CHAT_DOCK.tallest;
}

export function chatDock(screen: PhoneScreen, layout: PhoneLayout): ChatDock | null {
  if (!docksChat(screen)) return null;
  const left: number = layout.life.x;
  const floor: number = Math.min(layout.stick.y, ...layout.flasks.map((flask: Rect): number => flask.y)) - PHONE.gap;
  const row: Rect = { x: left, y: floor - CHAT_DOCK.chipHeight, w: screen.width - left, h: CHAT_DOCK.chipHeight };
  const others: readonly Rect[] = [...layoutRects(layout).map((named: NamedRect): Rect => named.rect), layout.bark, layout.invite, ...(layout.party === null ? [] : [layout.party])];
  const room: number = Math.min(screen.width, ...others.filter((rect: Rect): boolean => rect.x > left && overlaps(rect, row)).map((rect: Rect): number => rect.x - PHONE.gap)) - left;
  const chip: Rect = { x: left, y: row.y, w: Math.max(CHAT_DOCK.chipMinWidth, Math.min(CHAT_DOCK.chipMaxWidth, Math.floor(room))), h: CHAT_DOCK.chipHeight };
  const sheetWidth: number = Math.max(chip.w, Math.min(CHAT_DOCK.sheetMaxWidth, Math.floor(screen.width * CHAT_DOCK.sheetWidthShare)));
  const overhead: readonly Rect[] = [layout.life, layout.mana, layout.menu.rect, layout.zone, layout.minimap, ...(layout.caption === null ? [] : [layout.caption])].filter((rect: Rect): boolean => sharesColumns(rect, left, left + sheetWidth));
  const top: number = Math.ceil(Math.max(...overhead.map(bottomOf))) + PHONE.gap;
  if (row.y < top) return null;
  return { chip, sheet: { x: left, y: top, w: sheetWidth, h: floor - top } };
}
