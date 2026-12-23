export interface MapBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface MapSheet {
  readonly width: number;
  readonly height: number;
}

export interface NameSize {
  readonly width: number;
  readonly height: number;
}

export interface MapMarkSpot {
  readonly x: number;
  readonly y: number;
  readonly reach: number;
}

export type NameSide = 'below' | 'above' | 'right' | 'left';

export interface NameSpot {
  readonly x: number;
  readonly y: number;
  readonly side: NameSide;
}

export const NAME_SIDES: readonly NameSide[] = ['below', 'above', 'right', 'left'];

function boxAt(x: number, y: number, size: NameSize): MapBox {
  return { left: x - size.width / 2, top: y - size.height / 2, right: x + size.width / 2, bottom: y + size.height / 2 };
}

export function markBox(mark: MapMarkSpot): MapBox {
  return { left: mark.x - mark.reach, top: mark.y - mark.reach, right: mark.x + mark.reach, bottom: mark.y + mark.reach };
}

function shared(a: MapBox, b: MapBox): number {
  return Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
}

function inside(value: number, half: number, limit: number): number {
  return half * 2 >= limit ? limit / 2 : Math.min(limit - half, Math.max(half, value));
}

function spotOn(mark: MapMarkSpot, reach: number, gap: number, size: NameSize, side: NameSide, sheet: MapSheet): NameSpot {
  const x: number = inside(mark.x, size.width / 2, sheet.width);
  const y: number = inside(mark.y, size.height / 2, sheet.height);
  switch (side) {
    case 'below':
      return { x, y: mark.y + reach + gap + size.height / 2, side };
    case 'above':
      return { x, y: mark.y - reach - gap - size.height / 2, side };
    case 'right':
      return { x: mark.x + reach + gap + size.width / 2, y, side };
    case 'left':
      return { x: mark.x - reach - gap - size.width / 2, y, side };
  }
  return { x, y, side };
}

function off(box: MapBox, sheet: MapSheet): number {
  const whole: number = (box.right - box.left) * (box.bottom - box.top);
  return whole - shared(box, { left: 0, top: 0, right: sheet.width, bottom: sheet.height });
}

export function reachAround(mark: MapMarkSpot, marks: readonly MapMarkSpot[]): number {
  return marks.reduce((reach: number, other: MapMarkSpot): number => (Math.hypot(other.x - mark.x, other.y - mark.y) < mark.reach ? Math.max(reach, other.reach) : reach), mark.reach);
}

export function nameSpot(mark: MapMarkSpot, size: NameSize, gap: number, taken: readonly MapBox[], marks: readonly MapMarkSpot[], sheet: MapSheet): NameSpot {
  const reach: number = reachAround(mark, marks);
  let best: NameSpot = spotOn(mark, reach, gap, size, 'below', sheet);
  let least: number = Infinity;
  for (const side of NAME_SIDES) {
    const spot: NameSpot = spotOn(mark, reach, gap, size, side, sheet);
    const box: MapBox = boxAt(spot.x, spot.y, size);
    const covered: number = off(box, sheet) + taken.reduce((sum: number, other: MapBox): number => sum + shared(box, other), 0);
    if (covered < least) {
      least = covered;
      best = spot;
    }
    if (covered === 0) break;
  }
  return best;
}

export function nameBox(spot: NameSpot, size: NameSize): MapBox {
  return boxAt(spot.x, spot.y, size);
}

export interface NameOffset {
  readonly x: number;
  readonly y: number;
}

export interface NameGlide {
  step(blend: number): void;
  settle(name: string, wanted: NameOffset): NameOffset;
  forget(): void;
}

export function createNameGlide(): NameGlide {
  const held: Map<string, NameOffset> = new Map<string, NameOffset>();
  let blend: number = 1;
  return {
    step(next: number): void {
      blend = next;
    },
    settle(name: string, wanted: NameOffset): NameOffset {
      const from: NameOffset = held.get(name) ?? wanted;
      const now: NameOffset = { x: from.x + (wanted.x - from.x) * blend, y: from.y + (wanted.y - from.y) * blend };
      held.set(name, now);
      return now;
    },
    forget(): void {
      held.clear();
    },
  };
}
