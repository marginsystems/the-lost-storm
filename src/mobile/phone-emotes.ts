import type { NamedRect, PhoneLayout, PhoneScreen, Rect } from './phone-layout.ts';
import { layoutRects, overlaps, PHONE } from './phone-layout.ts';

export const PHONE_EMOTES = {
  button: 44,
  trayMaxWidth: 344,
  columns: 4,
  rowHeight: 40,
  rowGap: 5,
  trayPadding: 6,
} as const;

export interface PhoneEmotes {
  readonly button: Rect;
  readonly tray: Rect;
  readonly opens: 'up' | 'down';
}

const right = (rect: Rect): number => rect.x + rect.w;
const bottom = (rect: Rect): number => rect.y + rect.h;
const grown = (rect: Rect, by: number): Rect => ({ x: rect.x - by, y: rect.y - by, w: rect.w + by * 2, h: rect.h + by * 2 });

function safeArea(screen: PhoneScreen): Rect {
  const { width, height, safe } = screen;
  return { x: safe.left + PHONE.margin, y: safe.top + PHONE.margin, w: width - safe.left - safe.right - PHONE.margin * 2, h: height - safe.top - safe.bottom - PHONE.margin * 2 };
}

function nearestFree(area: Rect, wanted: Rect, blockers: readonly Rect[]): Rect | null {
  const size: number = wanted.w;
  const kept: readonly Rect[] = blockers.map((rect: Rect): Rect => grown(rect, PHONE.gap / 2));
  const xs: readonly number[] = [wanted.x, area.x, ...kept.flatMap((rect: Rect): number[] => [rect.x - size, right(rect)])].filter((x: number): boolean => x >= area.x && x + size <= right(area));
  const ys: readonly number[] = [wanted.y, area.y, ...kept.flatMap((rect: Rect): number[] => [rect.y - size, bottom(rect)])].filter((y: number): boolean => y >= area.y && y + size <= bottom(area));
  let best: Rect | null = null;
  let least: number = Number.POSITIVE_INFINITY;
  for (const y of ys) {
    for (const x of xs) {
      const far: number = Math.hypot(x - wanted.x, y - wanted.y);
      if (far >= least) continue;
      const spot: Rect = { x, y, w: size, h: size };
      if (kept.some((rect: Rect): boolean => overlaps(rect, spot))) continue;
      best = spot;
      least = far;
    }
  }
  return best;
}

export function phoneEmotes(screen: PhoneScreen, layout: PhoneLayout, count: number, others: readonly Rect[]): PhoneEmotes | null {
  const area: Rect = safeArea(screen);
  const size: number = PHONE_EMOTES.button;
  const wanted: Rect = { x: right(layout.attack) - size, y: layout.attack.y - PHONE.gap - size, w: size, h: size };
  const named: readonly Rect[] = layoutRects(layout).map((piece: NamedRect): Rect => piece.rect);
  const button: Rect | null = nearestFree(area, wanted, [...named, layout.bark, layout.invite, ...(layout.party === null ? [] : [layout.party]), ...others]);
  if (button === null) return null;
  const rows: number = Math.max(1, Math.ceil(count / PHONE_EMOTES.columns));
  const width: number = Math.min(PHONE_EMOTES.trayMaxWidth, area.w);
  const height: number = rows * PHONE_EMOTES.rowHeight + (rows - 1) * PHONE_EMOTES.rowGap + PHONE_EMOTES.trayPadding * 2;
  const x: number = Math.max(area.x, Math.min(right(button), right(area)) - width);
  const above: number = button.y - PHONE.gap - height;
  const opens: 'up' | 'down' = above >= area.y ? 'up' : 'down';
  return { button, tray: { x, y: opens === 'up' ? above : bottom(button) + PHONE.gap, w: width, h: height }, opens };
}
