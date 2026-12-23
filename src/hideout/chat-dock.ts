import type { NamedRect, PhoneLayout, PhoneScreen, Rect } from '../mobile/phone-layout.ts';
import { layoutRects, overlaps, PHONE } from '../mobile/phone-layout.ts';

export const CHAT_DOCK = {
  className: 'ph-chat-dock',
  tallest: 500,
  chipHeight: 28,
  thumbGap: 24,
  chipMinWidth: 96,
  chipMaxWidth: 220,
  sheetMaxWidth: 320,
  sheetWidthShare: 0.4,
  uprightWidest: 500,
  uprightSheetWidth: 344,
  uprightSheetShare: 0.3,
} as const;

export interface ChatDock {
  readonly chip: Rect;
  readonly sheet: Rect;
  readonly over: boolean;
}

const bottomOf = (rect: Rect): number => rect.y + rect.h;
const right = (rect: Rect): number => rect.x + rect.w;
const sharesColumns = (rect: Rect, from: number, to: number): boolean => rect.x < to && from < rect.x + rect.w;

const upright = (screen: PhoneScreen): boolean => screen.height >= screen.width;

export function docksChat(screen: PhoneScreen): boolean {
  return upright(screen) ? screen.width <= CHAT_DOCK.uprightWidest : screen.height <= CHAT_DOCK.tallest;
}

function everythingIn(layout: PhoneLayout): readonly Rect[] {
  return [...layoutRects(layout).map((named: NamedRect): Rect => named.rect), layout.bark, layout.invite, ...(layout.party === null ? [] : [layout.party])];
}

function uprightDock(screen: PhoneScreen, layout: PhoneLayout): ChatDock | null {
  const left: number = layout.life.x;
  const rightEdge: number = right(layout.attack);
  const last: Rect = layout.flasks.at(-1) ?? layout.stick;
  const floor: number = Math.min(layout.stick.y, ...layout.flasks.map((flask: Rect): number => flask.y)) - PHONE.gap;
  const nearest: number = right(last) + PHONE.gap;
  const y: number = last.y + (layout.flasks.length === 0 ? 0 : (last.h - CHAT_DOCK.chipHeight) / 2);
  const row: Rect = { x: nearest, y, w: rightEdge - nearest, h: CHAT_DOCK.chipHeight };
  const end: number = Math.min(rightEdge, ...everythingIn(layout).filter((rect: Rect): boolean => right(rect) > nearest && overlaps(rect, row)).map((rect: Rect): number => rect.x - PHONE.gap));
  const x: number = Math.min(right(last) + CHAT_DOCK.thumbGap, end - CHAT_DOCK.chipMinWidth);
  if (x < nearest) return null;
  const chip: Rect = { x, y, w: Math.max(CHAT_DOCK.chipMinWidth, Math.min(CHAT_DOCK.chipMaxWidth, Math.floor(end - x))), h: CHAT_DOCK.chipHeight };
  const sheetRight: number = layout.menu.rail ? layout.menu.rect.x - PHONE.gap : rightEdge;
  const h: number = Math.round(screen.height * CHAT_DOCK.uprightSheetShare);
  return { chip, sheet: { x: left, y: floor - h, w: Math.min(CHAT_DOCK.uprightSheetWidth, sheetRight - left), h }, over: true };
}

export function chatDock(screen: PhoneScreen, layout: PhoneLayout): ChatDock | null {
  if (!docksChat(screen)) return null;
  if (upright(screen)) return uprightDock(screen, layout);
  const left: number = layout.life.x;
  const floor: number = Math.min(layout.stick.y, ...layout.flasks.map((flask: Rect): number => flask.y)) - PHONE.gap;
  const row: Rect = { x: left, y: floor - CHAT_DOCK.chipHeight, w: screen.width - left, h: CHAT_DOCK.chipHeight };
  const others: readonly Rect[] = everythingIn(layout);
  const room: number = Math.min(screen.width, ...others.filter((rect: Rect): boolean => rect.x > left && overlaps(rect, row)).map((rect: Rect): number => rect.x - PHONE.gap)) - left;
  const chip: Rect = { x: left, y: row.y, w: Math.max(CHAT_DOCK.chipMinWidth, Math.min(CHAT_DOCK.chipMaxWidth, Math.floor(room))), h: CHAT_DOCK.chipHeight };
  const sheetWidth: number = Math.max(chip.w, Math.min(CHAT_DOCK.sheetMaxWidth, Math.floor(screen.width * CHAT_DOCK.sheetWidthShare)));
  const overhead: readonly Rect[] = [layout.life, layout.mana, layout.menu.rect, layout.zone, layout.minimap, ...(layout.caption === null ? [] : [layout.caption])].filter((rect: Rect): boolean => sharesColumns(rect, left, left + sheetWidth));
  const top: number = Math.ceil(Math.max(...overhead.map(bottomOf))) + PHONE.gap;
  if (row.y < top) return null;
  return { chip, sheet: { x: left, y: top, w: sheetWidth, h: floor - top }, over: false };
}
