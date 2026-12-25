import type { Vector2 } from 'three';
import { keepTagInView } from './label-edge.ts';
import type { ViewSize } from './label-edge.ts';
import { createGlide, glideToward, LABEL_GLIDE } from './label-glide.ts';
import type { LabelGlide } from './label-glide.ts';
import type { LabelSpot, ScreenRect } from './label-stack.ts';
import type { TagSize } from './tag-sizes.ts';

export interface Placed {
  readonly style: Pick<CSSStyleDeclaration, 'transform'>;
}

export function drawn(style: Pick<CSSStyleDeclaration, 'visibility' | 'opacity'>): boolean {
  return style.visibility !== 'hidden' && style.opacity !== '0';
}

export function blockersIn(root: HTMLElement, selectors: readonly string[]): ScreenRect[] {
  const origin: DOMRect = root.getBoundingClientRect();
  const rects: ScreenRect[] = [];
  for (const selector of selectors) {
    for (const element of document.querySelectorAll(selector)) {
      const box: DOMRect = element.getBoundingClientRect();
      if (box.width > 0 && box.height > 0 && drawn(getComputedStyle(element))) rects.push({ left: box.left - origin.left, top: box.top - origin.top, right: box.right - origin.left, bottom: box.bottom - origin.top });
    }
  }
  return rects;
}

interface Spot {
  x: number;
  y: number;
}

const SPOTS: WeakMap<object, Spot> = new WeakMap<object, Spot>();

export function place(element: Placed, point: LabelSpot): void {
  element.style.transform = `translate3d(${point.x.toFixed(2)}px, ${point.y.toFixed(2)}px, 0)`;
  const spot: Spot | undefined = SPOTS.get(element);
  if (spot === undefined) {
    SPOTS.set(element, { x: point.x, y: point.y });
    return;
  }
  spot.x = point.x;
  spot.y = point.y;
}

export function placedAt(element: object): LabelSpot | null {
  return SPOTS.get(element) ?? null;
}

export function glideAt(glide: LabelGlide, anchor: Vector2, target: Vector2, dt: number, bound: TagBound | null): void {
  glideToward(glide, target.x - anchor.x, target.y - anchor.y, dt);
  target.set(anchor.x + glide.x, anchor.y + glide.y);
  if (bound !== null) {
    const [x, y] = keepTagInView(target.x, target.y, bound.size.width, bound.size.height, bound.view);
    target.set(x, y);
  }
}

const PARTINGS: WeakMap<object, LabelGlide> = new WeakMap<object, LabelGlide>();

export function glideApart(owner: object, apart: number, dt: number): number {
  const parted: LabelGlide = PARTINGS.get(owner) ?? createGlide();
  PARTINGS.set(owner, parted);
  glideToward(parted, 0, apart, dt, LABEL_GLIDE.apartFrequency);
  return parted.y;
}

export function glidePlace(element: HTMLElement, glide: LabelGlide, anchor: Vector2, target: Vector2, dt: number): void {
  glideAt(glide, anchor, target, dt, null);
  place(element, target);
}

export interface TagBound {
  readonly size: TagSize;
  readonly view: ViewSize;
}
